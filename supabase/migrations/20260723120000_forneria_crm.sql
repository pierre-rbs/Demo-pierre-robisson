-- Forneria — CRM de prospection (kanban super admin) + suivi manuel des
-- abonnements. Aucune policy : « admin plateforme » n'existe pas côté RLS
-- (c'est l'env var PLATFORM_ADMIN_EMAILS), tout l'accès passe par le service
-- role après gate isPlatformAdminEmail (posture email_send_slot).

create table public.prospect (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text,
  address text,
  phone text,
  email text,
  notes text,
  stage text not null default 'a_prospecter' check (stage in
    ('a_prospecter','demo_creee','courrier_envoye','relance','discussion','gagne','perdu')),
  -- Lien optionnel vers le site démo. SET NULL : supprimer une démo ne doit
  -- jamais faire disparaître la carte de prospection.
  pizzeria_id uuid references public.pizzeria(id) on delete set null,
  -- Dénormalisé depuis prospect_contact (maj par logProspectContact) :
  -- le kanban se rend sans join.
  last_contact_at timestamptz,
  next_followup_at timestamptz,
  -- Ordre manuel dans la colonne (drag-and-drop).
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index prospect_stage_idx on public.prospect(stage, position);
create index prospect_pizzeria_idx on public.prospect(pizzeria_id);
alter table public.prospect enable row level security;
create trigger prospect_updated_at before update on public.prospect
  for each row execute function update_updated_at_column();

create table public.prospect_contact (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospect(id) on delete cascade,
  method text not null check (method in ('courrier','tel','visite','email')),
  note text,
  contacted_at timestamptz not null default now(),
  next_followup_at timestamptz,
  created_at timestamptz not null default now()
);
create index prospect_contact_prospect_idx on public.prospect_contact(prospect_id, contacted_at desc);
alter table public.prospect_contact enable row level security;

-- Suivi manuel des abonnements (aucune mécanique de facturation encore) :
-- trial_start est posé automatiquement au transfert (claimed_at de
-- l'invitation), le reste est saisi par l'admin depuis l'onglet Ventes.
create table public.subscription (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null unique references public.pizzeria(id) on delete cascade,
  status text not null default 'trialing' check (status in ('trialing','active','past_due','canceled')),
  monthly_price numeric(8,2) not null default 0,
  trial_start timestamptz,
  trial_end timestamptz,
  started_at timestamptz,
  canceled_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscription enable row level security;
create trigger subscription_updated_at before update on public.subscription
  for each row execute function update_updated_at_column();
