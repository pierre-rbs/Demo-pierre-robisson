-- Forneria — photos Google Maps après import de carte : la fiche Maps de la
-- pizzeria est mémorisée (google_maps_url) et son data_id SerpAPI mis en cache
-- (google_data_id, invalidé quand l'URL change). La phase photos est suivie
-- sur menu_import (colonnes photos_*) pour réutiliser Realtime/RLS/bandeau ;
-- photos_status NULL = pas de phase photos (aucun lien Google fourni).

ALTER TABLE pizzeria
  ADD COLUMN google_maps_url text,
  ADD COLUMN google_data_id text;

ALTER TABLE menu_import
  ADD COLUMN photos_status text CHECK (photos_status IN ('pending', 'processing', 'done', 'failed')),
  ADD COLUMN photos_error text,
  ADD COLUMN photos_matched integer,
  ADD COLUMN photos_token uuid;
