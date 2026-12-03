/**
 * Forneria — les 5 types de resto (« cuisine ») : pizzeria, burger, tacos,
 * asiatique, sain. Chaque cuisine porte son univers : identité de démo,
 * couleurs/hero/typo par défaut, vocabulaire, libellés des types de carte et
 * textes par défaut des pages. Contenu porté du prototype design (concepts.js).
 *
 * Client-safe (PagesClient et la vitrine en ont besoin) — les gros contenus
 * de seed (menus, équipes) vivent dans cuisines-content.ts (server-only).
 *
 * Deux invariants :
 * - le produit principal garde la valeur technique `menu_item.type = 'pizza'`
 *   (contrainte CHECK, capacité pizza_count, suppléments, upsell) — seul le
 *   LIBELLÉ change (« Burgers », « Tacos », « Bowls », « Plats ») ;
 * - pour 'pizzeria', tout retombe exactement sur les valeurs historiques de
 *   defaults.ts / theme.ts : zéro changement pour l'existant.
 */
import { DEFAULT_PAGES, MENU_TYPES, SUPPLEMENT_TYPE } from "./defaults";
import type { PagesConfig } from "./types";

export const CUISINES = ["pizzeria", "burger", "tacos", "asiatique", "sain"] as const;
export type Cuisine = (typeof CUISINES)[number];

export function isCuisine(v: unknown): v is Cuisine {
  return typeof v === "string" && (CUISINES as readonly string[]).includes(v);
}

/** Toute valeur inconnue (null legacy, donnée corrompue) retombe sur pizzeria. */
export function normalizeCuisine(v?: string | null): Cuisine {
  return isCuisine(v) ? v : "pizzeria";
}

export type CuisineVocab = {
  /** « pizzeria », « burgerie », « taquería »… (l'établissement) */
  place: string;
  /** Avec possessif : « ta pizzeria », « ton restaurant » (genre correct). */
  yourPlace: string;
  /** Pluriel de l'établissement : « pizzerias », « restaurants »… */
  places: string;
  /** « pizzaiolo », « chef »… (le pro) */
  pro: string;
  /** « pizza », « burger », « tacos », « plat », « bowl » (le produit principal, singulier) */
  item: string;
  /** pluriel du produit principal */
  items: string;
  /** « sa pizza », « son burger », « ses tacos » (possessif client, genre correct). */
  theirItem: string;
  /** « autour d'une pizza », « autour d'un burger » (invitation à discuter). */
  aroundItem: string;
  /** Avec article indéfini, prêt pour « d'… » : « une margherita », « un burger ». */
  aItem: string;
  /** Verbe de préparation à la 1re personne du pluriel : « on enfourne », « on smashe ». */
  wePrepare: string;
  /** « four », « plancha », « wok », « cuisine » (le poste de production) */
  station: string;
  /** « au four », « à la plancha », « au wok », « en cuisine » (préposition incluse) */
  atStation: string;
  /** Titre de la grille de capacité du dashboard (« Charge du four ») */
  workload: string;
  /** Libellé d'un créneau de production (« Créneau four ») */
  slotLabel: string;
  /** Panier vide (vitrine) */
  cartEmpty: string;
  /** Réglages : libellé + aide du champ capacité par créneau */
  capacityLabel: string;
  capacityHint: string;
  /** « Nom de la pizzeria » (Mes pages / réglages) */
  nameLabel: string;
  /** Merci de commande (« Grazie », « Gracias », « Merci ») */
  thanks: string;
  /** Salutation des emails (« Ciao », « Hola », « Salut », « Bonjour ») */
  greeting: string;
  /** Emoji signature (🍕 🍔 🌮 🥢 🥗) */
  emoji: string;
  /** Lien « Espace pizzaiolo » du footer vitrine */
  proSpace: string;
  /** Placeholder du champ avis client */
  reviewPlaceholder: string;
  /** Placeholder d'un nom de personne (réservation) */
  namePlaceholder: string;
  /** Placeholders de la fiche article (nom + ingrédients) */
  itemPlaceholder: string;
  ingPlaceholder: string;
  /** Tooltip de capacité restante d'un créneau (« 3 pizza(s) possible(s) ») */
  capacityTooltip: (n: number) => string;
};

