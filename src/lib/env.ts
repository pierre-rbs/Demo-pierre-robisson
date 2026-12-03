/**
 * Utilitaire pour charger les variables d'environnement de façon adaptative
 * À utiliser dans les scripts qui peuvent être exécutés en local et en production
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

/**
 * Configure les variables d'environnement selon le contexte
 */
export function configureEnvironment() {
  if (process.env.NODE_ENV !== 'production') {
    // En développement, charger .env.local s'il existe
    const envLocalPath = path.join(process.cwd(), '.env.local');
    if (fs.existsSync(envLocalPath)) {
      dotenv.config({ path: envLocalPath });
    } else {
      // Fallback vers .env
      dotenv.config();
    }
  }
  // En production, les variables sont déjà injectées par la plateforme
}

/**
 * Vérifie que toutes les variables d'environnement requises sont présentes
 */
export function validateEnvironment(requiredVars: string[]): void {
  const missingVars = requiredVars.filter(varName => !process.env[varName]);
  
  if (missingVars.length > 0) {
    throw new Error(`Variables d'environnement manquantes: ${missingVars.join(', ')}`);
  }
}
