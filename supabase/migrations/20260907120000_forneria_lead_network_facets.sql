-- Forneria — les facettes du vivier disent enfin sur quel réseau on peut
-- frapper.
--
-- Le passage social (20260904120000) se fait sur Instagram OU sur Facebook,
-- et l'écran ne savait pas dire combien de maisons relèvent de l'un, de
-- l'autre, ou des deux. Sans ce nombre, impossible de dimensionner une
-- session : on découvrait au fil du scroll qu'un tiers du vivier n'a qu'une
-- page Facebook, et le compte Instagram de Forneria n'y peut rien.
--
-- Quatre valeurs EXCLUSIVES, qui s'additionnent au vivier vivant :
-- « instagram » (Instagram seul), « facebook » (Facebook seul), « both »
-- (les deux), « none » (aucun compte repéré, donc rien à faire tant qu'on ne
-- lui en trouve pas un).
--
-- Périmètre : dismissed_at is null — les écartées ne sont plus démarchées, les
-- compter fausserait le reste à faire. Les promues, elles, restent dedans :
-- une carte au pipeline mérite le passage social autant qu'un lead du vivier,
-- c'est déjà la règle de listSocialTodo. Cette facette ne partage donc PAS le
-- périmètre `pending` des facettes de filtre (score, segment, département) —
-- l'écran le dit en toutes lettres.
--
-- Pas d'index : ce sont deux tests de nullité sur 6 000 lignes, le seq scan
-- est instantané et la fonction est stable — chaque chargement de l'écran la
-- rejoue, donc le compte suit la moindre correction de lien.

create or replace function public.prospect_lead_facets()
returns table (facet text, value text, n bigint)
language sql
stable
as $$
  with pending as (
    select * from public.prospect_lead
    where prospect_id is null and dismissed_at is null
  ),
  -- Le vivier vivant, réduit à la seule question posée : quel réseau ?
  -- Mêmes tests de nullité que les filtres de la liste, pour que la statistique
  -- et le filtre ne racontent jamais deux histoires différentes.
  live_network as (
    select case
             when instagram_url is not null and facebook_url is not null then 'both'
             when instagram_url is not null then 'instagram'
             when facebook_url is not null then 'facebook'
             else 'none'
           end as network
      from public.prospect_lead
     where dismissed_at is null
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
  union all select 'network',    network,     count(*)::bigint from live_network group by network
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

-- Rollback : réappliquer la définition de 20260902130000 (la même, sans le CTE
-- live_network ni la ligne 'network').
