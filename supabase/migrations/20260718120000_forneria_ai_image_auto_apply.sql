-- Forneria — auto-application des visuels IA lancés depuis le tri des photos
-- Google : la décision est actée au moment du tri (choix du style en début de
-- session), la variante générée devient l'image affichée (menu_item.image_url)
-- dès la fin du job, sans repasser par la fiche. Les générations manuelles
-- (fiche produit) restent à false : la variante attend d'être choisie.

ALTER TABLE menu_item_ai_image ADD COLUMN auto_apply boolean NOT NULL DEFAULT false;
