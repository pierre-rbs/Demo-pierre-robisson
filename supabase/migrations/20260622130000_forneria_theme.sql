-- ----------------------------------------------------------------------------
-- Forneria — personnalisation étendue du thème vitrine
--
-- Nouveaux axes pilotables par le pizzaiolo (toujours via presets) :
--   - font      : preset de typographie (paire de polices titres + texte)
--   - roundness : preset de style des coins (rayon des cartes/boutons)
--   - ambiance  : élargi avec de nouveaux presets (marine, vigne, agrumes)
-- La couleur d'accent (brand_color) reste inchangée — les nouvelles couleurs
-- ne sont que des presets côté UI.
-- ----------------------------------------------------------------------------

ALTER TABLE pizzeria ADD COLUMN font text;       -- null = typographie par défaut
ALTER TABLE pizzeria ADD COLUMN roundness text;  -- null = coins par défaut

-- Élargit la liste d'ambiances autorisées.
ALTER TABLE pizzeria DROP CONSTRAINT IF EXISTS pizzeria_ambiance_check;
ALTER TABLE pizzeria ADD CONSTRAINT pizzeria_ambiance_check
  CHECK (ambiance IN ('trattoria', 'ardoise', 'basilico', 'marine', 'vigne', 'agrumes'));
