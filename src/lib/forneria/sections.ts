/**
 * Forneria — le vocabulaire des sections du back-office, et les droits d'un
 * collaborateur dessus.
 *
 * Un établissement a un PROPRIÉTAIRE (pizzeria.owner_id), qui voit tout, et des
 * COLLABORATEURS (table pizzeria_member) à qui il coche, une par une, les
 * sections auxquelles ils accèdent : un serveur prend les commandes et les
 * réservations sans voir le chiffre d'affaires ni les clés de paiement.
 *
 * Les identifiants de section sont VOLONTAIREMENT les segments de route du
 * dashboard (« menu », pas « carte ») : ils servent aussi d'`id` dans le
 * tableau NAV de DashShell, et la correspondance section ↔ page reste 1:1, sans
 * table de traduction à tenir à jour. Les libellés, eux, parlent pizzaiolo.
 *
 * Module PUR : ni "use client" ni server-only, il se lit des deux côtés (RSC,
 * server actions, composants client) — même posture que marketing.ts.
 */

export const SECTIONS = [
  "commandes",
  "salle",
  "reservations",
  "standard",
  "menu",
  "stats",
  "compta",
  "clients",
  "avis",
  "actualites",
  "pages",
  "recruter",
  "reglages",
  "kds",
] as const;

export type Section = (typeof SECTIONS)[number];

export const SECTION_LABELS: Record<Section, string> = {
  commandes: "Commandes",
  salle: "Salle & caisse",
  reservations: "Réservations",
  standard: "Standard",
  menu: "Ma carte",
  stats: "Statistiques",
  compta: "Compta",
  clients: "Clients",
  avis: "Avis",
  actualites: "Actualités",
  pages: "Mes pages",
  recruter: "Recruter",
  reglages: "Réglages",
  kds: "Écran cuisine",
};

/** Phrase d'aide sous chaque case à cocher de l'écran d'invitation. */
export const SECTION_HINTS: Record<Section, string> = {
  commandes: "Voir les commandes qui tombent, les faire avancer et encaisser.",
  salle: "Le plan de salle : ouvrir une table, prendre la commande, encaisser.",
  reservations: "Prendre les réservations et tenir le carnet.",
  standard: "Les appels pris par le standard téléphonique : commandes, réservations, messages à rappeler. Consignes et ruptures aussi.",
  menu: "Modifier la carte : plats, prix, photos, disponibilités.",
  stats: "Chiffre d'affaires, panier moyen, ce qui se vend le mieux.",
  compta: "Les clôtures de caisse (Z), l'export des ventes et l'envoi au comptable.",
  clients: "Le fichier client : habitués, coordonnées, habitudes de commande.",
  avis: "Lire les avis des clients, choisir ceux qui s'affichent sur la vitrine.",
  actualites: "Publier les actualités qui s'affichent sur la vitrine.",
  pages: "Retoucher les pages du site : ambiance, équipe, photos.",
  recruter: "Publier des offres d'emploi sur forneria.fr/forum/emploi et recevoir les candidatures, à son nom.",
  reglages: "Horaires, retrait et livraison, réservation. Ni paiement, ni imprimante, ni abonnement.",
  kds: "L'écran de cuisine en plein écran, pour suivre les préparations.",
};

/** Le propriétaire (et l'admin plateforme) a tout, par construction. */
export const ALL_SECTIONS: Section[] = [...SECTIONS];

const SECTION_SET = new Set<string>(SECTIONS);

export function isSection(value: unknown): value is Section {
  return typeof value === "string" && SECTION_SET.has(value);
}

/**
 * Normalise ce qui vient de la base (text[] libre) : garde les sections
 * connues, dédoublonne, et rend l'ordre canonique de SECTIONS — de sorte que
 * landingPath() et l'affichage des badges soient stables.
 */
export function parseSections(raw: unknown): Section[] {
  if (!Array.isArray(raw)) return [];
  const found = new Set(raw.filter(isSection));
  return SECTIONS.filter((s) => found.has(s));
}

export function hasSection(sections: readonly Section[], section: Section): boolean {
  return sections.includes(section);
}

/** Route d'une section. L'écran cuisine vit hors du shell dashboard. */
export function sectionPath(section: Section): string {
  return section === "kds" ? "/kds" : `/dashboard/${section}`;
}

