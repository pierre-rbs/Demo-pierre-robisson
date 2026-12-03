-- Forneria — nouveau type d'article « plat » (burgers, pâtes, etc.)
-- Certaines pizzerias servent des plats autres que des pizzas ; la carte
-- gagne une section dédiée entre les pizzas et les entrées.

ALTER TABLE menu_item DROP CONSTRAINT menu_item_type_check;
ALTER TABLE menu_item ADD CONSTRAINT menu_item_type_check
  CHECK (type IN ('pizza', 'plat', 'entree', 'dessert', 'boisson'));
