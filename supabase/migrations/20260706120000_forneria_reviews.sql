-- ============================================================================
-- FORNERIA — Avis clients (commandes + réservations) & emails de réservation
--
-- Un avis est sollicité par email 2h après le créneau d'une commande ou 6h
-- après une réservation : note globale 1-5 sur la pizzeria + note sur les 2
-- produits commandés ayant le moins d'avis. Le commentaire n'est publié
-- qu'après modération par le pizzaiolo. Les agrégats (menu_item.rating,
-- pizzeria.rating) sont recalculés par triggers et remplacent les valeurs
-- seedées jusqu'ici fictives.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Réservation : email (désormais exigé côté vitrine) + traçage des envois
-- ----------------------------------------------------------------------------
ALTER TABLE reservation
  ADD COLUMN email text,
  ADD COLUMN confirmation_sent_at timestamptz,
  ADD COLUMN reminder_sent_at timestamptz;

-- ----------------------------------------------------------------------------
-- 2. Pizzeria : agrégat d'avis + fuseau horaire
--    (slot_date/slot_mins et date/mins sont en heure locale de la pizzeria ;
--    le fuseau permet au cron de les convertir en instants UTC)
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria
  ADD COLUMN rating numeric(2,1),
  ADD COLUMN rating_count integer NOT NULL DEFAULT 0,
  ADD COLUMN timezone text NOT NULL DEFAULT 'Europe/Paris';

-- ----------------------------------------------------------------------------
-- 3. Table review — un avis max par commande OU par réservation, ancré par
--    un token secret envoyé dans l'email (les clients sont des invités)
-- ----------------------------------------------------------------------------
CREATE TABLE review (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  order_id uuid UNIQUE REFERENCES pizza_order(id) ON DELETE CASCADE,
  reservation_id uuid UNIQUE REFERENCES reservation(id) ON DELETE CASCADE,
  email text NOT NULL,
  token text UNIQUE NOT NULL,
  sent_at timestamptz,
  submitted_at timestamptz,
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  comment text,
  comment_status text NOT NULL DEFAULT 'pending'
    CHECK (comment_status IN ('pending', 'approved', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((order_id IS NOT NULL) <> (reservation_id IS NOT NULL))
);
CREATE INDEX idx_review_pizzeria ON review(pizzeria_id);
CREATE INDEX idx_review_pending_send ON review(created_at) WHERE sent_at IS NULL;

-- ----------------------------------------------------------------------------
-- 4. Table review_item — les 2 produits épinglés à l'envoi de l'email ;
--    rating rempli à la soumission du formulaire
-- ----------------------------------------------------------------------------
CREATE TABLE review_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES review(id) ON DELETE CASCADE,
  menu_item_id uuid NOT NULL REFERENCES menu_item(id) ON DELETE CASCADE,
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  UNIQUE (review_id, menu_item_id)
);
CREATE INDEX idx_review_item_menu ON review_item(menu_item_id);

-- ----------------------------------------------------------------------------
-- 5. RLS
--    Pas de policy SELECT publique : email + token seraient exposés (RLS
--    filtre des lignes, pas des colonnes). Les lectures publiques
--    (commentaires approuvés, formulaire par token) passent par le service
--    client côté serveur avec une projection de colonnes sûres.
--    L'insert/soumission passe aussi par service_role (cron + server action).
-- ----------------------------------------------------------------------------
ALTER TABLE review ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_item ENABLE ROW LEVEL SECURITY;

CREATE POLICY "review_select_owner" ON review FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
CREATE POLICY "review_update_owner" ON review FOR UPDATE
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

CREATE POLICY "review_item_select_owner" ON review_item FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM review r WHERE r.id = review_id AND owns_pizzeria(r.pizzeria_id)
  ));

-- ----------------------------------------------------------------------------
-- 6. Agrégats par triggers — recalcul complet (AVG), idempotent, insensible
--    aux DELETE en cascade. Seuls les avis soumis (submitted_at non null)
--    comptent.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refresh_menu_item_rating(mid uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE menu_item m
  SET rating = sub.avg_r, rating_count = sub.cnt
  FROM (
    SELECT round(avg(ri.rating)::numeric, 1) AS avg_r, count(ri.rating)::integer AS cnt
    FROM review_item ri
    JOIN review r ON r.id = ri.review_id AND r.submitted_at IS NOT NULL
    WHERE ri.menu_item_id = mid AND ri.rating IS NOT NULL
  ) sub
  WHERE m.id = mid;
$$;

CREATE OR REPLACE FUNCTION public.trg_review_item_rating()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM refresh_menu_item_rating(COALESCE(NEW.menu_item_id, OLD.menu_item_id));
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER review_item_rating
  AFTER INSERT OR UPDATE OF rating OR DELETE ON review_item
  FOR EACH ROW EXECUTE FUNCTION trg_review_item_rating();

CREATE OR REPLACE FUNCTION public.trg_review_pizzeria_rating()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := COALESCE(NEW.pizzeria_id, OLD.pizzeria_id);
BEGIN
  UPDATE pizzeria p
  SET rating = sub.avg_r, rating_count = sub.cnt
  FROM (
    SELECT round(avg(r.rating)::numeric, 1) AS avg_r, count(r.rating)::integer AS cnt
    FROM review r
    WHERE r.pizzeria_id = pid AND r.submitted_at IS NOT NULL AND r.rating IS NOT NULL
  ) sub
  WHERE p.id = pid;
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER review_pizzeria_rating
  AFTER INSERT OR UPDATE OF rating, submitted_at OR DELETE ON review
  FOR EACH ROW EXECUTE FUNCTION trg_review_pizzeria_rating();

-- La soumission d'un avis déclenche aussi la mise à jour des review_item :
-- le trigger review_item_rating ne voit pas changer review.submitted_at.
-- On re-synchronise donc les produits de l'avis quand l'avis passe soumis.
CREATE OR REPLACE FUNCTION public.trg_review_submitted_items()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mid uuid;
BEGIN
  FOR mid IN SELECT menu_item_id FROM review_item WHERE review_id = NEW.id LOOP
    PERFORM refresh_menu_item_rating(mid);
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER review_submitted_items
  AFTER UPDATE OF submitted_at ON review
  FOR EACH ROW EXECUTE FUNCTION trg_review_submitted_items();

-- ----------------------------------------------------------------------------
-- 7. Nettoyage des notes fictives (seed démo + copies onboarding) et des
--    champs texte libre du hero, remplacés par les vrais agrégats
-- ----------------------------------------------------------------------------
UPDATE menu_item SET rating = NULL, rating_count = NULL;
UPDATE pizzeria SET pages = (pages #- '{accueil,heroRating}') #- '{accueil,heroReviews}';
