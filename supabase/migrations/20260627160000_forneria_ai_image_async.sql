-- ----------------------------------------------------------------------------
-- Forneria — génération d'image IA asynchrone (Vercel Queue)
--
-- La génération OpenAI (30-60 s) est déplacée en arrière-plan : le pizzaiolo
-- peut fermer la fenêtre, l'image générée devient l'image principale par défaut
-- une fois prête, et il peut revenir à sa photo uploadée à tout moment.
--
--   uploaded_image_url : photo uploadée par le pizzaiolo (bucket public) —
--                        affichée immédiatement et cible du « revenir à ma photo ».
--   ai_image_url       : version culinaire générée par IA (bucket public).
--   ai_image_status    : null | 'pending' | 'processing' | 'done' | 'failed'.
--   ai_image_error     : message d'erreur si la génération a échoué.
--
-- `image_url` reste l'image affichée (= ai_image_url par défaut une fois prête,
-- ou uploaded_image_url si le pizzaiolo revient à sa photo).
-- ----------------------------------------------------------------------------

ALTER TABLE menu_item ADD COLUMN uploaded_image_url text;
ALTER TABLE menu_item ADD COLUMN ai_image_url text;
ALTER TABLE menu_item ADD COLUMN ai_image_status text;
ALTER TABLE menu_item ADD COLUMN ai_image_error text;

-- Realtime : le dashboard s'abonne aux changements de statut pour afficher le
-- toast « version IA prête » même éditeur fermé. La policy `menu_select`
-- (owns_pizzeria) filtre déjà les lignes reçues par le propriétaire connecté.
ALTER PUBLICATION supabase_realtime ADD TABLE menu_item;

-- REPLICA IDENTITY FULL : expose l'ancienne valeur de `ai_image_status` dans le
-- payload Realtime, pour ne notifier que sur la *transition* vers done/failed
-- (et ne pas re-toaster à chaque changement d'image lors d'un « revert »).
ALTER TABLE menu_item REPLICA IDENTITY FULL;
