-- Forneria — transfert de propriété par le pizzaiolo (vente du fonds de
-- commerce) : le vendeur saisit l'email du repreneur depuis ses Réglages,
-- le repreneur reçoit un lien /reprise/{token} et récupère le site en se
-- connectant ou en créant son compte. Le vendeur peut annuler tant que le
-- transfert n'est pas réclamé. Distinct de prospect_invite (flux QR admin) :
-- pas de passage CRM « gagné », pas d'essai posé, abonnement inchangé.

create table public.owner_transfer (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  -- Vendeur au moment de l'initiation : le claim exige que la pizzeria lui
  -- appartienne ENCORE (sinon le lien est inerte — l'owner a changé entre-temps).
  from_owner_id uuid not null references public.profiles(id) on delete cascade,
  to_email text not null,
  -- Généré côté Node : crypto.randomBytes(16).toString("base64url").
  token text not null unique,
  status text not null default 'pending' check (status in ('pending', 'claimed', 'cancelled')),
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  claimed_by uuid references auth.users(id) on delete set null
);

-- Un seul transfert en attente par pizzeria (garde DB en plus de la garde applicative).
create unique index owner_transfer_one_pending_idx on public.owner_transfer(pizzeria_id) where status = 'pending';
-- Claim différé au premier login : matching sur l'email du repreneur.
create index owner_transfer_email_idx on public.owner_transfer(lower(to_email)) where status = 'pending';

-- Lecture : le propriétaire actuel de la pizzeria (le vendeur voit son transfert
-- en attente dans ses réglages). Écritures : service role uniquement — aucune
-- policy insert/update/delete, même posture que prospect_invite / email_outbox.
alter table public.owner_transfer enable row level security;

create policy "owner_transfer_select" on public.owner_transfer
  for select using (
    exists (select 1 from public.pizzeria p where p.id = pizzeria_id and p.owner_id = auth.uid())
  );