export type CuisineMeta = {
  label: string;
  /** Une ligne pour les cartes de choix (onboarding, réglages). */
  description: string;
  /** Couleurs par défaut (pastilles + vars vitrine des cuisines non-pizzeria). */
  brand: { primary: string; secondary: string };
  /** Dégradé hero par défaut (1re ambiance du prototype). */
  hero: { from: string; mid: string; to: string };
  /** Les 3 ambiances proposées dans « Mes pages ». */
  heroPresets: { label: string; from: string; mid: string; to: string }[];
  /** Presets FONTS / ROUNDNESS de theme.ts (null = défaut globals.css). */
  font: string | null;
  roundness: string | null;
  vocab: CuisineVocab;
  /** Libellés des types de carte — les values ne changent JAMAIS. */
  menuTypes: { value: string; label: string }[];
  /** Textes par défaut des pages vitrine (même forme que DEFAULT_PAGES). */
  pages: PagesConfig;
  /** Identité de démo écrite à la création (nom éditable ensuite). */
  identity: { name: string; tagline: string; intro: string };
  /** Surcharges des libellés d'emplacements photo (« Pâte / four »). */
  slotLabels: Partial<Record<string, string>>;
};

/* ------------------------------------------------------------- PIZZERIA */
const pizzeria: CuisineMeta = {
  label: "Pizzeria",
  description: "Four à bois, pâte maturée, esprit trattoria.",
  brand: { primary: "#C63D26", secondary: "#E0A23A" },
  // = DEFAULT_HERO de theme.ts (dupliqué pour éviter un import circulaire —
  // verrouillé par un test d'égalité dans cuisines.test.ts).
  hero: { from: "#E0A23A", mid: "#C63D26", to: "#7c220f" },
  heroPresets: [
    { label: "Trattoria", from: "#E0A23A", mid: "#C63D26", to: "#7c220f" },
    { label: "Ardoise", from: "#5a5048", mid: "#26221d", to: "#0c0b09" },
    { label: "Basilico", from: "#8fae6e", mid: "#2F5D3A", to: "#13260f" },
  ],
  font: null, // trattoria = défaut de globals.css
  roundness: null,
  vocab: {
    place: "pizzeria",
    yourPlace: "ta pizzeria",
    places: "pizzerias",
    pro: "pizzaiolo",
    item: "pizza",
    items: "pizzas",
    theirItem: "sa pizza",
    aroundItem: "autour d'une pizza",
    aItem: "une margherita",
    wePrepare: "on enfourne",
    station: "four",
    atStation: "au four",
    workload: "Charge du four",
    slotLabel: "Créneau four",
    cartEmpty: "Choisis une bonne pizza 🍕",
    capacityLabel: "Pizzas max / créneau",
    capacityHint: "Ce que ton four sort sur la durée du créneau",
    nameLabel: "Nom de la pizzeria",
    thanks: "Grazie",
    greeting: "Ciao",
    emoji: "🍕",
    proSpace: "Espace pizzaiolo",
    reviewPlaceholder: "La pâte, l'accueil, ta pizza préférée…",
    namePlaceholder: "Giulia Rossi",
    itemPlaceholder: "Margherita",
    ingPlaceholder: "Tomate San Marzano, mozzarella, basilic…",
    capacityTooltip: (n) => `${n} pizza(s) possible(s)`,
  },
  menuTypes: MENU_TYPES,
  pages: DEFAULT_PAGES,
  identity: {
    name: "Bella Napoli",
    tagline: "Vraie napolitaine · feu de bois",
    intro: "Pâte maturée 48h, produits du marché, cuisson minute. On t'accueille comme à la maison — viens la chercher quand elle sort du four.",
  },
  slotLabels: { conceptPate: "Pâte / four", conceptMarche: "Marché / produits" },
};

