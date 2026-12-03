-- Migration pour le storage des images de profil
-- Contient la configuration des buckets pour les avatars

-- ============================================================================
-- 1. Création du bucket pour les avatars
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 2. Politiques de sécurité pour le bucket avatars
-- ============================================================================

-- Tout le monde peut voir les avatars publics
CREATE POLICY "Public Access"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

-- Les utilisateurs authentifiés peuvent uploader leurs propres avatars
CREATE POLICY "Authenticated users can upload avatars"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars' AND
    auth.role() = 'authenticated'
  );

-- Les utilisateurs peuvent mettre à jour leurs propres avatars
CREATE POLICY "Users can update their own avatars"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars' AND
    auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'avatars' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Les utilisateurs peuvent supprimer leurs propres avatars
CREATE POLICY "Users can delete their own avatars"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Les admins peuvent tout supprimer
CREATE POLICY "Admins can delete any avatar"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars' AND
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid() AND profiles.role_type = 'admin'
    )
  );
