-- Forneria — l'abonnement se paie enfin.
--
-- Jusqu'ici la table subscription n'était qu'un carnet : l'admin y notait à la
-- main qui était en essai, qui payait, combien. L'onglet « Abonnement » du
-- pizzaiolo, lui, affichait une carte de crédit de démonstration et un prix
-- faux. Rien ne se prélevait, rien ne se fermait à la fin de l'essai.
--
-- CE QUI CHANGE : la ligne d'abonnement porte désormais le moyen de paiement
-- (une carte tokenisée chez Stancer, sur le compte de la PLATEFORME — pas
-- celui de la pizzeria, qui sert à encaisser ses propres clients), le cycle de
-- facturation (la fin de la période payée, le prochain prélèvement, les
-- échecs), et l'intent de paiement en cours quand le pizzaiolo est parti chez
-- Stancer enregistrer sa carte. Une seconde table garde la trace de chaque
-- prélèvement : c'est elle qui fait office de facture.
--
-- LE MUR : à la fin des 14 jours d'essai sans carte, après trois prélèvements
-- ratés ou une fois la résiliation échue, le back-office se ferme derrière
-- /dashboard/abonnement (section-gate.ts). La règle vit en TypeScript
-- (subscription.ts, computeAccess) ; la base ne fait que porter l'état.

-- ----------------------------------------------------------------------------
-- 1. Le moyen de paiement et le cycle, sur la ligne d'abonnement
-- ----------------------------------------------------------------------------

alter table public.subscription
  add column if not exists stancer_customer_id text,
  add column if not exists stancer_card_id text,
  add column if not exists card_brand text,
  add column if not exists card_last4 text,
  add column if not exists card_exp_month int,
  add column if not exists card_exp_year int,
  add column if not exists card_added_at timestamptz,
  -- Fin de la période payée : le prochain prélèvement tombe ce jour-là.
  add column if not exists current_period_end timestamptz,
  -- Résiliation demandée : l'accès court jusqu'à current_period_end, puis
  -- status passe à canceled (canceled_at reste la date d'effet, comme avant).
  add column if not exists cancel_requested_at timestamptz,
  add column if not exists charge_attempts int not null default 0,
  add column if not exists next_charge_at timestamptz,
  add column if not exists last_charge_error text,
  add column if not exists trial_reminder_sent_at timestamptz,
  -- L'intent Stancer en cours (le pizzaiolo est sur la page de paiement) :
  -- verify = empreinte carte non débitée, charge = premier mois réglé.
  add column if not exists pending_intent_id text,
  add column if not exists pending_intent_kind text,
  add column if not exists pending_intent_at timestamptz;

alter table public.subscription drop constraint if exists subscription_pending_intent_kind_check;
alter table public.subscription add constraint subscription_pending_intent_kind_check
  check (pending_intent_kind is null or pending_intent_kind in ('verify', 'charge'));

-- Le cron ne balaye que les lignes qui ont une carte : c'est la seule
-- condition pour prélever.
create index if not exists subscription_billing_idx
  on public.subscription (status, current_period_end)
  where stancer_card_id is not null;

-- Le patron lit son propre abonnement (statut, carte, prochain prélèvement).
-- Aucune policy d'écriture : tout passe par le service role (server actions
-- et cron), comme pour stancer_onboarding.
drop policy if exists "subscription_select_owner" on public.subscription;
create policy "subscription_select_owner" on public.subscription for select
  using (public.is_pizzeria_owner(pizzeria_id));

-- ----------------------------------------------------------------------------
-- 2. Chaque prélèvement, et la facture qui va avec
-- ----------------------------------------------------------------------------

create table if not exists public.subscription_payment (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  period_start timestamptz not null,
  period_end timestamptz not null,
  amount_ht_cents int not null,
  vat_rate numeric(5,4) not null default 0,
  vat_cents int not null default 0,
  total_cents int not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  stancer_intent_id text,
  stancer_payment_id text unique,
  card_brand text,
  card_last4 text,
  error text,
  -- Numérotation continue des factures (obligation légale) : posée au
  -- paiement réussi, jamais sur un échec.
  invoice_no text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

alter table public.subscription_payment enable row level security;

create index if not exists subscription_payment_pizzeria_idx
  on public.subscription_payment (pizzeria_id, created_at desc);

drop policy if exists "subscription_payment_select_owner" on public.subscription_payment;
create policy "subscription_payment_select_owner" on public.subscription_payment for select
  using (public.is_pizzeria_owner(pizzeria_id));

-- Numéro de facture : F-<année>-<compteur sur 5 chiffres>, jamais réutilisé.
-- security definer : seul le service role l'appelle (au succès du prélèvement).
create sequence if not exists public.subscription_invoice_seq;

create or replace function public.next_subscription_invoice_no()
returns text language sql volatile security definer set search_path = public as $$
  select 'F-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.subscription_invoice_seq')::text, 5, '0');
$$;

revoke all on function public.next_subscription_invoice_no() from public, anon, authenticated;
grant execute on function public.next_subscription_invoice_no() to service_role;
