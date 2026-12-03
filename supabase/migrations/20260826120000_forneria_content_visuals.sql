-- Forneria — un post peut porter PLUSIEURS visuels : un carrousel P2 en compte
-- quatre, et visual_url n'en stockait qu'un. La colonne devient un tableau
-- ORDONNÉ : sur Instagram l'ordre est le lien, la 1re image est la slide 1 —
-- inutile d'apparier les images aux entrées de `slides`, qui portent déjà le
-- libellé et l'annotation de chaque slide. Un post statique a simplement une
-- seule entrée.

alter table public.content_post add column visual_urls jsonb not null default '[]'::jsonb;

-- Reprise de l'existant : le visuel unique devient le premier du tableau.
update public.content_post
   set visual_urls = jsonb_build_array(visual_url)
 where visual_url is not null and visual_url <> '';

alter table public.content_post drop column visual_url;
