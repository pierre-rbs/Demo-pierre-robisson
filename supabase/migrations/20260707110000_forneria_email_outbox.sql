-- File d'attente d'emails (outbox). Tous les envois transactionnels passent
-- par cette table puis sont drainés à ≤ 2 envois/seconde (limite Resend),
-- toutes instances serverless confondues, via des créneaux globaux.

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  to_email text not null,
  reply_to text,
  subject text not null,
  html text not null,
  text_body text not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text
);

create index email_outbox_drain_idx on public.email_outbox (next_attempt_at)
  where status in ('pending', 'sending');

-- Service role uniquement (aucune policy) : la file est interne au serveur.
alter table public.email_outbox enable row level security;

-- Distributeur de créneaux d'envoi : une ligne unique, mise à jour atomiquement.
create table public.email_send_slot (
  id integer primary key check (id = 1),
  next_slot timestamptz not null default now()
);
insert into public.email_send_slot (id) values (1);
alter table public.email_send_slot enable row level security;

-- Réserve un lot d'emails à livrer. SKIP LOCKED : deux drains concurrents ne
-- prennent jamais la même ligne. Les 'sending' réclamés il y a > 10 min sont
-- des orphelins (process interrompu en vol) et redeviennent réclamables.
create or replace function public.claim_email_outbox(batch integer)
returns setof public.email_outbox
language sql
as $$
  update email_outbox e
     set status = 'sending', attempts = e.attempts + 1, claimed_at = now()
   where e.id in (
     select id from email_outbox
      where (status = 'pending' and next_attempt_at <= now())
         or (status = 'sending' and claimed_at < now() - interval '10 minutes')
      order by created_at
      limit batch
      for update skip locked
   )
  returning e.*;
$$;

-- Créneau d'envoi global : chaque appel réserve le prochain slot, espacé de
-- 600 ms (< 2 req/s), partagé entre toutes les instances. L'appelant attend
-- jusqu'au slot retourné avant d'envoyer.
create or replace function public.next_email_slot()
returns timestamptz
language sql
as $$
  update email_send_slot
     set next_slot = greatest(next_slot, now()) + interval '600 milliseconds'
   where id = 1
  returning next_slot - interval '600 milliseconds';
$$;

revoke execute on function public.claim_email_outbox(integer) from public, anon, authenticated;
revoke execute on function public.next_email_slot() from public, anon, authenticated;
