-- ============================================================================
-- FORNERIA — Schéma métier (multi-pizzeria)
-- Retire le métier hérité (recrutement) et crée les tables pizzeria + RLS.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Nettoyage du métier hérité (Qworo)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS person CASCADE;

-- ----------------------------------------------------------------------------
-- 1. Trigger d'inscription : tout nouvel utilisateur = pizzaiolo
--    (username garanti unique via l'email, lui-même unique)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, email, role_type)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', NEW.email),
    NEW.email,
    'clinician'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Table pizzeria (tenant)
-- ----------------------------------------------------------------------------
CREATE TABLE pizzeria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  slug text UNIQUE NOT NULL,
  name text NOT NULL DEFAULT 'Ma pizzeria',
  tagline text NOT NULL DEFAULT '',
  intro text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  ambiance text NOT NULL DEFAULT 'trattoria' CHECK (ambiance IN ('trattoria', 'ardoise', 'basilico')),
  brand_color text,
  logo_url text,
  photos jsonb NOT NULL DEFAULT '{}'::jsonb,
  schedule jsonb,
  force_closed boolean NOT NULL DEFAULT false,
  modes jsonb NOT NULL DEFAULT '{"emporter":true,"place":true,"livraison":true}'::jsonb,
  delivery_fee numeric(6,2) NOT NULL DEFAULT 2.5,
  min_order numeric(6,2) NOT NULL DEFAULT 15,
  delivery_radius numeric(5,1) NOT NULL DEFAULT 3,
  delivery_zones text NOT NULL DEFAULT '',
  payments jsonb NOT NULL DEFAULT '{"cb":true,"applepay":true,"especes":true,"tickets":false}'::jsonb,
  slots jsonb NOT NULL DEFAULT '{"interval":15,"capacity":8,"lead":20}'::jsonb,
  reservation jsonb NOT NULL DEFAULT '{"enabled":true,"seats":30,"duration":90,"maxParty":8,"lead":60,"interval":30,"services":[{"name":"Midi","start":"12:00","end":"14:00"},{"name":"Soir","start":"19:00","end":"22:30"}]}'::jsonb,
  pages jsonb NOT NULL DEFAULT '{}'::jsonb,
  plan text NOT NULL DEFAULT 'pro',
  published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pizzeria_owner ON pizzeria(owner_id);
CREATE INDEX idx_pizzeria_slug ON pizzeria(slug);

-- ----------------------------------------------------------------------------
-- 3. Table menu_item
-- ----------------------------------------------------------------------------
CREATE TABLE menu_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'pizza' CHECK (type IN ('pizza', 'entree', 'dessert', 'boisson')),
  cat text CHECK (cat IN ('classiques', 'signature', 'vege')),
  ingredients text NOT NULL DEFAULT '',
  price numeric(7,2) NOT NULL DEFAULT 0,
  was numeric(7,2),
  rating numeric(2,1),
  rating_count integer,
  badges jsonb NOT NULL DEFAULT '[]'::jsonb,
  image_url text,
  dispo boolean NOT NULL DEFAULT true,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_menu_item_pizzeria ON menu_item(pizzeria_id);

