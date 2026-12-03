-- Forneria — suppléments : articles de type « supplement », jamais vendus seuls,
-- proposés en cases à cocher à l'ajout au panier des produits ciblés.
-- applies_to (suppléments uniquement) : { "types": ["pizza","plat"], "item_ids": ["uuid", …] }
-- Un produit est ciblé si son type ∈ types OU son id ∈ item_ids. NULL/vide = jamais proposé.

ALTER TABLE menu_item DROP CONSTRAINT menu_item_type_check;
ALTER TABLE menu_item ADD CONSTRAINT menu_item_type_check
  CHECK (type IN ('pizza', 'plat', 'entree', 'dessert', 'boisson', 'supplement'));

ALTER TABLE menu_item ADD COLUMN applies_to jsonb DEFAULT NULL;