/* --------------------------------------------------------------- BURGER */
const burger: CuisineMeta = {
  label: "Burger",
  description: "Smash à la plancha, charbon et moutarde.",
  brand: { primary: "#B45B14", secondary: "#E8A62C" },
  hero: { from: "#F0B849", mid: "#C8791B", to: "#4a2a08" },
  heroPresets: [
    { label: "Moutarde", from: "#F0B849", mid: "#C8791B", to: "#4a2a08" },
    { label: "Charbon", from: "#6b625a", mid: "#2a2521", to: "#0d0b09" },
    { label: "Braise", from: "#E8A62C", mid: "#A3401A", to: "#2b0f05" },
  ],
  font: "caractere",
  roundness: "net",
  vocab: {
    place: "burgerie",
    yourPlace: "ta burgerie",
    places: "burgeries",
    pro: "chef",
    item: "burger",
    items: "burgers",
    theirItem: "son burger",
    aroundItem: "autour d'un burger",
    aItem: "un burger",
    wePrepare: "on smashe",
    station: "plancha",
    atStation: "à la plancha",
    workload: "Charge plancha",
    slotLabel: "Créneau plancha",
    cartEmpty: "Choisis un bon burger 🍔",
    capacityLabel: "Burgers max / créneau",
    capacityHint: "Ce que ta plancha sort sur la durée du créneau",
    nameLabel: "Nom du restaurant",
    thanks: "Merci",
    greeting: "Salut",
    emoji: "🍔",
    proSpace: "Espace pro",
    reviewPlaceholder: "La viande, l'accueil, ton burger préféré…",
    namePlaceholder: "Nico Perrin",
    itemPlaceholder: "Classic Smash",
    ingPlaceholder: "Bœuf, cheddar, oignons grillés, sauce maison…",
    capacityTooltip: (n) => `${n} burger(s) possible(s)`,
  },
  menuTypes: [
    { value: "pizza", label: "Burgers" },
    { value: "plat", label: "Plats" },
    { value: "entree", label: "À grignoter" },
    { value: "side", label: "Sides" },
    { value: "dessert", label: "Desserts" },
    { value: "boisson", label: "Boissons" },
  ],
  pages: {
    global: { footerText: "Le smash, rien que le smash." },
    accueil: { heroCta: "Voir la carte", menuEyebrow: "Notre carte", menuTitle: "Les burgers de la plancha" },
    concept: {
      enabled: true,
      showStory: true,
      showSteps: true,
      showMarche: true,
      showCta: true,
      eyebrow: "Notre histoire",
      title: "Un comptoir, une plancha, du vrai bœuf",
      intro: "On voulait un burger honnête : de la viande qu'on connaît, du pain qui tient, des sauces faites ici. Rien de plus, rien de moins.",
      s1Eyebrow: "Salut",
      s1Title: "La viande, d'abord",
      s1p1: "Le bœuf arrive entier du boucher, on le hache le matin même. Pas de galette congelée, pas d'attente sous lampe : on smashe quand tu commandes.",
      s1p2: "Le pain brioché est livré chaque jour par un boulanger du quartier, toasté au beurre juste avant de servir.",
      stepsEyebrow: "Le geste",
      stepsTitle: "De la boule au buns",
      steps: [
        { title: "On hache", body: "Pièces nobles, hachage du matin, boules pesées à la main." },
        { title: "On smashe", body: "Plancha à 250°C, pression franche : la croûte se forme en dix secondes." },
        { title: "On monte", body: "Cheddar fondu sous cloche, oignons grillés, sauce maison, pain toasté." },
        { title: "Tu croques", body: "Servi tout de suite, encore fumant. Sur place ou à emporter." },
      ],
      s2Eyebrow: "Les producteurs",
      s2Title: "Court, net, local.",
      s2p: "Bœuf du Limousin, pommes de terre de Corrèze, pain du quartier, bières brassées à 20 minutes d'ici. On préfère cinq bons fournisseurs à cinquante moyens.",
      s2Badges: "Viande du boucher, Hachage du jour, Sauces maison",
      ctaTitle: "Ton burger est prêt en 12 min",
      ctaText: "Commande en ligne, viens le chercher quand il sort de la plancha.",
    },
    equipe: {
      enabled: true,
      eyebrow: "L'équipe",
      title: "Ceux qui tiennent la plancha",
      intro: "Quatre personnes, un comptoir, beaucoup de bruit et de bonne humeur. Voilà qui prépare ton burger.",
      showRecruit: true,
      recruitEyebrow: "On recrute",
      recruitTitle: "Envie de rejoindre le club ?",
      recruitText: "On cherche des gens rapides, propres et de bonne humeur. Aucune expérience exigée : on forme sur place. Passe nous voir en fin de service.",
    },
    actualites: {
      eyebrow: "Quoi de neuf",
      title: "Nos actualités",
      intro: "Les dernières nouvelles de la plancha : burger du mois, événements et coulisses du comptoir.",
    },
    infos: {
      eyebrow: "Nous trouver",
      title: "Passe au comptoir",
      intro: "En plein centre, service continu le midi. À emporter, en livraison ou sur place.",
      ctaTitle: "On chauffe la plancha",
      ctaText: "Commande en ligne, tu récupères ton sac au comptoir sans faire la queue.",
    },
  },
  identity: {
    name: "Smash Club",
    tagline: "Smash burgers · viande du boucher",
    intro: "Bœuf haché du jour, pain brioché toasté au beurre, sauce maison. On smashe à la commande — croustillant dehors, juteux dedans.",
  },
  slotLabels: { conceptPate: "Viande / plancha", conceptMarche: "Producteurs / produits" },
};

