import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    // Environnement de test (jsdom pour tester les composants React)
    environment: 'jsdom',
    
    // Fichiers de setup globaux
    setupFiles: ['./tests/setup.ts'],
    
    // Patterns de fichiers de test
    include: [
      '**/__tests__/**/*.{test,spec}.{js,jsx,ts,tsx}',
      '**/tests/**/*.{test,spec}.{js,jsx,ts,tsx}',
      '**/*.{test,spec}.{js,jsx,ts,tsx}'
    ],
    
    // Exclure certains dossiers
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/cypress/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/supabase/**',
      // Les worktrees Claude ont leurs propres tests et alias : ne pas les ramasser depuis le checkout principal
      '**/.claude/**',
    ],
    
    // Configuration de la couverture de code
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      exclude: [
        '**/node_modules/**',
        '**/.next/**',
        '**/tests/**',
        '**/__tests__/**',
        '**/*.config.{js,ts}',
        '**/types/**',
        '**/*.d.ts',
        '**/supabase/migrations/**',
      ],
      // Seuils de couverture (optionnel)
      thresholds: {
        lines: 60,
        functions: 60,
        branches: 60,
        statements: 60,
      },
    },
    
    // Globals pour ne pas avoir à importer describe, it, expect, etc.
    globals: true,
    
    // Timeout pour les tests (ms) - plus long pour les tests d'intégration
    testTimeout: 30000,
    
    // Parallélisation des tests
    pool: 'threads',
    poolOptions: {
      threads: {
        // Les tests d'intégration peuvent nécessiter une exécution séquentielle
        singleThread: process.env.NODE_ENV === 'test',
      },
    },
    
    // Configuration spécifique pour les tests d'intégration
    env: {
      NODE_ENV: process.env.NODE_ENV || 'development',
    },
  },
  
  // Résolution des alias de chemins (identique à tsconfig.json)
  resolve: {
    alias: {
      // Marqueur Next.js sans module réel : stub vide pour tester les
      // modules serveur purs (voir tests/server-only-stub.ts).
      'server-only': resolve(__dirname, './tests/server-only-stub.ts'),
      '@': resolve(__dirname, './src'),
      '@/components': resolve(__dirname, './src/components'),
      '@/lib': resolve(__dirname, './src/lib'),
      '@/utils': resolve(__dirname, './src/utils'),
      '@/app': resolve(__dirname, './src/app'),
    },
  },
});
