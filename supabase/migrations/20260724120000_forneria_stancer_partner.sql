-- ============================================================================
-- FORNERIA — Onboarding Stancer via l'API Partenaire (compte créé PAR Forneria)
-- La pizzeria clique « Activer le paiement en ligne » : Forneria crée son
-- compte marchand Stancer (POST /company, partenaire non-IOBSP), lui transmet
-- le lien de complétion (signature du contrat + pièces KYC), suit le dossier,
-- puis récupère ses clés API au statut « available » → pizzeria_secrets.
-- Le modèle reste inchangé : un compte Stancer par pizzeria, Forneria
-- n'encaisse jamais. Le collage manuel de clés reste possible en repli.
-- ============================================================================

CREATE TABLE IF NOT EXISTS stancer_onboarding (
  pizzeria_id uuid PRIMARY KEY REFERENCES pizzeria(id) ON DELETE CASCADE,
  -- Identifiants Stancer du dossier (comp_… / acct_…).
  company_id text NOT NULL,
  account_id text,
  -- Statuts Stancer du dossier + 'failed' (erreur irrécupérable côté Forneria).
  status text NOT NULL DEFAULT 'notComplete'
    CHECK (status IN ('notComplete', 'pendingActivation', 'validated', 'available', 'pendingDeactivation', 'deactivate', 'failed')),
  -- Lien de complétion Stancer (signature + upload des pièces) donné au gérant.
  subscription_link text,
  -- Dernier polling de la progression (cron + affichage réglages).
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE stancer_onboarding ENABLE ROW LEVEL SECURITY;

-- Seul le propriétaire voit son dossier ; le cron y accède via service_role.
CREATE POLICY "stancer_onboarding_owner_all" ON stancer_onboarding FOR ALL
  USING (owns_pizzeria(pizzeria_id))
  WITH CHECK (owns_pizzeria(pizzeria_id));

CREATE TRIGGER stancer_onboarding_updated_at BEFORE UPDATE ON stancer_onboarding
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Le cron balaie les dossiers non terminaux : index partiel dédié.
CREATE INDEX IF NOT EXISTS stancer_onboarding_active_idx
  ON stancer_onboarding (last_checked_at)
  WHERE status NOT IN ('available', 'deactivate', 'failed');