-- ----------------------------------------------------------------------------
-- 4. Table team_member
-- ----------------------------------------------------------------------------
CREATE TABLE team_member (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  photo_url text,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_team_member_pizzeria ON team_member(pizzeria_id);

-- ----------------------------------------------------------------------------
-- 5. Table pizza_order
-- ----------------------------------------------------------------------------
CREATE TABLE pizza_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  public_ref text NOT NULL,
  source text NOT NULL DEFAULT 'ligne' CHECK (source IN ('ligne', 'tel', 'salle', 'comptoir')),
  client_name text NOT NULL DEFAULT 'Client',
  phone text,
  email text,
  address text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  pizza_count integer NOT NULL DEFAULT 0,
  total numeric(8,2) NOT NULL DEFAULT 0,
  mode text NOT NULL DEFAULT 'emporter' CHECK (mode IN ('emporter', 'livraison', 'salle')),
  slot_date text,
  slot_mins integer,
  status text NOT NULL DEFAULT 'nouvelle' CHECK (status IN ('nouvelle', 'en-cours', 'prete', 'remise', 'annulee')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pizza_order_pizzeria ON pizza_order(pizzeria_id);
CREATE INDEX idx_pizza_order_slot ON pizza_order(pizzeria_id, slot_date, slot_mins);

-- ----------------------------------------------------------------------------
-- 6. Table reservation
-- ----------------------------------------------------------------------------
CREATE TABLE reservation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pizzeria_id uuid NOT NULL REFERENCES pizzeria(id) ON DELETE CASCADE,
  public_ref text NOT NULL,
  source text NOT NULL DEFAULT 'en ligne',
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  party integer NOT NULL DEFAULT 2,
  date text NOT NULL,
  mins integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'confirmee' CHECK (status IN ('confirmee', 'annulee')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_reservation_pizzeria ON reservation(pizzeria_id);
CREATE INDEX idx_reservation_date ON reservation(pizzeria_id, date);

-- ----------------------------------------------------------------------------
-- 7. Triggers updated_at
-- ----------------------------------------------------------------------------
CREATE TRIGGER pizzeria_updated_at BEFORE UPDATE ON pizzeria
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER menu_item_updated_at BEFORE UPDATE ON menu_item
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ----------------------------------------------------------------------------
-- 8. RLS
-- ----------------------------------------------------------------------------
ALTER TABLE pizzeria ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE pizza_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservation ENABLE ROW LEVEL SECURITY;

-- pizzeria : lecture publique si publiée, sinon propriétaire ; écriture propriétaire
CREATE POLICY "pizzeria_select" ON pizzeria FOR SELECT
  USING (published OR owner_id = auth.uid());
CREATE POLICY "pizzeria_insert" ON pizzeria FOR INSERT
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY "pizzeria_update" ON pizzeria FOR UPDATE
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY "pizzeria_delete" ON pizzeria FOR DELETE
  USING (owner_id = auth.uid());

-- helper : la pizzeria est-elle visible publiquement ?
CREATE OR REPLACE FUNCTION public.pizzeria_is_published(pid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM pizzeria WHERE id = pid AND published);
$$;
-- helper : l'utilisateur courant possède-t-il la pizzeria ?
CREATE OR REPLACE FUNCTION public.owns_pizzeria(pid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM pizzeria WHERE id = pid AND owner_id = auth.uid());
$$;

-- menu_item
CREATE POLICY "menu_select" ON menu_item FOR SELECT
  USING (pizzeria_is_published(pizzeria_id) OR owns_pizzeria(pizzeria_id));
CREATE POLICY "menu_write" ON menu_item FOR ALL
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

-- team_member
CREATE POLICY "team_select" ON team_member FOR SELECT
  USING (pizzeria_is_published(pizzeria_id) OR owns_pizzeria(pizzeria_id));
CREATE POLICY "team_write" ON team_member FOR ALL
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));

-- pizza_order : création publique sur pizzeria publiée ; lecture/maj propriétaire
CREATE POLICY "order_insert_public" ON pizza_order FOR INSERT
  WITH CHECK (pizzeria_is_published(pizzeria_id) OR owns_pizzeria(pizzeria_id));
CREATE POLICY "order_select_owner" ON pizza_order FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
CREATE POLICY "order_update_owner" ON pizza_order FOR UPDATE
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));
CREATE POLICY "order_delete_owner" ON pizza_order FOR DELETE
  USING (owns_pizzeria(pizzeria_id));

-- reservation : idem
CREATE POLICY "resa_insert_public" ON reservation FOR INSERT
  WITH CHECK (pizzeria_is_published(pizzeria_id) OR owns_pizzeria(pizzeria_id));
CREATE POLICY "resa_select_owner" ON reservation FOR SELECT
  USING (owns_pizzeria(pizzeria_id));
CREATE POLICY "resa_update_owner" ON reservation FOR UPDATE
  USING (owns_pizzeria(pizzeria_id)) WITH CHECK (owns_pizzeria(pizzeria_id));
CREATE POLICY "resa_delete_owner" ON reservation FOR DELETE
  USING (owns_pizzeria(pizzeria_id));

-- ----------------------------------------------------------------------------
-- 9. Storage : bucket public pour les médias pizzeria
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('pizzeria-media', 'pizzeria-media', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "media_public_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'pizzeria-media');
CREATE POLICY "media_auth_insert" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'pizzeria-media' AND auth.role() = 'authenticated');
CREATE POLICY "media_auth_update" ON storage.objects FOR UPDATE
  USING (bucket_id = 'pizzeria-media' AND auth.role() = 'authenticated');
CREATE POLICY "media_auth_delete" ON storage.objects FOR DELETE
  USING (bucket_id = 'pizzeria-media' AND auth.role() = 'authenticated');

-- ----------------------------------------------------------------------------
-- 10. Seed — pizzeria démo « Bella Napoli » (sans propriétaire, publiée)
-- ----------------------------------------------------------------------------
INSERT INTO pizzeria (id, owner_id, slug, name, tagline, intro, address, phone, email, ambiance, schedule, pages)
VALUES (
  '00000000-0000-0000-0000-0000000000aa',
  NULL,
  'bella-napoli',
  'Bella Napoli',
  'Vraie napolitaine · feu de bois',
  'Pâte maturée 48h, produits du marché, cuisson minute. On t''accueille comme à la maison — viens la chercher quand elle sort du four.',
  '14 rue du Marché, Aix-en-Provence',
  '04 42 00 00 00',
  'ciao@bellanapoli.fr',
  'trattoria',
  '{"lun":{"closed":true,"slots":[]},"mar":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"mer":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"jeu":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"ven":{"closed":false,"slots":[["11:30","14:00"],["18:30","23:00"]]},"sam":{"closed":false,"slots":[["18:30","23:00"]]},"dim":{"closed":false,"slots":[["18:30","22:30"]]}}'::jsonb,
  '{}'::jsonb
);

