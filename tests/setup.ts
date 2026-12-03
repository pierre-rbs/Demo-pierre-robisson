import '@testing-library/jest-dom';
import { beforeAll, afterAll, afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// Web Storage. Depuis Node 25 (Node 22 avec --experimental-webstorage), le
// runtime expose déjà `localStorage` et `sessionStorage` sur globalThis, et
// ils valent undefined tant que --localstorage-file n'est pas fourni. Vitest
// ne remplace pas une clé déjà présente sur le global, donc celles de jsdom
// n'arrivent jamais. On branche la vraie fenêtre jsdom (ici `window` est
// globalThis lui-même et a le même trou), avec un stockage mémoire en secours.
function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    key: (index) => [...store.keys()][index] ?? null,
    getItem: (key) => store.get(String(key)) ?? null,
    setItem: (key, value) => {
      store.set(String(key), String(value));
    },
    removeItem: (key) => {
      store.delete(String(key));
    },
    clear: () => store.clear(),
  };
}

const jsdom = Reflect.get(globalThis, 'jsdom') as { window?: Window } | undefined;
for (const name of ['localStorage', 'sessionStorage'] as const) {
  if (globalThis[name] !== undefined) continue;
  Object.defineProperty(globalThis, name, {
    value: jsdom?.window?.[name] ?? memoryStorage(),
    configurable: true,
    writable: true,
  });
}

// Cleanup après chaque test
afterEach(() => {
  cleanup();
});

// Mock de next/navigation pour tous les tests
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    pathname: '/',
    query: {},
  })),
  usePathname: vi.fn(() => '/'),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  useParams: vi.fn(() => ({})),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

// Mock de next/headers pour Server Components/Actions
vi.mock('next/headers', () => ({
  cookies: vi.fn(() => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
    getAll: vi.fn(() => []),
  })),
  headers: vi.fn(() => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  })),
}));

// Variables d'environnement pour les tests
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

// Configuration globale
beforeAll(() => {
  // Configuration globale avant tous les tests
});

afterAll(() => {
  // Nettoyage global après tous les tests
});
