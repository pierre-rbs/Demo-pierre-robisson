-- Forneria — écarter un lead devient un geste motivé, et les liens proposés par
-- l'IA se refusent.
--
-- Jusqu'ici, écarter passait par un window.prompt en texte libre : le motif
-- n'était affiché nulle part, ne se filtrait pas, et annuler le prompt écartait
-- quand même — sans rien dire. On lui donne un catalogue, que l'admin étend
-- depuis l'écran quand un cas nouveau se présente (« a déjà un site avec
-- commande en ligne », « chaîne ou franchise »…), et un lead peut porter
-- PLUSIEURS motifs : une maison fermée ET doublon, ça arrive.
--
-- Et puisqu'on refuse désormais un lien trouvé par la recherche assistée, on se
-- souvient de l'URL refusée : une prochaine recherche coûte, elle n'a pas à
-- reproposer ce qu'on a déjà écarté à la main.

/* ------------------------------------------------------ Catalogue de motifs */

-- Une table plutôt qu'une constante TS : un motif inventé pendant une session
-- de tri doit être là à la session suivante. Aucune policy, comme
-- prospect_lead — « admin plateforme » n'existe pas côté RLS, tout passe par le
-- service role après gate isPlatformAdminEmail.
create table public.prospect_dismiss_reason (
  id uuid primary key default gen_random_uuid(),

  -- Les virgules et accolades casseraient le filtre PostgREST `cs.{…}` sur
  -- dismissed_reasons (postgrest-js ne les échappe pas) : on les refuse à la
  -- source plutôt que de bricoler un échappement à chaque lecture. Le miroir
  -- exact de ce check vit dans crm-leads.ts (normalizeDismissReasonLabel).
  label text not null unique
    check (btrim(label) <> '' and length(label) <= 80 and label !~ '[,{}"\\]'),

  -- Ordre d'affichage des puces : les motifs du quotidien d'abord, ceux qu'on
  -- ajoute en cours de route à la suite.
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.prospect_dismiss_reason enable row level security;

-- Le socle de départ. on conflict : le local a pu être amorcé à la main.
insert into public.prospect_dismiss_reason (label, position) values
  ('A déjà un site avec commande en ligne', 10),
  ('Aucun réseau social',                   20),
  ('Définitivement fermée',                 30),
  ('Ce n''est pas une pizzeria',            40),
  ('Chaîne ou franchise',                   50),
  ('Doublon',                               60),
  ('Injoignable',                           70),
  ('Hors zone',                             80)
on conflict (label) do nothing;

/* --------------------------------------------------- Colonnes du prospect_lead */

alter table public.prospect_lead
  -- Plusieurs motifs par lead. not null default '{}' : un tableau vide se teste
  -- (cardinality = 0) sans se battre avec le null.
  add column dismissed_reasons text[] not null default '{}',
  -- URL déjà refusées à la main, tous canaux confondus. splitEnrichment les
  -- écarte : une recherche coûte, elle n'a pas à reproposer un lien qu'on a
  -- regardé et rejeté.
  add column rejected_links text[] not null default '{}';

-- Ce qui avait été tapé dans le prompt devient le premier motif.
update public.prospect_lead
   set dismissed_reasons = array[btrim(dismissed_reason)]
 where dismissed_at is not null
   and btrim(coalesce(dismissed_reason, '')) <> '';

-- dismissed_reason n'est PAS supprimée ici, à dessein : entre l'application de
-- cette migration en production et le déploiement Vercel qui lit la nouvelle
-- colonne, il y a une fenêtre. La dropper maintenant ferait planter l'écran
-- pendant cette fenêtre. Colonne morte à partir de ce commit — une migration de
-- nettoyage la retirera quand la prod aura tourné.

-- Le filtre de la vue « Écartés » : @> sur un text[], donc GIN. Partiel, parce
-- qu'on ne filtre les motifs que là.
create index prospect_lead_dismissed_reasons_idx
  on public.prospect_lead using gin (dismissed_reasons)
  where dismissed_at is not null;

/* ------------------------------------------------------------- Facettes */

-- Reprise à l'identique de 20260831120000, plus la facette des motifs. Elle est
-- la seule (avec les compteurs de statut) à porter sur les leads ÉCARTÉS et non
-- sur le vivier non traité : c'est dans cette vue-là qu'on s'en sert.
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
  union all select 'department', department,  count(*)::bigint from pending where department is not null group by department
  union all select 'dismiss_reason', r, count(*)::bigint
    from public.prospect_lead l, unnest(l.dismissed_reasons) as r
   where l.dismissed_at is not null
   group by r
  -- Les écartements d'avant le catalogue (prompt annulé) : sans cette entrée,
  -- ils seraient introuvables dès qu'on filtre par motif.
  union all select 'dismiss_reason', '__none__', count(*)::bigint
    from public.prospect_lead
   where dismissed_at is not null and cardinality(dismissed_reasons) = 0;
$$;

-- create or replace conserve les droits, mais on ne parie pas là-dessus.
revoke execute on function public.prospect_lead_facets() from public, anon, authenticated;