/* ---------------------------------------------------------------- TACOS */
const tacos: CuisineMeta = {
  label: "Tacos & Mex",
  description: "Tortillas de maïs, plancha, salsas du jour.",
  brand: { primary: "#E2521B", secondary: "#F2B705" },
  hero: { from: "#F2B705", mid: "#E2521B", to: "#6E1D06" },
  heroPresets: [
    { label: "Mercado", from: "#F2B705", mid: "#E2521B", to: "#6E1D06" },
    { label: "Cactus", from: "#A8C66C", mid: "#2E6E4E", to: "#10301F" },
    { label: "Chili", from: "#E2521B", mid: "#8C1C13", to: "#2A0703" },
  ],
  font: "moderne",
  roundness: "rond",
  vocab: {
    place: "taquería",
    yourPlace: "ta taquería",
    places: "taquerías",
    pro: "chef",
    item: "tacos",
    items: "tacos",
    theirItem: "ses tacos",
    aroundItem: "autour de bons tacos",
    aItem: "un menu tacos",
    wePrepare: "on grille",
    station: "plancha",
    atStation: "à la plancha",
    workload: "Charge plancha",
    slotLabel: "Créneau plancha",
    cartEmpty: "Choisis de bons tacos 🌮",
    capacityLabel: "Tacos max / créneau",
    capacityHint: "Ce que ta plancha sort sur la durée du créneau",
    nameLabel: "Nom du restaurant",
    thanks: "Gracias",
    greeting: "Hola",
    emoji: "🌮",
    proSpace: "Espace pro",
    reviewPlaceholder: "Les salsas, l'accueil, tes tacos préférés…",
    namePlaceholder: "Rosa Mendez",
    itemPlaceholder: "Tacos al pastor",
    ingPlaceholder: "Porc mariné, ananas grillé, coriandre, oignon…",
    capacityTooltip: (n) => `${n} tacos possible(s)`,
  },
  menuTypes: [
    { value: "pizza", label: "Tacos" },
    { value: "plat", label: "Plats" },
    { value: "entree", label: "À grignoter" },
    { value: "side", label: "Frites & sides" },
    { value: "dessert", label: "Desserts" },
    { value: "boisson", label: "Boissons" },
  ],
  pages: {
    global: { footerText: "Comme à Mexico, mais en bas de chez toi." },
    accueil: { heroCta: "Voir la carte", menuEyebrow: "Notre carte", menuTitle: "Les tacos de la plancha" },
    concept: {
      enabled: true,
      showStory: true,
      showSteps: true,
      showMarche: true,
      showCta: true,
      eyebrow: "Notre histoire",
      title: "Une taquería de quartier, comme à Mexico",
      intro: "Une presse à tortillas, une plancha brûlante et des salsas qui changent chaque semaine. On cuisine ce qu'on mangeait à la maison.",
      s1Eyebrow: "Hola",
      s1Title: "La tortilla, d'abord",
      s1p1: "Maïs nixtamalisé, pressé et cuit chaque matin. Une tortilla fraîche n'a rien à voir avec une tortilla d'hier — c'est là que tout se joue.",
      s1p2: "Les viandes marinent la veille : achiote pour le pastor, piments toastés pour la birria. Le temps fait la moitié du travail.",
      stepsEyebrow: "Le geste",
      stepsTitle: "Du maïs à ta main",
      steps: [
        { title: "On presse", body: "Masa de maïs pressée à la main, cuite sur le comal." },
        { title: "On marine", body: "Piments, agrumes, épices toastées : douze heures au frais." },
        { title: "On grille", body: "Plancha à feu vif, découpe minute, salsa au moment." },
        { title: "Tu croques", body: "Deux tortillas, un citron vert, et tu manges debout si tu veux." },
      ],
      s2Eyebrow: "Les salsas",
      s2Title: "Le piment, avec la tête.",
      s2p: "Salsa verde, roja, macha, habanero : préparées chaque matin au molcajete. On indique le niveau de piquant, on ne te piège jamais — mais si tu veux fort, on a fort.",
      s2Badges: "Tortillas du matin, Salsas maison, Marinades 12h",
      ctaTitle: "La plancha est chaude",
      ctaText: "Commande en ligne, tu récupères tes tacos encore fumants.",
    },
    equipe: {
      enabled: true,
      eyebrow: "La familia",
      title: "Ceux qui font chanter la plancha",
      intro: "Une petite équipe franco-mexicaine, de la musique en cuisine et un accueil qui va avec.",
      showRecruit: true,
      recruitEyebrow: "On recrute",
      recruitTitle: "Envie de rejoindre la familia ?",
      recruitText: "On cherche des gens curieux, rapides, qui aiment le piment et le service du midi. Passe nous voir entre deux coups de feu.",
    },
    actualites: {
      eyebrow: "Quoi de neuf",
      title: "Nos actualités",
      intro: "Les dernières nouvelles de la taquería : salsa de la semaine, événements et coulisses.",
    },
    infos: {
      eyebrow: "Nous trouver",
      title: "Viens nous voir",
      intro: "Sur la place du marché, tables en terrasse dès les beaux jours. À emporter ou sur place.",
      ctaTitle: "Tes tacos t'attendent",
      ctaText: "Commande en ligne, on te prévient dès que c'est prêt.",
    },
  },
  identity: {
    name: "La Taquería",
    tagline: "Tortillas de maïs · plancha",
    intro: "Tortillas pressées le matin, viandes marinées la veille, salsas préparées du jour. Tu commandes, on fait chanter la plancha.",
  },
  slotLabels: { conceptPate: "Tortillas / plancha", conceptMarche: "Salsas / produits" },
};

