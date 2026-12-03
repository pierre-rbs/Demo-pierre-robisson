-- Forneria — la TVA de la caisse reposait sur le mauvais critère.
--
-- La grille posée en 20260912120000 croisait la catégorie de l'article avec le
-- mode de consommation, en tenant pour acquis qu'« à emporter » valait 5,5 % et
-- « sur place » 10 %. C'est faux, et faux dans le sens qui coûte cher : une
-- pizza emportée était facturée 5,5 % au lieu de 10 %, donc sous-déclarée.
--
-- Le critère légal (art. 278-0 bis et 279 du CGI, BOI-TVA-LIQ-30-10-10 et son
-- tableau BOI-ANNX-000495) n'est pas le LIEU mais la CONSOMMATION :
--
--   · Une vente à consommer sur place est présumée à consommation immédiate :
--     10 % sur tout, sauf l'alcool à 20 % — une canette servie à table comprise.
--   · Une pizza chaude emportée ou livrée est préparée en vue d'une
--     consommation immédiate : 10 % elle aussi. Le carton ne conserve rien,
--     elle ne bascule donc jamais à 5,5 %.
--   · 5,5 % ne vise que ce qui SE CONSERVE : produits conditionnés (sous vide,
--     surgelé, conserve), pain et pâtisseries, et les boissons non alcoolisées
--     en contenant fermé (bouteille, canette, brique, fût) emportées ou livrées.
--   · Une boisson non alcoolisée au verre, au gobelet ou à la pression reste à
--     10 % : le contenant ne permet pas de la conserver.
--   · L'alcool est à 20 % en toutes circonstances.
--
-- D'où quatre catégories, et un renversement : le mode de consommation ne
-- décide plus de rien, SAUF pour ce qui se conserve.
--
--   catégorie      | sur place | à emporter | livraison
--   ---------------+-----------+------------+----------
--   immediat       |    10 %   |    10 %    |   10 %
--   conditionne    |    10 %   |    5,5 %   |   5,5 %
--   alcool         |    20 %   |    20 %    |   20 %
--   autre          |    20 %   |    20 %    |   20 %
--
-- Les écritures déjà scellées gardent le taux qu'elles portaient : le registre
-- est inaltérable, et c'est bien ainsi — une correction de grille ne réécrit
-- pas le passé, elle vaut pour les ventes à venir.

/* ------------------------------------------------- 1. La grille des taux */

alter table public.vat_rate drop constraint if exists vat_rate_category_check;

-- La grille est un référentiel, pas un historique : on la remplace en entier.
-- (Aucune ligne n'a encore de valid_to ; le jour où un taux changera vraiment,
-- c'est valid_to qu'il faudra dater plutôt que de supprimer.)
delete from public.vat_rate;

alter table public.vat_rate add constraint vat_rate_category_check
  check (category in ('immediat', 'conditionne', 'alcool', 'autre'));

insert into public.vat_rate (category, mode, rate_bp, label) values
  ('immediat',    null,        1000, 'Préparé en vue d''une consommation immédiate'),
  ('conditionne', 'salle',     1000, 'Conditionné, mais consommé sur place'),
  ('conditionne', 'emporter',   550, 'Conditionné, emporté'),
  ('conditionne', 'livraison',  550, 'Conditionné, livré'),
  ('alcool',      null,        2000, 'Boissons alcoolisées'),
  ('autre',       null,        2000, 'Non alimentaire');

/* --------------------------------------- 2. La catégorie fiscale des articles */

alter table public.menu_item drop constraint if exists menu_item_vat_category_check;

-- 'food' devient 'immediat' : c'est ce que sont les pizzas, les plats, les
-- desserts servis et les boissons au verre. Le pizzaiolo n'a plus qu'à basculer
-- ses canettes et bouteilles fermées vers 'conditionne' s'il en vend à emporter.
update public.menu_item set vat_category = 'immediat' where vat_category = 'food';

alter table public.menu_item alter column vat_category set default 'immediat';
alter table public.menu_item add constraint menu_item_vat_category_check
  check (vat_category in ('immediat', 'conditionne', 'alcool', 'autre'));
