-- Forneria — archive des courriers de prospection générés.
-- Chaque génération du courrier (variante « vente » de /api/export-pdf) est
-- archivée : le PDF part dans le bucket privé, la ligne trace qui/quand.
-- Append-only : les métriques letter_* évoluent entre deux générations et un
-- envoi postal doit référencer une version précise du document.

create table public.prospect_letter (
  id uuid primary key,
  prospect_id uuid not null references public.prospect(id) on delete cascade,
  storage_path text not null,
  size_bytes integer not null,
  generated_at timestamptz not null default now(),
  generated_by_email text not null,
  -- Envoi postal (Merci Facteur) : null tant que rien n'a été envoyé.
  send_status text check (send_status in ('sending', 'sent', 'failed')),
  sent_at timestamptz,
  sent_by_email text,
  send_provider text,
  send_ref text,
  send_error text
);

create index prospect_letter_prospect_idx
  on public.prospect_letter (prospect_id, generated_at desc);

-- Comme prospect / prospect_contact : RLS activé sans policy — la table n'est
-- accessible qu'en service role, derrière le gate isPlatformAdmin.
alter table public.prospect_letter enable row level security;

-- Adresse postale structurée : l'API d'affranchissement exige un code postal
-- dédié ; `address` reste le texte libre rue/numéro.
alter table public.prospect add column postal_code text;
