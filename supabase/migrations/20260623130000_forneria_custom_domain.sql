-- ============================================================================
-- FORNERIA — Domaine personnalisé
-- Permet à chaque pizzaiolo de relier son propre nom de domaine à sa vitrine.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colonnes
--    custom_domain  : le domaine saisi (normalisé en minuscules, sans www forcé)
--    domain_status  : none | pending | active | error
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria
  ADD COLUMN IF NOT EXISTS custom_domain text,
  ADD COLUMN IF NOT EXISTS domain_status text NOT NULL DEFAULT 'none'
    CHECK (domain_status IN ('none', 'pending', 'active', 'error'));

-- Un même domaine ne peut être relié qu'à une seule pizzeria.
CREATE UNIQUE INDEX IF NOT EXISTS idx_pizzeria_custom_domain
  ON pizzeria (custom_domain)
  WHERE custom_domain IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Résolution publique domaine → slug (utilisée par le middleware)
--    SECURITY DEFINER : contourne la RLS pour un simple lookup, ne renvoie le
--    slug que pour une pizzeria publiée dont le domaine est vérifié (active).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pizzeria_slug_for_domain(d text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT slug
  FROM pizzeria
  WHERE custom_domain = lower(d)
    AND domain_status = 'active'
    AND published
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.pizzeria_slug_for_domain(text) TO anon, authenticated;