/* ------------------------------------------------------------ ASIATIQUE */
const asiatique: CuisineMeta = {
  label: "Asiatique",
  description: "Wok minute, bao vapeur, laque et encre.",
  brand: { primary: "#A8262F", secondary: "#D9A441" },
  hero: { from: "#D8563F", mid: "#A8262F", to: "#2B0A0C" },
  heroPresets: [
    { label: "Laque", from: "#D8563F", mid: "#A8262F", to: "#2B0A0C" },
    { label: "Encre", from: "#5a5450", mid: "#1c1a18", to: "#080807" },
    { label: "Bambou", from: "#9BB06B", mid: "#3F6B3A", to: "#14240F" },
  ],
  font: "elegante",
  roundness: "net",
  vocab: {
    place: "restaurant",
    yourPlace: "ton restaurant",
    places: "restaurants",
    pro: "chef",
    item: "plat",
    items: "plats",
    theirItem: "son plat",
    aroundItem: "autour d'un bon plat",
    aItem: "un plat",
    wePrepare: "on passe au wok",
    station: "wok",
    atStation: "au wok",
    workload: "Charge du wok",
    slotLabel: "Créneau wok",
    cartEmpty: "Choisis un bon plat 🥢",
    capacityLabel: "Plats max / créneau",
    capacityHint: "Ce que ton wok sort sur la durée du créneau",
    nameLabel: "Nom du restaurant",
    thanks: "Merci",
    greeting: "Bonjour",
    emoji: "🥢",
    proSpace: "Espace pro",
    reviewPlaceholder: "Le wok, l'accueil, ton plat préféré…",
    namePlaceholder: "Mei Chen",
    itemPlaceholder: "Bœuf sauté au wok",
    ingPlaceholder: "Nouilles fraîches, légumes croquants, sauce soja…",
    capacityTooltip: (n) => `${n} plat(s) possible(s)`,
  },
  menuTypes: [
    { value: "pizza", label: "Plats" },
    { value: "plat", label: "Spécialités" },
    { value: "entree", label: "Entrées & bao" },
    { value: "side", label: "Accompagnements" },
    { value: "dessert", label: "Desserts" },
    { value: "boisson", label: "Boissons" },
  ],
  pages: {
    global: { footerText: "Le feu vif, le reste suit." },
    accueil: { heroCta: "Voir la carte", menuEyebrow: "Notre carte", menuTitle: "Les plats du wok" },
    concept: {
      enabled: true,
      showStory: true,
      showSteps: true,
      showMarche: true,
      showCta: true,
      eyebrow: "Notre histoire",
      title: "Un comptoir asiatique, le feu vif en plus",
      intro: "Des recettes de famille, un wok qui ne refroidit jamais et des bouillons qu'on lance avant l'aube.",
      s1Eyebrow: "Bonjour",
      s1Title: "Le feu, d'abord",
      s1p1: "Un wok bien chaud saisit en quelques secondes : les légumes restent croquants, la viande reste juteuse. C'est le contraire de la cuisson longue — tout se joue à la minute.",
      s1p2: "En parallèle, les bouillons mijotent douze heures avec os, gingembre et épices toastées. Deux tempos, une même cuisine.",
      stepsEyebrow: "Le geste",
      stepsTitle: "Du marché à ton bol",
      steps: [
        { title: "On prépare", body: "Découpe fine le matin, marinades au frais, herbes rincées à la main." },
        { title: "On mijote", body: "Bouillons lancés à 6h, écumés, jamais bouillis." },
        { title: "On saute", body: "Wok à pleine puissance, quatre-vingt-dix secondes, pas une de plus." },
        { title: "Tu dégustes", body: "Servi brûlant dans un bol, baguettes et cuillère." },
      ],
      s2Eyebrow: "Les produits",
      s2Title: "Frais, sourcé, sans raccourci.",
      s2p: "Légumes du marché deux fois par semaine, sauces fermentées choisies une à une, nouilles fraîches livrées le matin. Pas de glutamate ajouté, pas de plat réchauffé.",
      s2Badges: "Wok minute, Bouillons 12h, Bao pliés main",
      ctaTitle: "Le wok est chaud",
      ctaText: "Commande en ligne, ton plat part au feu dès que tu arrives.",
    },
    equipe: {
      enabled: true,
      eyebrow: "L'équipe",
      title: "Les visages derrière le wok",
      intro: "Quatre cuisines d'origine, une seule carte. Voilà celles et ceux qui préparent ton bol.",
      showRecruit: true,
      recruitEyebrow: "On recrute",
      recruitTitle: "Envie de nous rejoindre ?",
      recruitText: "On cherche des gens rigoureux qui aiment le rythme du service. On forme au wok, on ne triche pas sur les bases.",
    },
    actualites: {
      eyebrow: "Quoi de neuf",
      title: "Nos actualités",
      intro: "Les dernières nouvelles du wok : plat du moment, événements et coulisses du comptoir.",
    },
    infos: {
      eyebrow: "Nous trouver",
      title: "Viens nous voir",
      intro: "Comptoir et petites tables, service midi et soir. À emporter ou sur place.",
      ctaTitle: "Ton plat t'attend",
      ctaText: "Commande en ligne, on te prévient dès que ça sort du wok.",
    },
  },
  identity: {
    name: "Bao & Wok",
    tagline: "Wok minute · bao vapeur",
    intro: "Wok à feu vif, bouillons mijotés douze heures, bao pliés à la main. Tout part chaud, tout part vite.",
  },
  slotLabels: { conceptPate: "Wok / vapeur", conceptMarche: "Marché / produits" },
};

