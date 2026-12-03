-- Forneria — nouveau type d'article « side » (frites, potatoes, onion rings,
-- riz…) : les accompagnements qui se vendent à côté du produit principal.
-- Jusqu'ici les concepts squattaient le type « entree » pour leurs sides
-- (burger → « Sides », sain → « À côté ») ; la catégorie devient réelle.

ALTER TABLE menu_item DROP CONSTRAINT menu_item_type_check;
ALTER TABLE menu_item ADD CONSTRAINT menu_item_type_check
  CHECK (type IN ('pizza', 'plat', 'entree', 'side', 'dessert', 'boisson', 'supplement'));
