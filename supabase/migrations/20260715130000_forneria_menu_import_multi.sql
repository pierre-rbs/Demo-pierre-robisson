-- Forneria — import de carte multi-fichiers + mode remplacement (dashboard).
-- La carte peut être fournie en plusieurs photos/pages : `source_files` liste
-- tous les fichiers du bucket privé ([{path, mime, filename}]). `replace_menu`
-- indique au job de supprimer toute la carte existante (articles + images)
-- avant d'insérer les articles extraits (import relancé depuis le dashboard).

ALTER TABLE menu_import ADD COLUMN source_files jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE menu_import ADD COLUMN replace_menu boolean NOT NULL DEFAULT false;

-- Backfill des lignes mono-fichier existantes.
UPDATE menu_import SET source_files = jsonb_build_array(
  jsonb_build_object('path', source_path, 'mime', source_mime, 'filename', source_filename)
);

-- Les colonnes mono-fichier restent écrites (premier fichier) pour la
-- rétrocompat, mais ne sont plus obligatoires.
ALTER TABLE menu_import ALTER COLUMN source_path DROP NOT NULL;
ALTER TABLE menu_import ALTER COLUMN source_mime DROP NOT NULL;
