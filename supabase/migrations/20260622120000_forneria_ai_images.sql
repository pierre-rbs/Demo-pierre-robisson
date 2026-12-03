-- ----------------------------------------------------------------------------
-- Forneria — images de pizza normalisées par IA
--
-- Le pizzaiolo peut, à la place d'utiliser sa photo telle quelle, en générer
-- une version culinaire normalisée via OpenAI. L'image générée devient l'image
-- principale (bucket public `pizzeria-media`, colonne `image_url`) tandis que
-- la photo originale est conservée dans un bucket privé, consultable par le
-- seul propriétaire via signed URL.
-- ----------------------------------------------------------------------------

-- 1. Chemin de la photo originale dans le bucket privé (null si pas de version IA).
ALTER TABLE menu_item ADD COLUMN source_image_path text;

-- 2. Bucket privé pour les photos originales (sources des générations IA).
INSERT INTO storage.buckets (id, name, public)
VALUES ('pizzeria-private', 'pizzeria-private', false)
ON CONFLICT (id) DO NOTHING;

-- Pas de lecture publique : l'accès passe par des signed URLs côté serveur.
CREATE POLICY "private_auth_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'pizzeria-private' AND auth.role() = 'authenticated');
CREATE POLICY "private_auth_insert" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'pizzeria-private' AND auth.role() = 'authenticated');
CREATE POLICY "private_auth_update" ON storage.objects FOR UPDATE
  USING (bucket_id = 'pizzeria-private' AND auth.role() = 'authenticated');
CREATE POLICY "private_auth_delete" ON storage.objects FOR DELETE
  USING (bucket_id = 'pizzeria-private' AND auth.role() = 'authenticated');
