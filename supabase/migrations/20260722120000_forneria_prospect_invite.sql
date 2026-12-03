-- Forneria — invitations de prospection : le super admin crée un site de démo
-- pour une pizzeria prospectée, imprime un courrier avec un QR code vers
-- /{slug}/offre/{token}. Le prospect y voit SON site avec un bandeau personnel
-- où il saisit son email pour récupérer le site (transfert automatique tant
-- que l'owner actuel est un admin plateforme). 1 invitation pending max par
-- pizzeria en pratique (getOrCreateInvite réutilise, regenerate révoque).

create table public.prospect_invite (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  -- Généré côté Node : crypto.randomBytes(16).toString("base64url").
  token text not null unique,
  status text not null default 'pending' check (status in ('pending', 'claimed', 'revoked')),
  -- Email saisi dans le bandeau quand aucun compte n'existe encore : le claim
  -- se fait par correspondance email au premier passage dans le dashboard.
  prospect_email text,
  email_submitted_at timestamptz,
  expires_at timestamptz not null default now() + interval '90 days',
  claimed_at timestamptz,
  claimed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index prospect_invite_pizzeria_idx on public.prospect_invite(pizzeria_id);
create index prospect_invite_email_idx on public.prospect_invite(lower(prospect_email)) where status = 'pending';

-- Lecture : le propriétaire de la pizzeria (l'admin voit son lien dans les
-- réglages). Écritures : service role uniquement (création, claim, révocation),
-- même posture que email_send_slot — aucune policy insert/update/delete.
alter table public.prospect_invite enable row level security;

create policy "prospect_invite_select" on public.prospect_invite
  for select using (
    exists (select 1 from public.pizzeria p where p.id = pizzeria_id and p.owner_id = auth.uid())
  );