/* ----------------------------------------------------------------- SAIN */
const sain: CuisineMeta = {
  label: "Cuisine saine",
  description: "Bowls de saison, céréales complètes, léger.",
  brand: { primary: "#3E8E52", secondary: "#D6A93F" },
  hero: { from: "#A7C957", mid: "#3E8E52", to: "#17351F" },
  heroPresets: [
    { label: "Jardin", from: "#A7C957", mid: "#3E8E52", to: "#17351F" },
    { label: "Argile", from: "#E0BC8C", mid: "#A9713C", to: "#40230F" },
    { label: "Brume", from: "#C3D2C8", mid: "#5D7A6C", to: "#1E2B25" },
  ],
  font: "moderne",
  roundness: "rond",
  vocab: {
    place: "cantine",
    yourPlace: "ta cantine",
    places: "cantines",
    pro: "chef",
    item: "bowl",
    items: "bowls",
    theirItem: "son bowl",
    aroundItem: "autour d'un bowl",
    aItem: "un bowl",
    wePrepare: "on prépare",
    station: "cuisine",
    atStation: "en cuisine",
    workload: "Charge cuisine",
    slotLabel: "Créneau cuisine",
    cartEmpty: "Choisis un bon bowl 🥗",
    capacityLabel: "Bowls max / créneau",
    capacityHint: "Ce que ta cuisine sort sur la durée du créneau",
    nameLabel: "Nom du restaurant",
    thanks: "Merci",
    greeting: "Bonjour",
    emoji: "🥗",
    proSpace: "Espace pro",
    reviewPlaceholder: "La fraîcheur, l'accueil, ton bowl préféré…",
    namePlaceholder: "Camille Astier",
    itemPlaceholder: "Bowl saumon & avocat",
    ingPlaceholder: "Quinoa, légumes rôtis, graines, sauce citron…",
    capacityTooltip: (n) => `${n} bowl(s) possible(s)`,
  },
  menuTypes: [
    { value: "pizza", label: "Bowls" },
    { value: "plat", label: "Plats" },
    { value: "entree", label: "Petites faims" },
    { value: "side", label: "À côté" },
    { value: "dessert", label: "Douceurs" },
    { value: "boisson", label: "Boissons" },
  ],
  pages: {
    global: { footerText: "Bien manger, sans y passer la journée." },
    accueil: { heroCta: "Voir la carte", menuEyebrow: "Notre carte", menuTitle: "Les bowls de la saison" },
    concept: {
      enabled: true,
      showStory: true,
      showSteps: true,
      showMarche: true,
      showCta: true,
      eyebrow: "Notre histoire",
      title: "Manger bien, vite, sans se plomber",
      intro: "On voulait une pause déjeuner qui fasse du bien : du goût, de la matière, et l'après-midi encore devant soi.",
      s1Eyebrow: "Bonjour",
      s1Title: "La saison, d'abord",
      s1p1: "La carte suit le marché. Quand les courges arrivent, elles remplacent les tomates — c'est aussi simple que ça, et c'est ce qui garde le goût.",
      s1p2: "Céréales complètes, légumineuses, huiles crues de qualité : on compose des assiettes rassasiantes sans excès de gras ni de sucre.",
      stepsEyebrow: "Le geste",
      stepsTitle: "Du marché à ton bowl",
      steps: [
        { title: "On choisit", body: "Marché deux fois par semaine, producteurs à moins de 100 km." },
        { title: "On cuisine", body: "Tout est préparé le matin : rôtis, marinades, sauces, granola." },
        { title: "On compose", body: "Base, légumes, protéine, sauce, graines. Assemblé à la commande." },
        { title: "Tu repars léger", body: "À emporter en 5 minutes, ou sur place au calme." },
      ],
      s2Eyebrow: "Nos produits",
      s2Title: "Simple, lisible, honnête.",
      s2p: "Bio quand c'est possible, local dès que ça a du sens. Les allergènes sont indiqués sur chaque bowl, et la cuisine est ouverte : tu vois ce qu'on fait.",
      s2Badges: "Produits de saison, Fait maison, Producteurs locaux",
      ctaTitle: "Ton bowl est prêt en 10 min",
      ctaText: "Commande en ligne le matin, récupère-le à l'heure que tu choisis.",
    },
    equipe: {
      enabled: true,
      eyebrow: "L'équipe",
      title: "Celles et ceux qui cuisinent",
      intro: "Une cuisine ouverte, quatre paires de mains, et beaucoup de légumes qui passent par là chaque jour.",
      showRecruit: true,
      recruitEyebrow: "On recrute",
      recruitTitle: "Envie de nous rejoindre ?",
      recruitText: "On cherche des gens soigneux qui aiment cuisiner le végétal. Horaires de jour, pas de service tardif. Écris-nous.",
    },
    actualites: {
      eyebrow: "Quoi de neuf",
      title: "Nos actualités",
      intro: "Les dernières nouvelles de la cuisine : bowls de saison, événements et coulisses.",
    },
    infos: {
      eyebrow: "Nous trouver",
      title: "Viens déjeuner",
      intro: "À deux pas des bureaux, service continu de 11h30 à 14h30. À emporter ou sur place.",
      ctaTitle: "On te garde une place",
      ctaText: "Commande en ligne, choisis ton créneau, et zéro attente au comptoir.",
    },
  },
  identity: {
    name: "Racines",
    tagline: "Bowls de saison · fait maison",
    intro: "Légumes du marché, céréales complètes, protéines bien choisies. Des assiettes qui tiennent au corps sans te plomber l'après-midi.",
  },
  slotLabels: { conceptPate: "Cuisine / préparation", conceptMarche: "Marché / produits" },
};

