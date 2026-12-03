-- Migration initiale minimale pour l'authentification
-- Contient uniquement les tables profiles et person nécessaires à l'auth

-- ============================================================================
-- 1. Types ENUM
-- ============================================================================

CREATE TYPE user_role AS ENUM ('patient', 'clinician', 'admin');

-- ============================================================================
-- 2. Table profiles (lien avec auth.users)
-- ============================================================================

CREATE TABLE profiles (
  id uuid REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  username text UNIQUE NOT NULL,
  avatar_url text,
  email text UNIQUE NOT NULL,
  role_type user_role DEFAULT 'patient' NOT NULL,
  custom_email_verified boolean DEFAULT false NOT NULL,
  email_verification_token text,
  email_verification_token_expires_at timestamptz,
  registration_step integer DEFAULT 1 NOT NULL,
  registration_complete boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- Index pour améliorer les performances
CREATE INDEX idx_profiles_email ON profiles(email);
CREATE INDEX idx_profiles_username ON profiles(username);
CREATE INDEX idx_profiles_role_type ON profiles(role_type);

-- Enable Row Level Security
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Policies pour profiles
CREATE POLICY "Users can view their own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "Users can insert their own profile"
  ON profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- ============================================================================
-- 3. Table person (entité centrale pour patients/clinicians/admins)
-- ============================================================================

CREATE TABLE person (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  role_type user_role NOT NULL,
  first_name text,
  last_name text,
  primary_email text,
  emails text[] DEFAULT '{}',
  primary_phone text,
  phones text[] DEFAULT '{}',
  -- Lien avec profile utilisateur authentifié
  profile_id uuid REFERENCES profiles(id) ON DELETE CASCADE
);

-- Index pour améliorer les performances
CREATE INDEX idx_person_role_type ON person(role_type);
CREATE INDEX idx_person_primary_email ON person(primary_email);
CREATE INDEX idx_person_primary_phone ON person(primary_phone);
CREATE INDEX idx_person_created_at ON person(created_at);
CREATE INDEX idx_person_profile_id ON person(profile_id);
CREATE INDEX idx_person_emails_gin ON person USING gin(emails);
CREATE INDEX idx_person_phones_gin ON person USING gin(phones);

-- Enable Row Level Security
ALTER TABLE person ENABLE ROW LEVEL SECURITY;

-- Policies pour person
CREATE POLICY "Users can view their own person record"
  ON person FOR SELECT
  USING (profile_id = auth.uid());

CREATE POLICY "Users can update their own person record"
  ON person FOR UPDATE
  USING (profile_id = auth.uid());

CREATE POLICY "Users can insert their own person record"
  ON person FOR INSERT
  WITH CHECK (profile_id = auth.uid());

-- Admins peuvent tout voir et modifier
CREATE POLICY "Admins can view all person records"
  ON person FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid() AND profiles.role_type = 'admin'
    )
  );

CREATE POLICY "Admins can update all person records"
  ON person FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid() AND profiles.role_type = 'admin'
    )
  );

CREATE POLICY "Admins can insert person records"
  ON person FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid() AND profiles.role_type = 'admin'
    )
  );

CREATE POLICY "Admins can delete person records"
  ON person FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid() AND profiles.role_type = 'admin'
    )
  );

-- ============================================================================
-- 4. Fonctions et Triggers
-- ============================================================================

-- Fonction pour créer automatiquement un profile lors de l'inscription
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, email, role_type)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE((NEW.raw_user_meta_data->>'role_type')::user_role, 'patient')
  );
  RETURN NEW;
END;
$$;

-- Trigger pour créer automatiquement le profile
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Fonction pour mettre à jour automatiquement updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger pour profiles.updated_at
CREATE TRIGGER profiles_updated_at_trigger
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Trigger pour person.updated_at
CREATE TRIGGER person_updated_at_trigger
  BEFORE UPDATE ON person
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- 5. Fonction helper pour vérifier si un utilisateur est admin
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role_type = 'admin'
  );
$$;

-- ============================================================================
-- 6. Commentaires pour la documentation
-- ============================================================================

COMMENT ON TABLE profiles IS 'Table des profils utilisateurs liée à auth.users';
COMMENT ON TABLE person IS 'Table centralisant les informations des patients et clinicians';
COMMENT ON COLUMN person.profile_id IS 'Référence au profil utilisateur authentifié';
COMMENT ON FUNCTION handle_new_user() IS 'Crée automatiquement un profil lors de l''inscription d''un nouvel utilisateur';
COMMENT ON FUNCTION is_admin() IS 'Fonction helper pour vérifier si l''utilisateur connecté est admin';
