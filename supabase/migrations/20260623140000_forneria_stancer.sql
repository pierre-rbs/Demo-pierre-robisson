-- ============================================================================
-- FORNERIA — Paiement en ligne via Stancer (un compte Stancer par pizzeria)
-- Forneria n'encaisse jamais les fonds : chaque pizzeria connecte SES clés API
-- Stancer, et les paiements vont directement sur son compte.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colonnes non sensibles sur pizzeria (lisibles par la vitrine pour savoir
--    si le paiement en ligne est proposé). La clé secrète vit ailleurs.
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria
  ADD COLUMN IF NOT EXISTS online_payment boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stancer_connected boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stancer_mode text NOT NULL DEFAULT 'test'
    CHECK (stancer_mode IN ('test', 'live'));

-- ----------------------------------------------------------------------------
-- 2. Secrets Stancer : table dédiée, jamais exposée publiquement.
--    La policy de `pizzeria` autorise la lecture publique des vitrines publiées
--    (select *) ; on isole donc les clés ici pour qu'elles ne fuitent jamais.
--    La clé secrète est chiffrée applicativement (AES-256-GCM) avant insertion.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pizzeria_secrets (
  pizzeria_id uuid PRIMARY KEY REFERENCES pizzeria(id) ON DELETE CASCADE,
  stancer_public_key text,
  stancer_secret_key_enc text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE pizzeria_secrets ENABLE ROW LEVEL SECURITY;

-- Seul le propriétaire de la pizzeria peut lire/écrire ses secrets.
-- Le serveur (création de commande publique, page de retour) y accède via le
-- service client (service_role) qui contourne la RLS.
CREATE POLICY "secrets_owner_all" ON pizzeria_secrets FOR ALL
  USING (owns_pizzeria(pizzeria_id))
  WITH CHECK (owns_pizzeria(pizzeria_id));

CREATE TRIGGER pizzeria_secrets_updated_at BEFORE UPDATE ON pizzeria_secrets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ----------------------------------------------------------------------------
-- 3. Suivi du paiement sur les commandes.
--    unpaid  = à régler sur place (entre dans le flux cuisine)
--    pending = paiement en ligne en cours (hors flux tant que non confirmé)
--    paid    = payé en ligne (entre dans le flux cuisine)
--    failed  = paiement échoué/abandonné (hors flux)
-- ----------------------------------------------------------------------------
ALTER TABLE pizza_order
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  ADD COLUMN IF NOT EXISTS payment_provider text,
  ADD COLUMN IF NOT EXISTS payment_id text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz;
