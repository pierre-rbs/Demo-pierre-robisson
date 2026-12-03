-- ----------------------------------------------------------------------------
-- Privilèges table pour les rôles de l'API (anon / authenticated / service_role).
--
-- RLS est activé sur toutes les tables de public : ce sont les policies qui
-- filtrent les lignes. Sans GRANT, PostgREST échoue en amont des policies avec
-- « 42501 permission denied for table ... » : 401 pour anon (storefront),
-- 403 pour service_role (workers de queue / cron). Ces grants manquaient sur le
-- projet distant (en local ils sont posés par les default privileges Supabase).
--
-- service_role bypass RLS mais a quand même besoin des privilèges table.
-- ----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Tables/séquences créées ensuite héritent automatiquement de ces privilèges.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO service_role;
