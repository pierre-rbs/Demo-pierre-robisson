-- Forneria — la vue 3D dessinée s'étend aux burgers et aux salades.
--
-- Jusqu'ici, seule une pizza d'une pizzeria se dessinait : l'action serveur
-- remettait view3d_enabled à false sur tout autre type d'article (plats,
-- entrées, accompagnements) et sur le produit principal des autres cuisines
-- (les burgers d'une burgerie). Désormais la vitrine reconnaît aussi le
-- burger (le produit principal d'une burgerie, « Burger… » ou « Smash… »
-- ailleurs, un pain à burger dans la fiche) et la salade (« Salade… »,
-- « … bowl », « Poke… ») et les dessine d'après leurs ingrédients
-- (view3dDish, src/lib/forneria/view-3d.ts). La colonne ne dit plus que si le
-- restaurateur a coupé la 3D : active par défaut partout où elle peut
-- s'afficher, sans effet sur un article qui ne se dessine pas.
--
-- Ces false-là n'ont jamais été un choix : la fiche ne montrait pas
-- l'interrupteur pour ces articles. On les rallume. Les pizzas des
-- pizzerias ne sont pas touchées — un false y est une 3D coupée à la main.
-- Boissons, desserts et suppléments restent à false (jamais dessinés).
update public.menu_item m
   set view3d_enabled = true
  from public.pizzeria p
 where p.id = m.pizzeria_id
   and m.view3d_enabled = false
   and (m.type in ('plat', 'entree', 'side') or (m.type = 'pizza' and p.cuisine <> 'pizzeria'));
