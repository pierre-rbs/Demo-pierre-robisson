-- Migration pour ajouter le système de vérification d'email personnalisé

-- ============================================================================
-- 0. Activer l'extension pgcrypto si pas déjà activée
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Fonction pour générer un token de vérification d'email
-- ============================================================================

CREATE OR REPLACE FUNCTION generate_email_verification_token(user_id UUID)
RETURNS TEXT AS $$
DECLARE
    token TEXT;
BEGIN
    -- Générer un token aléatoire sécurisé avec encodage hexadécimal
    token := encode(gen_random_bytes(32), 'hex');
    
    -- Mettre à jour le profil avec le nouveau token et sa date d'expiration (24h)
    UPDATE profiles 
    SET 
        email_verification_token = token,
        email_verification_token_expires_at = NOW() + INTERVAL '24 hours',
        custom_email_verified = FALSE,
        updated_at = NOW()
    WHERE id = user_id;
    
    RETURN token;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION generate_email_verification_token(UUID) TO authenticated;

-- ============================================================================
-- 2. Fonction pour vérifier un token d'email
-- ============================================================================

CREATE OR REPLACE FUNCTION verify_email_token(token TEXT)
RETURNS TABLE(success BOOLEAN, message TEXT, user_id UUID) AS $$
DECLARE
    profile_record RECORD;
BEGIN
    -- Chercher le profil avec ce token
    SELECT * INTO profile_record
    FROM profiles
    WHERE email_verification_token = token
    AND email_verification_token_expires_at > NOW();
    
    -- Si aucun profil trouvé ou token expiré
    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, 'Token invalide ou expiré'::TEXT, NULL::UUID;
        RETURN;
    END IF;
    
    -- Marquer l'email comme vérifié
    UPDATE profiles
    SET 
        custom_email_verified = TRUE,
        email_verification_token = NULL,
        email_verification_token_expires_at = NULL,
        updated_at = NOW()
    WHERE id = profile_record.id;
    
    -- Retourner le succès
    RETURN QUERY SELECT TRUE, 'Email vérifié avec succès'::TEXT, profile_record.id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION verify_email_token(TEXT) TO authenticated;

-- ============================================================================
-- 3. Commentaires pour la documentation
-- ============================================================================

COMMENT ON FUNCTION generate_email_verification_token(uuid) IS 'Génère un token de vérification d''email et le stocke dans le profil utilisateur';
COMMENT ON FUNCTION verify_email_token(text) IS 'Vérifie un token d''email et marque l''email comme vérifié si le token est valide';
