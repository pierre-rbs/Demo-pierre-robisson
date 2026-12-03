-- Forneria — point focal de l'image d'un article (en % de la largeur/hauteur).
-- Utilisé comme object-position/background-position partout où l'image est
-- recadrée (cartes vitrine, vignettes), pour que le sujet reste visible quel
-- que soit le format d'écran. 50/50 = centre (comportement historique).

ALTER TABLE menu_item
  ADD COLUMN image_focus_x smallint NOT NULL DEFAULT 50
    CHECK (image_focus_x BETWEEN 0 AND 100),
  ADD COLUMN image_focus_y smallint NOT NULL DEFAULT 50
    CHECK (image_focus_y BETWEEN 0 AND 100);
