-- Forneria — la vue 3D éclatée devient le comportement par défaut des pizzas.
--
-- La 3D n'est plus un atlas généré par l'IA d'après la photo (payant, lent,
-- parfois raté) : la pizza est dessinée d'après sa liste d'ingrédients, sans
-- coût ni attente. On la propose donc d'office : au clic sur une pizza, la
-- vitrine l'ouvre en couches avec ses ingrédients. Le pizzaiolo peut toujours
-- la couper pizza par pizza depuis la fiche article.
--
-- Le défaut vaut pour tout nouvel article inséré sans valeur (import de carte,
-- carte de démarrage…). Les articles qui ne sont pas des pizzas d'une
-- pizzeria gardent la colonne à true sans effet : la vitrine ne propose la 3D
-- qu'aux pizzas des pizzerias (view3dReady), et l'action serveur la remet à
-- false pour tout autre type.
alter table public.menu_item alter column view3d_enabled set default true;

-- Les pizzas existantes des pizzerias passent à la 3D.
update public.menu_item m
   set view3d_enabled = true
  from public.pizzeria p
 where p.id = m.pizzeria_id
   and p.cuisine = 'pizzeria'
   and m.type = 'pizza'
   and m.view3d_enabled = false;