INSERT INTO menu_item (pizzeria_id, name, type, cat, ingredients, price, was, rating, rating_count, badges, position) VALUES
('00000000-0000-0000-0000-0000000000aa','Margherita','pizza','classiques','Tomate San Marzano, fior di latte, basilic frais, huile d''olive',11.5,NULL,4.8,212,'[{"label":"Best-seller","tone":"amber"}]',1),
('00000000-0000-0000-0000-0000000000aa','Reine','pizza','classiques','Tomate, mozzarella, jambon blanc, champignons de Paris',13,NULL,4.6,98,'[]',2),
('00000000-0000-0000-0000-0000000000aa','Diavola','pizza','classiques','Tomate, mozzarella, ventricina piquante, un filet de miel',13.5,NULL,4.7,156,'[{"label":"Piquant","tone":"tomato"}]',3),
('00000000-0000-0000-0000-0000000000aa','Ortolana','pizza','vege','Courgettes, aubergines, poivrons grillés, mozzarella, pesto',13,NULL,4.5,64,'[{"label":"Végé","tone":"basil"}]',4),
('00000000-0000-0000-0000-0000000000aa','Tartufo','pizza','signature','Crème de truffe, mozzarella, champignons, roquette, parmesan',16.5,18.5,4.9,187,'[{"label":"Signature","tone":"amber"}]',5),
('00000000-0000-0000-0000-0000000000aa','Calzone','pizza','signature','Jambon de Parme, ricotta, champignons, mozzarella',14,NULL,4.6,73,'[{"label":"Nouveau","tone":"tomato"}]',6),
('00000000-0000-0000-0000-0000000000aa','Quattro Formaggi','pizza','classiques','Mozzarella, gorgonzola, parmesan, taleggio',14.5,NULL,4.7,121,'[{"label":"Végé","tone":"basil"}]',7),
('00000000-0000-0000-0000-0000000000aa','Napoletana','pizza','vege','Tomate, mozzarella, anchois, câpres, origan',12.5,NULL,4.4,51,'[]',8),
('00000000-0000-0000-0000-0000000000aa','Bruschetta','entree',NULL,'Pain grillé au feu de bois, tomates, ail, basilic, huile d''olive',7.5,NULL,NULL,NULL,'[]',9),
('00000000-0000-0000-0000-0000000000aa','Antipasti della casa','entree',NULL,'Charcuterie italienne, mozzarella, légumes grillés, olives',10.5,NULL,NULL,NULL,'[{"label":"À partager","tone":"amber"}]',10),
('00000000-0000-0000-0000-0000000000aa','Arancini','entree',NULL,'Boulettes de riz panées, cœur mozzarella & ragù',7,NULL,NULL,NULL,'[]',11),
('00000000-0000-0000-0000-0000000000aa','Tiramisu','dessert',NULL,'Mascarpone, café, cacao, biscuit imbibé',6.5,NULL,NULL,NULL,'[{"label":"Maison","tone":"amber"}]',12),
('00000000-0000-0000-0000-0000000000aa','Panna cotta','dessert',NULL,'Crème vanillée, coulis de fruits rouges',6,NULL,NULL,NULL,'[]',13),
('00000000-0000-0000-0000-0000000000aa','Cannoli siciliani','dessert',NULL,'Ricotta sucrée, pistache, écorces d''orange confite',6.5,NULL,NULL,NULL,'[]',14),
('00000000-0000-0000-0000-0000000000aa','Limonata','boisson',NULL,'Citron de Sicile, pétillant · 33cl',4,NULL,NULL,NULL,'[]',15),
('00000000-0000-0000-0000-0000000000aa','Chinotto','boisson',NULL,'Soda amer italien · 33cl',4,NULL,NULL,NULL,'[]',16),
('00000000-0000-0000-0000-0000000000aa','Eau pétillante','boisson',NULL,'San Pellegrino · 50cl',3.5,NULL,NULL,NULL,'[]',17),
('00000000-0000-0000-0000-0000000000aa','Vin rouge','boisson',NULL,'Côtes-du-Rhône · le verre 12cl',5,NULL,NULL,NULL,'[]',18);

INSERT INTO team_member (pizzeria_id, name, role, bio, position) VALUES
('00000000-0000-0000-0000-0000000000aa','Giulia Rossi','Cheffe pizzaiola','Formée à Naples, Giulia mène la pâte et le four depuis dix ans. Sa Margherita fait l''unanimité.',1),
('00000000-0000-0000-0000-0000000000aa','Marco Bianchi','Au four','L''œil sur la flamme, Marco connaît la seconde exacte où la pizza est prête. Jamais une de trop.',2),
('00000000-0000-0000-0000-0000000000aa','Sofia Conti','En salle','C''est elle qui t''accueille, te conseille, et se souvient de ta commande de la semaine dernière.',3),
('00000000-0000-0000-0000-0000000000aa','Luca Moretti','À la pâte','Chaque matin, Luca pétrit et veille la maturation. La légèreté du cornicione, c''est lui.',4);
