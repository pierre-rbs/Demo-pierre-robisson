-- ----------------------------------------------------------------------------
-- Forneria — couleurs de marque individuelles + dégradé du hero éditable
--
-- Remplace la notion d'« ambiance » (preset figé) par des couleurs pilotables
-- séparément, qui alimentent chacune une palette CSS :
--   - brand_color     : couleur principale  → --tomato-* (déjà existante)
--   - secondary_color : couleur secondaire  → --amber-*  (doré : eyebrows, footer…)
--   - accent_color    : couleur d'appoint   → --basil-*  (vert : états « ouvert »…)
--   - hero_from/mid/to : 3 arrêts du dégradé radial de la bannière haut de page
-- Toutes nullables : null = valeur par défaut côté thème.
-- La colonne `ambiance` est conservée (non destructif) mais n'est plus lue ;
-- on retire sa contrainte CHECK pour ne plus la maintenir.
-- ----------------------------------------------------------------------------

ALTER TABLE pizzeria ADD COLUMN secondary_color text; -- null = doré par défaut (--amber-*)
ALTER TABLE pizzeria ADD COLUMN accent_color text;    -- null = vert par défaut (--basil-*)
ALTER TABLE pizzeria ADD COLUMN hero_from text;       -- null = dégradé hero par défaut
ALTER TABLE pizzeria ADD COLUMN hero_mid text;
ALTER TABLE pizzeria ADD COLUMN hero_to text;

-- L'ambiance n'est plus utilisée : on lève la contrainte pour éviter toute friction.
ALTER TABLE pizzeria DROP CONSTRAINT IF EXISTS pizzeria_ambiance_check;
ALTER TABLE pizzeria ALTER COLUMN ambiance DROP NOT NULL;
