-- Forneria — vue 3D éclatée d'une pizza.
--
-- Le pizzaiolo active l'option sur une pizza ; l'IA reconstitue alors, à
-- partir de la photo et de la liste d'ingrédients, un « atlas » PNG RGBA :
-- une grille de cases (2×2 ou 3×2) qui contient chaque couche vue du dessus
-- — la pâte, puis un ingrédient par case — sur fond transparent. La vitrine
-- assemble ces couches en 3D (Three.js) et les écarte à l'animation, à la
-- place de l'agrandissement de la photo.
--
--   view3d_enabled   : le petit logo « 3D » est proposé sur la carte de la
--                      vitrine (et seulement si un atlas est prêt).
--   view3d_status    : null | 'pending' | 'processing' | 'done' | 'failed'.
--   view3d_atlas_url : atlas généré (bucket public).
--   view3d_layers    : couches dans l'ordre des cases de l'atlas
--                      [{label, kind}] — kind ∈ dough | sauce | cheese | topping.
--   view3d_error     : message si la génération a échoué.
--   view3d_job_token : jeton de la dernière demande ; un job dont le jeton ne
--                      correspond plus est obsolète (relance, changement de photo).
--
-- Une seule génération par article (pas de styles) : les colonnes vivent sur
-- menu_item, lu par la vitrine avec le reste de la carte (RLS publique des
-- vitrines publiées), et suivi par le Realtime déjà ouvert sur la table.
alter table public.menu_item
  add column view3d_enabled boolean not null default false,
  add column view3d_status text
    check (view3d_status in ('pending', 'processing', 'done', 'failed')),
  add column view3d_atlas_url text,
  add column view3d_layers jsonb not null default '[]'::jsonb,
  add column view3d_error text,
  add column view3d_job_token uuid;

-- Journal des coûts : l'atlas est un appel gpt-image-1 de plus.
alter table public.platform_cost drop constraint if exists platform_cost_kind_check;
alter table public.platform_cost add constraint platform_cost_kind_check
  check (kind in (
    'letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
    'menu-import', 'google-photos', 'content-assist', 'lead-enrich', 'blog-cover',
    'menu-item-3d'
  ));