/**
 * Où atterrit ce compte : sa première section dans l'ordre canonique. Un
 * cuisinier n'ayant que l'écran cuisine va droit sur /kds. Sans aucune section
 * il n'a rien à faire dans le back-office — on le renvoie sur la vitrine.
 */
export function landingPath(sections: readonly Section[]): string {
  const first = SECTIONS.find((s) => sections.includes(s));
  return first ? sectionPath(first) : "/";
}

/* -------------------------------------------------------------------------- */
/* Réglages : les sous-onglets que seul le propriétaire voit                   */
/* -------------------------------------------------------------------------- */

/**
 * Les valeurs correspondent au tableau SUB de SettingsClient. Un collaborateur
 * ayant la section « reglages » gère le SERVICE COURANT — infos & horaires,
 * retrait & livraison, réservation — et rien d'autre.
 *
 * « caisse » est fermé bien qu'il porte un nom de service : l'onglet affiche la
 * clé CloudPRNT de l'imprimante et la liaison SumUp, donc des secrets. Encaisser
 * relève de la section « commandes », pas d'ici. Même logique pour « instagram »
 * (jetons d'API) et « abo », qui abrite la vente du fonds et la suppression du
 * site.
 */
export const OWNER_ONLY_SETTINGS_TABS = ["paiement", "caisse", "instagram", "appareils", "domaine", "abo", "equipe"] as const;

export function isOwnerOnlySettingsTab(tab: string): boolean {
  return (OWNER_ONLY_SETTINGS_TABS as readonly string[]).includes(tab);
}

/* -------------------------------------------------------------------------- */
/* updatePizzeriaConfig : quelle section faut-il pour ce patch ?               */
/* -------------------------------------------------------------------------- */

/**
 * La table `pizzeria` est large : elle porte à la fois les réglages du service,
 * le contenu des pages de la vitrine et la fermeture exceptionnelle. RLS ne
 * sait pas filtrer par colonne — c'est donc ici, à partir des CLÉS du patch,
 * qu'on décide quelle permission l'appelant doit avoir.
 */
const CONFIG_KEY_SECTION: Record<string, Section> = {
  // Habillage et contenu de la vitrine → « Mes pages ».
  tagline: "pages",
  intro: "pages",
  brandColor: "pages",
  secondaryColor: "pages",
  accentColor: "pages",
  heroFrom: "pages",
  heroMid: "pages",
  heroTo: "pages",
  font: "pages",
  roundness: "pages",
  logo: "pages",
  logoLight: "pages",
  showLogo: "pages",
  photos: "pages",
  pages: "pages",
  // Fermeture exceptionnelle : un geste de service (le bouton du bandeau
  // dashboard), pas un réglage — le serveur en salle doit pouvoir le faire.
  forceClosed: "commandes",
  // Tout le reste : identité, horaires, modes de service, paiement, créneaux.
  name: "reglages",
  address: "reglages",
  phone: "reglages",
  email: "reglages",
  legalName: "reglages",
  siret: "reglages",
  vatNumber: "reglages",
  meatOrigins: "reglages",
  allergenNotice: "reglages",
  schedule: "reglages",
  locationOverride: "reglages",
  closures: "reglages",
  modes: "reglages",
  deliveryFee: "reglages",
  minOrder: "reglages",
  deliveryRadius: "reglages",
  deliveryZones: "reglages",
  payments: "reglages",
  slots: "reglages",
  reservation: "reglages",
  // L'horizon de commande borne la vitrine et l'ajout au comptoir autant que
  // le standard : c'est un réglage de service, pas un réglage du standard.
  orderHorizonDays: "reglages",
  // Le standard téléphonique : ses consignes, sa voix et ses options se
  // règlent depuis sa propre page, avec sa propre section.
  standardVoice: "standard",
  standardInstructions: "standard",
  standardOrderValidation: "standard",
  standardSmsRecap: "standard",
  published: "reglages",
  cuisine: "reglages",
};

/**
 * Sections requises pour appliquer ce patch — toutes exigées, pas une seule.
 * Une clé inconnue retombe sur « reglages » : une colonne ajoutée demain sera
 * réservée au propriétaire tant que personne ne l'a classée ici.
 */
export function sectionsForConfigPatch(patch: object): Section[] {
  const needed = new Set<Section>();
  for (const key of Object.keys(patch)) needed.add(CONFIG_KEY_SECTION[key] ?? "reglages");
  return SECTIONS.filter((s) => needed.has(s));
}
