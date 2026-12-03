-- Forneria — demandes de site sur-mesure (499 € HT), envoyées par le pizzaiolo
-- depuis « Mes pages » et suivies par l'admin depuis /dashboard/sites.
--
-- La facturation reste hors produit (devis/facture à la main, comme la table
-- `subscription`) : cette table ne fait que porter la demande et son avancement.
--
-- Volontairement SANS colonne de notes internes : le pizzaiolo lit sa propre
-- ligne (policy select ci-dessous), donc tout ce qui y est écrit lui est
-- visible. Les remarques internes vont sur la carte CRM (prospect_contact).
create table public.site_request (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  status text not null default 'nouvelle' check (status in
    ('nouvelle','en_discussion','acceptee','en_cours','livree','refusee')),
  -- Ce que le pizzaiolo veut, ce qu'il aime, comment le joindre.
  brief text not null default '',
  refs text not null default '',
  phone text not null default '',
  price_ht numeric(8,2) not null default 499,
  -- Jalons de la prestation, saisis par l'admin.
  quoted_at timestamptz,
  paid_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index site_request_pizzeria_idx on public.site_request(pizzeria_id, created_at desc);

alter table public.site_request enable row level security;

-- owns_pizzeria() vaut déjà « owner OU admin plateforme »
-- (20260815130000_forneria_platform_admin_sites.sql) : une seule policy
-- couvre le pizzaiolo qui suit sa demande et l'admin qui la traite.
create policy "site_request_select" on public.site_request for select
  using (public.owns_pizzeria(pizzeria_id));

create policy "site_request_insert" on public.site_request for insert
  with check (public.owns_pizzeria(pizzeria_id));

-- L'avancement est piloté par Forneria seule : le pizzaiolo ne repasse pas
-- sa demande en « livrée ».
create policy "site_request_update" on public.site_request for update
  using ((select public.is_platform_admin()))
  with check ((select public.is_platform_admin()));

create trigger site_request_updated_at before update on public.site_request
  for each row execute function update_updated_at_column();
