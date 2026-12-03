-- Forneria — notes libres de la plateforme (super admin) : clé → texte.
-- Première clé : 'ideal_customer', la description du client idéal affichée
-- dans l'onglet Ventes du CRM. Aucune policy RLS : « admin plateforme »
-- n'existe pas côté RLS (env var PLATFORM_ADMIN_EMAILS), tout passe par le
-- service role après gate isPlatformAdminEmail — même posture que prospect_script.
create table public.platform_note (
  key text primary key,
  body text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.platform_note enable row level security;

create trigger platform_note_updated_at
  before update on public.platform_note
  for each row execute function update_updated_at_column();
