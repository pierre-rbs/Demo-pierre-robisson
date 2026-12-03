-- Forneria — le repérage se trace réseau par réseau.
--
-- enriched_at disait « on a cherché les comptes de cette maison » : une seule
-- date pour deux réseaux. Poser la Page Facebook suffisait donc à sortir la
-- fiche de la file, et son Instagram n'était plus jamais cherché. Constat du
-- 15/09/2026 : sur 309 pizzerias fouillées, 127 n'avaient que Facebook, 17 que
-- Instagram, 121 rien — et Pierre retrouvait à la main, dans l'application,
-- des comptes Instagram que la recherche web n'avait pas vus.
--
-- Une date par réseau : « ce réseau a été cherché, et quand ». Posée quand on
-- y pose un compte ET quand on le déclare introuvable ; remise à null quand on
-- efface le lien, pour qu'un mauvais compte retiré rende la fiche à la file.
-- enriched_at reste la date de la dernière fouille, tous réseaux confondus.
--
-- Pas de rattrapage des données : les fouilles d'avant n'ont cherché qu'au web,
-- et c'est justement ce qui a raté. Laisser les deux dates à null fait revenir
-- d'elles-mêmes, en tête de file, les 265 fiches incomplètes.
--
-- Aucun grant à étendre : les nouvelles colonnes héritent des droits de la
-- table (ALTER DEFAULT PRIVILEGES de 20260707130000).

alter table public.prospect_lead
  add column if not exists ig_searched_at timestamptz,
  add column if not exists fb_searched_at timestamptz;

comment on column public.prospect_lead.ig_searched_at is
  'Date à laquelle Instagram a été cherché pour cette maison (web + recherche dans l''application), compte trouvé ou non. Null = à chercher.';
comment on column public.prospect_lead.fb_searched_at is
  'Date à laquelle Facebook a été cherché pour cette maison (web + recherche dans Facebook), Page trouvée ou non. Null = à chercher.';

-- La file de repérage change de prédicat : une maison y reste tant qu'UN de ses
-- deux réseaux n'est ni connu ni cherché. Même règle que l'index qu'il
-- remplace (20260908120000) — prédicat recopié mot pour mot par listLinksTodo
-- (crm.ts), source hors prédicat pour qu'il serve encore le jour où la réserve
-- entrera dans la file.
drop index if exists public.prospect_lead_links_todo_idx;
create index if not exists prospect_lead_links_todo_idx
  on public.prospect_lead (score desc nulls last)
  where dismissed_at is null
    and (
      (instagram_url is null and ig_searched_at is null)
      or (facebook_url is null and fb_searched_at is null)
    );

-- Rollback :
--
--   drop index if exists public.prospect_lead_links_todo_idx;
--   create index prospect_lead_links_todo_idx on public.prospect_lead (score desc nulls last)
--     where dismissed_at is null and enriched_at is null and instagram_url is null and facebook_url is null;
--   alter table public.prospect_lead drop column if exists ig_searched_at, drop column if exists fb_searched_at;
