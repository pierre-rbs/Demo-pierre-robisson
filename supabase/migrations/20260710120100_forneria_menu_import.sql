-- Forneria — import de carte par IA à l'onboarding : suivi du job de lecture
-- du menu uploadé (PDF/image) et de la création automatique des articles.

CREATE TABLE menu_import (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  -- Fichier menu uploadé (bucket privé pizzeria-private).
  source_path text NOT NULL,
  source_mime text NOT NULL,
  -- Nom du fichier d'origine (affichage dans le bandeau du dashboard).
  source_filename text,
  error text,
  -- Nombre d'articles créés (toast de fin d'import).
  items_count integer,
  -- Jeton de la dernière demande : un job dont le jeton ne correspond plus
  -- est obsolète (relance plus récente) et s'abandonne.
  job_token uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Un import par pizzeria (flux d'onboarding) : la relance réutilise la ligne.
  UNIQUE (pizzeria_id)
);

CREATE TRIGGER menu_import_updated_at BEFORE UPDATE ON menu_import
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE menu_import ENABLE ROW LEVEL SECURITY;

CREATE POLICY "menu_import_select" ON menu_import FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
CREATE POLICY "menu_import_write" ON menu_import FOR ALL
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

-- Realtime : le dashboard s'abonne au suivi (bandeau « lecture en cours » + toasts).
ALTER PUBLICATION supabase_realtime ADD TABLE menu_import;
-- Expose l'ancienne ligne dans les payloads UPDATE pour ne notifier que sur
-- les transitions de statut.
ALTER TABLE menu_import REPLICA IDENTITY FULL;
