/** Slugify FR-safe (utilisable client & serveur).
 *
 * NFD décompose « â » en « a » + un accent combinant. Sans la ligne qui retire
 * ces diacritiques, la lettre survivait mais l'accent, lui, comptait comme un
 * caractère interdit et COUPAIT LE MOT EN DEUX : « La pâte à pizza, le coût
 * réel » sortait en « la-pa-te-a-pizza-le-cou-t-re-el ». Sur un canal SEO, ce
 * n'est pas un détail cosmétique.
 *
 * La fonction ne sert qu'à FABRIQUER un slug neuf (création de pizzeria,
 * d'article) et jamais à retrouver une ligne existante : corriger la
 * génération ne touche pas aux slugs déjà en base. */
export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    // La troncature peut retomber pile sur un tiret : « …margherita- ».
    .replace(/-+$/, "");
}

export const RESERVED_SLUGS = new Set([
  "blog",
  // Forum public des pizzaiolos et sa section Emploi (forneria.fr/forum).
  "forum",
  // Landings marketing par verticale (+ "sain", défensif : l'id de la cuisine).
  "burger",
  "tacos",
  "asiatique",
  "healthy",
  "sain",
  "simulateur",
  // Page du QR code du dépliant papier (« Ton site prêt en 48 h, et gratuit »).
  "mon-site",
  "mentions-legales",
  // Page « Allergènes & informations » des vitrines (sous-route, réservée par cohérence).
  "allergenes",
  // Lien de reprise envoyé au repreneur lors d'une vente de fonds de commerce.
  "reprise",
  "dashboard",
  "onboarding",
  "login",
  "signup",
  "auth",
  "api",
  "admin",
  "_next",
  "sitemap.xml",
  "robots.txt",
  "favicon.ico",
]);
