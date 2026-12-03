-- Forneria — information du consommateur sur la carte en ligne.
--
-- Une carte en ligne doit dire au client ce que la loi exige : les
-- allergènes de chaque plat (règlement INCO 1169/2011, annexe II — les 14
-- à déclaration obligatoire), l'origine des viandes servies (décret
-- 2002-1465 pour le bœuf, étendu au porc, à la volaille et à l'ovin), et des
-- prix TTC. Les mentions légales, elles, existent déjà (legal_name, siret).
--
--   menu_item.allergens             : tableau de clés du registre applicatif
--                                     (src/lib/forneria/allergens.ts), trié par
--                                     numéro INCO. Détecté depuis les
--                                     ingrédients, puis relu par le pizzaiolo.
--   menu_item.allergens_confirmed_at : moment de la relecture — null = jamais
--                                     relu. La vitrine n'affiche alors RIEN
--                                     pour cet article : une détection
--                                     automatique n'est jamais exposée comme
--                                     une déclaration.
--   pizzeria.meat_origins           : { bovine?, porcine?, volaille?, ovine?,
--                                     autre? } → texte libre (« France »,
--                                     « UE »…). Vide = non affiché.
--   pizzeria.allergen_notice        : mention traces / contamination croisée
--                                     affichée sous la carte. Vide = la
--                                     phrase proposée par la plateforme.
--
-- Pas de RLS à toucher : ce sont des informations publiques, lues par la
-- vitrine avec le reste de la carte. Pas de backfill non plus : les articles
-- existants entrent dans le backlog « à confirmer » du dashboard.
alter table public.menu_item
  add column allergens jsonb not null default '[]'::jsonb
    check (jsonb_typeof(allergens) = 'array'),
  add column allergens_confirmed_at timestamptz;

alter table public.pizzeria
  add column meat_origins jsonb not null default '{}'::jsonb
    check (jsonb_typeof(meat_origins) = 'object'),
  add column allergen_notice text not null default '';
