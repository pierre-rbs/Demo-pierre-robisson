-- ----------------------------------------------------------------------------
-- Page « Actualités » vitrine : actus manuelles + posts Instagram synchronisés.
--
-- Une seule table news_post pour les deux sources : le flux public est une
-- requête unique triée par posted_at, avec un seul jeu de policies. Les posts
-- Instagram sont upsertés par la synchro (service_role) sur la clé
-- (pizzeria_id, instagram_media_id) ; les images sont réhébergées dans le
-- bucket pizzeria-media car les URLs CDN d'Instagram sont signées et expirent.
--
-- Le lien nav « Actualités » de la vitrine est piloté par pizzeria.has_news,
-- maintenu par trigger : navFor() ne dispose que de la config déjà chargée,
-- et les écritures viennent de trois chemins (cron service_role, actions CRUD
-- du pizzaiolo, suppressions de posts disparus d'Instagram).
-- ----------------------------------------------------------------------------

-- 1. Flux Actualités
CREATE TABLE news_post (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('instagram', 'manual')),
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  image_url text,
  image_path text,
  published boolean NOT NULL DEFAULT true,
  posted_at timestamptz NOT NULL DEFAULT now(),
  instagram_media_id text,
  instagram_permalink text,
  instagram_media_type text CHECK (instagram_media_type IN ('IMAGE', 'VIDEO', 'CAROUSEL_ALBUM')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_news_post_ig_media ON news_post(pizzeria_id, instagram_media_id)
  WHERE instagram_media_id IS NOT NULL;
CREATE INDEX idx_news_post_feed ON news_post(pizzeria_id, published, posted_at DESC);

CREATE TRIGGER news_post_updated_at BEFORE UPDATE ON news_post
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE news_post ENABLE ROW LEVEL SECURITY;
CREATE POLICY "news_select" ON news_post FOR SELECT
  USING (pizzeria_is_published(pizzeria_id) OR owns_pizzeria(pizzeria_id));
CREATE POLICY "news_write" ON news_post FOR ALL
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

-- 2. Liaison Instagram : état non sensible sur pizzeria
ALTER TABLE pizzeria
  ADD COLUMN IF NOT EXISTS instagram_connected boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS instagram_username text,
  ADD COLUMN IF NOT EXISTS instagram_user_id text,
  ADD COLUMN IF NOT EXISTS instagram_last_sync_at timestamptz,
  ADD COLUMN IF NOT EXISTS has_news boolean NOT NULL DEFAULT false;

-- 3. Token chiffré (long-lived 60 j ; Instagram n'a pas de refresh_token
--    séparé : le refresh se fait avec le token lui-même)
ALTER TABLE pizzeria_secrets
  ADD COLUMN IF NOT EXISTS instagram_access_token_enc text,
  ADD COLUMN IF NOT EXISTS instagram_token_expires_at timestamptz;

-- 4. Maintien de pizzeria.has_news
CREATE OR REPLACE FUNCTION public.refresh_has_news() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := COALESCE(NEW.pizzeria_id, OLD.pizzeria_id);
BEGIN
  UPDATE pizzeria SET has_news =
    EXISTS (SELECT 1 FROM news_post WHERE pizzeria_id = pid AND published)
  WHERE id = pid;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_news_post_has_news
  AFTER INSERT OR UPDATE OF published OR DELETE ON news_post
  FOR EACH ROW EXECUTE FUNCTION public.refresh_has_news();
