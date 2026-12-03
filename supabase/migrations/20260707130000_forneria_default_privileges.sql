-- ----------------------------------------------------------------------------
-- Restaure (durablement) les privilèges service_role — suite de l'incident
-- REVOKE du 2026-07-05.
--
-- Constat prod (2026-07-07) : plus aucun email ne part — email_outbox vide,
-- aucune requête vers Resend. Cause : le REVOKE global avait AUSSI altéré les
-- privilèges PAR DÉFAUT du rôle postgres (pg_default_acl). La migration
-- 20260705160000_forneria_service_role_regrant a rattrapé les tables
-- existantes, mais tout objet créé ENSUITE par une migration naît sans
-- SELECT/INSERT/UPDATE/DELETE (tables) ni EXECUTE (fonctions) pour
-- service_role. Touchés : review, review_item, email_outbox, email_send_slot,
-- claim_email_outbox(), next_email_slot().
--
-- 1) Rattrapage des objets existants ; 2) restauration des défauts pour que
-- les prochaines migrations ne recréent plus le problème.
-- ----------------------------------------------------------------------------

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;
