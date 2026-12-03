# Architecture de Tests - Vitest

✅ **Installation complétée avec succès !**

## 📁 Structure des Tests

```
.
├── vitest.config.mts           # Configuration Vitest
├── tests/                      # Tests et utilitaires
│   ├── setup.ts               # Configuration globale
│   ├── mocks/
│   │   └── supabase.ts       # Mock du client Supabase
│   ├── utils/
│   │   ├── test-utils.tsx    # Render personnalisé
│   │   └── server-actions-helpers.ts
│   └── integration/
│       └── supabase-actions.test.ts (✓ 6 tests)
│
└── src/
    ├── lib/actions/__tests__/
    │   └── collaborateurs-search-optimized.test.ts (✓ 12 tests)
    └── utils/__tests__/
        └── legal-domains-mapping.test.ts (✓ 4 tests)
```

## 🚀 Commandes Disponibles

```bash
# Lancer tous les tests
npm run test:run

# Mode watch (relance auto)
npm run test:watch

# Interface utilisateur interactive
npm run test:ui

# Rapport de couverture
npm run test:coverage
```

## ✅ Tests Créés (22 tests - tous passent ✓)

### 1. Tests unitaires - `collaborateurs-search-optimized.test.ts`
- ✓ buildDateFilters avec dateRanges vide
- ✓ Filtres pour leads (pending_oath, not_filled, 0_1_year, etc.)
- ✓ Filtres pour candidats
- ✓ Combinaison de plusieurs filtres

### 2. Tests utilitaires - `legal-domains-mapping.test.ts`
- ✓ Gestion des domaines inconnus
- ✓ Mapping des activités
- ✓ Variations de casse
- ✓ Absence de doublons

### 3. Tests d'intégration - `supabase-actions.test.ts`
- ✓ Authentification utilisateur
- ✓ Gestion des erreurs d'authentification
- ✓ Requêtes de base de données avec filtres
- ✓ Gestion des erreurs de requête
- ✓ Insertions
- ✓ Mises à jour

## 📚 Documentation

Consultez `docs/testing-guide.md` pour :
- Guide complet d'utilisation
- Exemples de tests
- Patterns de mocking
- Bonnes pratiques
- Matchers disponibles

## 🛠️ Configuration

### Fichiers de configuration
- `vitest.config.mts` : Configuration Vitest avec aliases de chemins
- `tests/setup.ts` : Mocks globaux (next/navigation, next/headers)
- `tests/mocks/supabase.ts` : Mock réutilisable du client Supabase

### Environnement
- **Framework** : Vitest 3.2.4
- **Environnement DOM** : jsdom
- **Couverture** : v8
- **Globals** : Activés (describe, it, expect disponibles globalement)

## 🎯 Prochaines Étapes

1. **Écrire plus de tests** :
   - Couvrir les composants React
   - Tester les Server Actions
   - Ajouter des tests E2E si nécessaire

2. **CI/CD** :
   - Ajouter `npm run test:run` dans votre pipeline CI
   - Configurer le rapport de couverture

3. **Améliorer la couverture** :
   - Objectif actuel : 60% (lignes, fonctions, branches, statements)
   - Augmenter progressivement

## 📖 Ressources

- [Documentation Vitest](https://vitest.dev/)
- [Testing Library](https://testing-library.com/)
- [Guide de test interne](./docs/testing-guide.md)

---

**Statut** : ✅ Opérationnel - 22 tests passants sur 22
