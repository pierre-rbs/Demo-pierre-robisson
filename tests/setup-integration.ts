import { beforeAll, afterAll } from 'vitest';
import { createClient } from '@/lib/supabase/server';

// Variables globales pour les tests
declare global {
  var __INTEGRATION_TEST_SUPABASE__: Awaited<ReturnType<typeof createClient>>;
}

beforeAll(async () => {
  // Vérifier la connexion à la base de test
  const supabase = await createClient();
  
  try {
    // Vérifier avec une table qui existe toujours (profiles)
    const { error } = await supabase.from('profiles').select('id').limit(1);
    if (error && error.code !== 'PGRST116') { // PGRST116 = table vide, c'est OK
      throw error;
    }
    
    console.log('✅ Connexion à la base de données de test réussie');
    global.__INTEGRATION_TEST_SUPABASE__ = supabase;
  } catch (error) {
    console.error('❌ Erreur de connexion à la base de test:', error);
    throw new Error('Impossible de se connecter à la base de données de test. Vérifiez votre configuration.');
  }
});

afterAll(async () => {
  // Nettoyage global si nécessaire
  console.log('🧹 Nettoyage des tests d\'intégration terminé');
});