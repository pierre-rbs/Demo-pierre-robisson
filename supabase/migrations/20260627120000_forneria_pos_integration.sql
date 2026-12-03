-- ============================================================================
-- FORNERIA — Intégration caisse / cuisine (POS)
-- Fondation commune : un journal d'événements de commande (order_event) qui sert
-- de file d'attente fiable aux canaux de sortie (impression CloudPRNT d'abord,
-- Deliverect / webhooks ensuite). Direction du flux : Forneria → caisse/cuisine.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colonne non sensible sur pizzeria : impression auto du ticket cuisine.
--    Active/désactive la diffusion des commandes vers l'imprimante CloudPRNT.
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria
  ADD COLUMN IF NOT EXISTS pos_print boolean NOT NULL DEFAULT false;

-- ----------------------------------------------------------------------------
-- 2. Clé d'accès imprimante (jeton aléatoire) : stockée dans la table secrets
--    (RLS owner-only). Le pizzaiolo la colle dans la config de son imprimante.
--    Faible enjeu (sert uniquement à tirer les tickets) : pas de chiffrement,
--    et donc aucune dépendance à STANCER_ENCRYPTION_KEY pour imprimer.
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria_secrets
  ADD COLUMN IF NOT EXISTS pos_api_key text;

-- ----------------------------------------------------------------------------
-- 3. Journal des événements de commande.
--    print_status : suivi de la diffusion vers le canal impression.
--      pending = à imprimer · sent = job remis à l'imprimante ·
--      acked = imprimé (confirmé) · failed = échec · skipped = impression off
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES pizza_order(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('order.created', 'order.status_changed')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  print_status text NOT NULL DEFAULT 'pending'
    CHECK (print_status IN ('pending', 'sent', 'acked', 'failed', 'skipped')),
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);

-- File d'attente impression : prochain job d'une pizzeria = plus ancien pending.
CREATE INDEX IF NOT EXISTS idx_order_event_print
  ON order_event(pizzeria_id, print_status, created_at);
CREATE INDEX IF NOT EXISTS idx_order_event_order ON order_event(order_id);

ALTER TABLE order_event ENABLE ROW LEVEL SECURITY;

-- Le propriétaire peut consulter le journal de sa pizzeria (debug / historique).
-- L'écriture et la consommation (endpoint imprimante, émetteur) passent par le
-- service client (service_role) qui contourne la RLS.
CREATE POLICY "order_event_select_owner" ON order_event FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
