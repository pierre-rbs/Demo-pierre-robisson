-- Forneria — tailles/variantes de prix sur les articles.
-- sizes = [{ "label": "33 cm", "price": 12.5 }, …] ; '[]' = prix unique (price).
-- Convention applicative : quand sizes est non vide, price = prix le plus bas
-- (affichage « dès X € ») et was n'est pas utilisé.

ALTER TABLE menu_item ADD COLUMN sizes jsonb NOT NULL DEFAULT '[]'::jsonb;
