// Stub vide pour le marqueur « server-only » de Next.js : le paquet n'existe
// que pour le bundler Next (il jette hors contexte serveur) et n'est pas
// résoluble par Vite. Aliasé dans vitest.config.mts pour pouvoir tester les
// modules serveur purs (ex. ai-image-prompt.ts).
export {};
