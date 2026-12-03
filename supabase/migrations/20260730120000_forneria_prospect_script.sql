-- Forneria — trames commerciales orales (scripts d'appel) du CRM super admin.
-- Aucune policy RLS : « admin plateforme » n'existe pas côté RLS (env var
-- PLATFORM_ADMIN_EMAILS), tout passe par le service role après gate
-- isPlatformAdminEmail — même posture que prospect / prospect_contact.
create table public.prospect_script (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.prospect_script enable row level security;

create trigger prospect_script_updated_at
  before update on public.prospect_script
  for each row execute function update_updated_at_column();
