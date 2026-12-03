-- Forneria — tri manuel des photos Google Maps : le job ne fait plus que
-- récupérer les photos (+ suggestion IA par photo), l'attribution devient
-- manuelle photo par photo dans le dashboard. Le suivi quitte menu_import
-- (la récupération marche désormais sans import, bouton dédié) : nouvelle
-- paire google_photo_fetch (suivi du job, Realtime) / google_photo (photos
-- persistées pour un tri reprenable).

CREATE TABLE google_photo_fetch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL UNIQUE REFERENCES pizzeria(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  error text,
  -- Nombre de photos récupérées (toast de fin + bandeau « N photos à trier »).
  photos_count integer,
  -- Jeton de la dernière demande : un job dont le jeton ne correspond plus
  -- est obsolète (relance plus récente) et s'abandonne.
  job_token uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER google_photo_fetch_updated_at BEFORE UPDATE ON google_photo_fetch
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE google_photo_fetch ENABLE ROW LEVEL SECURITY;

CREATE POLICY "google_photo_fetch_select" ON google_photo_fetch FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
CREATE POLICY "google_photo_fetch_write" ON google_photo_fetch FOR ALL
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

-- Realtime : toasts sur les transitions de statut (pattern menu_import).
ALTER PUBLICATION supabase_realtime ADD TABLE google_photo_fetch;
ALTER TABLE google_photo_fetch REPLICA IDENTITY FULL;

-- Les photos récupérées, en attente de tri. URLs googleusercontent (pleine
-- taille + vignette) : montrées seulement au pizzaiolo pendant le tri, jamais
-- aux clients de la vitrine ; le réhébergement n'a lieu qu'à l'attribution.
CREATE TABLE google_photo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  position integer NOT NULL,
  image_url text NOT NULL,
  thumbnail_url text,
  -- Suggestion IA (confiance certain/probable) — pré-sélectionnée dans le tri.
  suggested_item_id uuid REFERENCES menu_item(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'assigned', 'skipped')),
  assigned_item_id uuid REFERENCES menu_item(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX google_photo_triage_idx ON google_photo (pizzeria_id, status, position);

ALTER TABLE google_photo ENABLE ROW LEVEL SECURITY;

CREATE POLICY "google_photo_select" ON google_photo FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
CREATE POLICY "google_photo_write" ON google_photo FOR ALL
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

-- L'ancien suivi de la phase photos sur menu_import est remplacé.
ALTER TABLE menu_import
  DROP COLUMN photos_status,
  DROP COLUMN photos_error,
  DROP COLUMN photos_matched,
  DROP COLUMN photos_token;
