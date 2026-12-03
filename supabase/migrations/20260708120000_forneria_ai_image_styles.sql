-- Forneria — images IA par style : une variante générée par (article × style).
-- Remplace le suivi mono-génération porté par menu_item (ai_image_url,
-- ai_image_status, ai_image_error), désormais déprécié (drop ultérieur).

CREATE TABLE menu_item_ai_image (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id uuid NOT NULL REFERENCES menu_item(id) ON DELETE CASCADE,
  -- Dénormalisé : requis pour la RLS (owns_pizzeria) et le filtre Realtime
  -- côté client (postgres_changes ne filtre que sur les colonnes de la table).
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  -- Id du registre applicatif de styles ('top-down', 'side-bokeh', …).
  style text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  -- Image générée (bucket public) ; conservée si une régénération échoue.
  url text,
  error text,
  -- Photo source (bucket privé) utilisée pour CETTE génération.
  source_image_path text,
  -- Jeton de la dernière demande : un job dont le jeton ne correspond plus
  -- est obsolète (relance plus récente, changement de photo) et s'abandonne.
  job_token uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (menu_item_id, style)
);

CREATE INDEX idx_menu_item_ai_image_pizzeria ON menu_item_ai_image(pizzeria_id);

CREATE TRIGGER menu_item_ai_image_updated_at BEFORE UPDATE ON menu_item_ai_image
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE menu_item_ai_image ENABLE ROW LEVEL SECURITY;

-- Propriétaire uniquement : la vitrine publique ne lit jamais cette table
-- (elle affiche menu_item.image_url).
CREATE POLICY "menu_item_ai_image_select" ON menu_item_ai_image FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
CREATE POLICY "menu_item_ai_image_write" ON menu_item_ai_image FOR ALL
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

-- Realtime : le dashboard s'abonne aux variantes (bandeau de suivi + toasts).
ALTER PUBLICATION supabase_realtime ADD TABLE menu_item_ai_image;
-- Expose l'ancienne ligne dans les payloads UPDATE pour ne notifier que sur
-- les transitions de statut.
ALTER TABLE menu_item_ai_image REPLICA IDENTITY FULL;

-- Reprise de l'existant : la génération unique devient le style 'top-down'.
-- Les jobs en vol au moment du déploiement sont marqués 'failed' (le nouveau
-- consumer ne saura pas les terminer) — relance en un clic côté dashboard.
INSERT INTO menu_item_ai_image (menu_item_id, pizzeria_id, style, status, url, error, source_image_path)
SELECT
  id,
  pizzeria_id,
  'top-down',
  CASE WHEN ai_image_status IN ('pending', 'processing') THEN 'failed' ELSE ai_image_status END,
  ai_image_url,
  CASE WHEN ai_image_status IN ('pending', 'processing')
       THEN 'Génération interrompue par une mise à jour de Forneria — relance-la.'
       ELSE ai_image_error END,
  source_image_path
FROM menu_item
WHERE ai_image_status IS NOT NULL;
