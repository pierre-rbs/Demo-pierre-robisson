-- ----------------------------------------------------------------------------
-- Restaure les privilèges DML de service_role sur les tables de public.
--
-- Constat prod (2026-07-05) : service_role ne détenait plus que
-- REFERENCES/TRIGGER/TRUNCATE/MAINTAIN sur TOUTES les tables — soit ALL moins
-- SELECT/INSERT/UPDATE/DELETE, signature d'un REVOKE global postérieur à la
-- migration 20260627170000_forneria_grants. Conséquence : « permission denied
-- for table ... » (42501) pour tous les workers service (queue image IA,
-- crons sumup-retry et verify-domains).
--
-- service_role bypass RLS mais a quand même besoin des privilèges table.
-- ----------------------------------------------------------------------------

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
