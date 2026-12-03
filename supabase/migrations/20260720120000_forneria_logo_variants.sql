-- Forneria — logo en deux versions + choix logo/texte.
-- logo_url (existant) = version sombre, affichée sur la barre de navigation (fond crème clair).
-- logo_light_url = version claire, affichée à la place du nom dans le hero de la page d'accueil (fond sombre).
-- show_logo = le tenant choisit d'afficher son logo ou le nom en texte ; défaut true pour
-- conserver le comportement actuel (la navbar affichait déjà le logo dès qu'il existait).
ALTER TABLE pizzeria
  ADD COLUMN logo_light_url text,
  ADD COLUMN show_logo boolean NOT NULL DEFAULT true;
