-- Forneria — suivi « vu » des variantes IA : une variante générée (done) dont
-- seen_at est null n'a pas encore été consultée depuis sa génération → badge
-- « Visuel IA prêt » sur la ligne de l'article dans la page Menu.

ALTER TABLE menu_item_ai_image ADD COLUMN seen_at timestamptz;

-- Les variantes déjà générées avant cette migration sont considérées comme
-- vues : pas de badge rétroactif sur toute la carte au déploiement.
UPDATE menu_item_ai_image SET seen_at = now() WHERE status = 'done';
