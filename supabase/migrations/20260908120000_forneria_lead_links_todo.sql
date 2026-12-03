-- Forneria — la file du repérage des liens.
--
-- Le passage social exige un compte déjà connu ; la moitié du vivier n'en a
-- aucun. Entre les deux, « trouver l'Instagram des maisons qui n'en ont pas »
-- n'avait ni file, ni tri, ni périmètre : chaque session refaisait sa propre
-- sélection, et repassait sur des fiches déjà fouillées la veille — toujours
-- vides, toujours en tête de liste.
--
-- Rien à ajouter en colonne : enriched_at existe depuis 20260901120000 et dit
-- déjà « la recherche est passée ici », posée même quand elle n'a rien trouvé.
-- Ce qui manquait, c'est de la LIRE. D'où cet index, et rien d'autre.

-- Même principe que prospect_lead_social_todo_idx (20260904120000) : un index
-- partiel dont le prédicat est recopié mot pour mot par le filtre applicatif,
-- sans quoi la requête retombe en seq scan sans que rien ne le signale. Il
-- fond au fur et à mesure que le repérage avance.
--
-- source reste HORS du prédicat, volontairement : la file ne veut aujourd'hui
-- que les pizzerias (source = 'prospects'), mais un index partiel plus large
-- que la requête reste utilisable — le jour où l'on ouvrira la file à la
-- réserve, il n'y aura pas à le refaire.
create index if not exists prospect_lead_links_todo_idx
  on public.prospect_lead (score desc nulls last)
  where dismissed_at is null
    and enriched_at is null
    and instagram_url is null
    and facebook_url is null;

-- La colonne trace désormais les deux mains : la recherche assistée du
-- dashboard (SerpAPI + Haiku, qui se paie) ET la fouille faite par Claude
-- depuis le MCP. Dans les deux cas la question est la même — a-t-on déjà
-- cherché les comptes de cette maison, et quand.
comment on column public.prospect_lead.enriched_at is
  'Date de la dernière recherche de liens, payante (dashboard) ou faite à la main (MCP). Posée même quand rien n''a été trouvé : c''est ce qui sort la fiche de la file de repérage.';

-- Rollback :
--
--   drop index if exists public.prospect_lead_links_todo_idx;
--   comment on column public.prospect_lead.enriched_at is null;
