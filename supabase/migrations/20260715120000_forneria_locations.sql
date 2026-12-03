-- ----------------------------------------------------------------------------
-- Food trucks : annonce de localisation ponctuelle, une seule à la fois.
-- { date: "YYYY-MM-DD", address: text, note: text } ; null = aucune.
-- L'expiration est calculée à la lecture (fin de la date, fuseau pizzeria) —
-- pas de purge : le rendu vitrine est dynamique par requête.
-- L'adresse par jour vit, elle, dans pizzeria.schedule (clé "address"
-- optionnelle par jour) : aucune colonne nécessaire.
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria
  ADD COLUMN IF NOT EXISTS location_override jsonb;
