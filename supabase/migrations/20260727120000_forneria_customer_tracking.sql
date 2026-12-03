-- Suivi clients : prénom/nom séparés + consentement marketing.
-- client_name reste la source d'affichage (KDS, tickets, emails) : rempli « Prénom Nom ».
-- marketing_consent NULL = inconnu (commandes antérieures), true/false = choix explicite.
ALTER TABLE pizza_order
  ADD COLUMN first_name text,
  ADD COLUMN last_name text,
  ADD COLUMN marketing_consent boolean;
