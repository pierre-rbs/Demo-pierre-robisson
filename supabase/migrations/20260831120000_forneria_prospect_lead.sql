-- Forneria — vivier de prospection (onglet « Base »), importé d'un classeur
-- d'extraction Google Places + SIRENE.
--
-- prospect est la liste de TRAVAIL du kanban : quelques dizaines de cartes
-- chargées en entier à chaque rendu, ordonnées à la main. Y déverser 6 000
-- fiches noierait le board et viderait la colonne position de son sens. Une
-- ligne d'ici devient une carte le jour où l'admin clique « Au pipeline », et
-- pas avant.
--
-- Aucune policy : « admin plateforme » n'existe pas côté RLS (c'est l'env var
-- PLATFORM_ADMIN_EMAILS), tout l'accès passe par le service role après gate
-- isPlatformAdminEmail (posture email_send_slot).
create table public.prospect_lead (
  id uuid primary key default gen_random_uuid(),

  -- Feuille d'origine : 'prospects' = le nom ou le SIRENE confirme une
  -- pizzeria ; 'reserve' = remonté par la recherche mais le nom ne dit rien
  -- (brasseries, snacks) — à ouvrir avant de trancher.
  source text not null check (source in ('prospects', 'reserve')),

  -- Nom + CP + adresse normalisés, calculé à l'import. UNIQUE : ré-importer un
  -- classeur plus frais est un upsert, pas 6 000 doublons.
  import_key text not null unique,

  -- Données d'extraction. Volontairement SANS check (contrairement à source) :
  -- ce sont les valeurs d'un fichier tiers, et une prochaine extraction qui
  -- inventerait un segment ne doit pas faire échouer tout un import. La
  -- validation vit côté app, dans crm-leads.ts.
  score integer,                    -- 6 = aucun site ET ouverte < 18 mois … 1 = site propre
  segment text,
  link_detail text,                 -- Facebook, Eatbu, Wix, Linktree… quand il y a un lien
  confidence text,                  -- 'Confirmé (SIRENE)' | 'Probable' | 'À vérifier'

  name text not null,
  city text,
  postal_code text,
  address text,
  phone text,
  website text,

  -- Appariement SIRENE — feuille « Prospects » uniquement.
  manager_name text,
  opened_on date,
  siret text,

  facebook_url text,
  instagram_url text,
  -- Note libre de l'admin (la colonne existe dans le classeur, elle arrive vide).
  notes text,

  -- Département : le premier réflexe de tri du terrain. Colonne générée pour
  -- pouvoir l'indexer et l'agréger, plutôt qu'un left() à la lecture.
  department text generated always as (nullif(left(coalesce(postal_code, ''), 2), '')) stored,

  -- Champ de recherche unique : UN ilike au lieu d'un .or() sur quatre
  -- colonnes, dont l'échappement PostgREST (virgules et parenthèses des noms
  -- de pizzeria) est un nid à bugs.
  search_text text generated always as (
    lower(coalesce(name, '') || ' ' || coalesce(city, '') || ' ' ||
          coalesce(postal_code, '') || ' ' || coalesce(address, ''))
  ) stored,

  -- Carte née de ce lead. SET NULL comme partout : supprimer la carte rend le
  -- lead au vivier, elle ne le fait pas disparaître. prospect_id = l'état
  -- courant, promoted_at = la trace historique qui, elle, ne bouge plus.
  prospect_id uuid references public.prospect(id) on delete set null,
  promoted_at timestamptz,

  -- Écarté à la main (fermé, doublon, hors cible) : sort des listes de travail
  -- sans être supprimé, pour ne pas le revoir remonter au prochain import.
  dismissed_at timestamptz,
  dismissed_reason text,

  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index partiel sur la requête qui porte tout l'écran : le vivier non traité,
-- trié du plus chaud au plus froid. Les autres filtres se contentent d'un seq
-- scan à cette volumétrie.
create index prospect_lead_triage_idx
  on public.prospect_lead (score desc, city, name)
  where prospect_id is null and dismissed_at is null;
create index prospect_lead_department_idx on public.prospect_lead (department);
create index prospect_lead_prospect_idx on public.prospect_lead (prospect_id);

alter table public.prospect_lead enable row level security;

create trigger prospect_lead_updated_at before update on public.prospect_lead
  for each row execute function update_updated_at_column();

-- Compteurs de la barre de filtres en UNE requête : PostgREST ne sait pas
-- agréger, et les remonter par une trentaine de count=exact serait absurde.
-- Les facettes portent sur le vivier NON TRAITÉ — l'admin filtre pour trouver
-- du travail restant, pas pour compter ce qu'il a déjà fait.
create or replace function public.prospect_lead_facets()
returns table (facet text, value text, n bigint)
language sql
stable
as $$
  with pending as (
    select * from public.prospect_lead
    where prospect_id is null and dismissed_at is null
  )
  select 'total'::text, 'all'::text, count(*)::bigint from public.prospect_lead
  union all select 'status', 'pending',   count(*)::bigint from pending
  union all select 'status', 'promoted',  count(*)::bigint from public.prospect_lead where prospect_id is not null
  union all select 'status', 'dismissed', count(*)::bigint from public.prospect_lead where dismissed_at is not null
  union all select 'score',      score::text, count(*)::bigint from pending where score is not null group by score
  union all select 'segment',    segment,     count(*)::bigint from pending where segment is not null group by segment
  union all select 'confidence', confidence,  count(*)::bigint from pending where confidence is not null group by confidence
  union all select 'source',     source,      count(*)::bigint from pending group by source
  union all select 'department', department,  count(*)::bigint from pending where department is not null group by department;
$$;

-- Postgres accorde EXECUTE à PUBLIC par défaut : sans ce revoke, la fonction
-- serait appelable en anon. service_role garde le sien via l'ALTER DEFAULT
-- PRIVILEGES de 20260707130000_forneria_default_privileges.
revoke execute on function public.prospect_lead_facets() from public, anon, authenticated;