export const CUISINE_META: Record<Cuisine, CuisineMeta> = { pizzeria, burger, tacos, asiatique, sain };

/* ---------------------------------------------------------------- Helpers */

export function cuisineMeta(cuisine?: string | null): CuisineMeta {
  return CUISINE_META[normalizeCuisine(cuisine)];
}

export function vocab(cuisine?: string | null): CuisineVocab {
  return cuisineMeta(cuisine).vocab;
}

/** Types de carte visibles vitrine/QuickAdd (values fixes, labels par cuisine). */
export function menuTypes(cuisine?: string | null): { value: string; label: string }[] {
  return cuisineMeta(cuisine).menuTypes;
}

/** + Suppléments (admin uniquement, jamais vendus seuls). */
export function adminMenuTypes(cuisine?: string | null): { value: string; label: string }[] {
  return [...cuisineMeta(cuisine).menuTypes, SUPPLEMENT_TYPE];
}

export function typeLabel(type: string, cuisine?: string | null): string {
  return adminMenuTypes(cuisine).find((x) => x.value === type)?.label || "Autres";
}

/** Textes par défaut des pages vitrine de la cuisine. */
export function defaultPages(cuisine?: string | null): PagesConfig {
  return cuisineMeta(cuisine).pages;
}

/** Dégradé hero par défaut de la cuisine (= DEFAULT_HERO pour pizzeria). */
export function defaultHero(cuisine?: string | null): { from: string; mid: string; to: string } {
  return cuisineMeta(cuisine).hero;
}
