-- ============================================================================
-- FORNERIA — Connecteur direct caisse SumUp POS Pro (ex-Tiller)
-- Couche 3 : on POUSSE les commandes en ligne dans la caisse du resto via
-- l'endpoint « Create a Purchase Request » de l'API SumUp POS Pro V3.
-- Auth : OAuth 2.0 (authorization code) par marchand — chaque pizzeria autorise
-- l'app Forneria et on stocke ses tokens (chiffrés) pour agir en son nom.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. État de connexion (non sensible) sur pizzeria + cible d'injection.
--    sumup_store_id / sumup_location_id : où déposer la commande dans la caisse.
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria
  ADD COLUMN IF NOT EXISTS sumup_connected boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sumup_store_id text,
  ADD COLUMN IF NOT EXISTS sumup_location_id text;

-- ----------------------------------------------------------------------------
-- 2. Tokens OAuth SumUp, chiffrés applicativement (AES-256-GCM via crypto.ts),
--    dans la table secrets (RLS owner-only). Le serveur y accède en service_role.
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria_secrets
  ADD COLUMN IF NOT EXISTS sumup_access_token_enc text,
  ADD COLUMN IF NOT EXISTS sumup_refresh_token_enc text,
  ADD COLUMN IF NOT EXISTS sumup_token_expires_at timestamptz;

-- ----------------------------------------------------------------------------
-- 3. Suivi de la diffusion vers SumUp, indépendant du canal impression.
--    pending = à pousser · sent = injectée dans la caisse · failed = échec ·
--    skipped = SumUp non connecté au moment de la commande
-- ----------------------------------------------------------------------------
ALTER TABLE order_event
  ADD COLUMN IF NOT EXISTS sumup_status text NOT NULL DEFAULT 'skipped'
    CHECK (sumup_status IN ('pending', 'sent', 'failed', 'skipped'));

-- File de diffusion SumUp : prochains jobs = plus anciens pending.
CREATE INDEX IF NOT EXISTS idx_order_event_sumup
  ON order_event(pizzeria_id, sumup_status, created_at);
