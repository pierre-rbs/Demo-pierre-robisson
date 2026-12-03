/**
 * Forneria — valeurs par défaut & données de démo (seed + fallback vitrine).
 * Portées depuis le prototype design (common.jsx).
 */
import type {
  MenuItem,
  PagesConfig,
  PizzeriaConfig,
  TeamMember,
  TimeRange,
  WeekSchedule,
} from "./types";

export const DAYS: [string, string][] = [
  ["lun", "Lundi"],
  ["mar", "Mardi"],
  ["mer", "Mercredi"],
  ["jeu", "Jeudi"],
  ["ven", "Vendredi"],
  ["sam", "Samedi"],
  ["dim", "Dimanche"],
];
/** index = Date.getDay() (0 = dimanche) */
export const DOW = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

export const DEFAULT_SCHEDULE: WeekSchedule = {
  lun: { closed: true, slots: [] },
  mar: { closed: false, slots: [["11:30", "14:00"], ["18:30", "22:30"]] },
  mer: { closed: false, slots: [["11:30", "14:00"], ["18:30", "22:30"]] },
  jeu: { closed: false, slots: [["11:30", "14:00"], ["18:30", "22:30"]] },
  ven: { closed: false, slots: [["11:30", "14:00"], ["18:30", "23:00"]] },
  sam: { closed: false, slots: [["18:30", "23:00"]] },
  dim: { closed: false, slots: [["18:30", "22:30"]] },
};

/** Point de départ de saisie des horaires d'un prospect (CRM) : ouvert le soir
 * 18h–21h tous les jours — bien plus rapide à ajuster qu'un planning tout
 * fermé à ouvrir jour par jour. */
export const PROSPECT_DEFAULT_SCHEDULE: WeekSchedule = Object.fromEntries(
  DAYS.map(([k]) => [k, { closed: false, slots: [["18:00", "21:00"] as TimeRange] }]),
);

export const DEFAULT_TEAM: TeamMember[] = [
  { id: "giulia", name: "Giulia Rossi", role: "Cheffe pizzaiola", bio: "Formée à Naples, Giulia mène la pâte et le four depuis dix ans. Sa Margherita fait l'unanimité." },
  { id: "marco", name: "Marco Bianchi", role: "Au four", bio: "L'œil sur la flamme, Marco connaît la seconde exacte où la pizza est prête. Jamais une de trop." },
  { id: "sofia", name: "Sofia Conti", role: "En salle", bio: "C'est elle qui t'accueille, te conseille, et se souvient de ta commande de la semaine dernière." },
  { id: "luca", name: "Luca Moretti", role: "À la pâte", bio: "Chaque matin, Luca pétrit et veille la maturation. La légèreté du cornicione, c'est lui." },
];

/**
 * Ancienne pastille par défaut du hero : des sauvegardes de « Mes pages » ont
 * pu l'enregistrer telle quelle — traitée comme « non personnalisée » (la
 * pastille automatique prochain créneau/lieu prend le relais).
 */
export const LEGACY_HERO_NOTE = "Prêt en 15–20 min";

export const DEFAULT_PAGES: PagesConfig = {
  global: { footerText: "Comme à la maison, mais en mieux." },
  accueil: {
    // heroNote vide = pastille automatique (prochain créneau, lieu food truck).
    heroCta: "Voir la carte",
    menuEyebrow: "Notre carte",
    menuTitle: "Les pizzas du four",
  },
  concept: {
    enabled: true,
    showStory: true,
    showSteps: true,
    showMarche: true,
    showCta: true,
    eyebrow: "Notre histoire",
    title: "Une trattoria de quartier, le feu en plus",
    intro: "Tout commence par une pâte qu'on laisse vivre, un four qu'on ne laisse jamais refroidir, et l'envie de te recevoir comme la famiglia.",
    s1Eyebrow: "Buongiorno",
    s1Title: "La pâte, d'abord",
    s1p1: "On pétrit le matin, on laisse maturer 48 heures au frais. C'est ce temps-là qui rend la pâte légère, digeste, avec ce bord gonflé et tacheté qu'on appelle le cornicione.",
    s1p2: "Cuisson au feu de bois, 90 secondes à 450°C. Le reste, ce sont des produits qu'on choisit nous-mêmes, au marché, chaque semaine.",
    stepsEyebrow: "Le geste",
    stepsTitle: "De la farine à ta table",
    steps: [
      { title: "On pétrit", body: "Farine type 00, eau, sel, levure. Rien d'autre. On laisse la pâte respirer 48h." },
      { title: "On garnit", body: "San Marzano, fior di latte, basilic du jour. La main légère, toujours." },
      { title: "On enfourne", body: "90 secondes au feu de bois. Le bord gonfle, la mozza fond, ça sent bon." },
      { title: "Tu savoures", body: "Tu viens la chercher quand elle sort du four. Ou tu la dégustes sur place." },
    ],
    s2Eyebrow: "Au marché",
    s2Title: "Le bon produit, point.",
    s2p: "Tomates San Marzano, mozzarella di bufala, huile d'olive du sud, basilic frais. On travaille avec des producteurs qu'on connaît par leur prénom. Quand un produit n'est pas bon, il n'est pas sur la carte.",
    s2Badges: "Produits du marché, Feu de bois, Pâte 48h",
    ctaTitle: "Ta pizza t'attend",
    ctaText: "Choisis ta pizza, on s'occupe du four. Comme à la maison, mais en mieux.",
  },
  equipe: {
    enabled: true,
    eyebrow: "La famiglia",
    title: "Les visages derrière le four",
    intro: "Une petite équipe, beaucoup de cœur. Voici celles et ceux qui font ta pizza chaque jour.",
    showRecruit: true,
    recruitEyebrow: "On recrute",
    recruitTitle: "Envie de rejoindre la famiglia ?",
    recruitText: "On cherche toujours des gens qui aiment la pâte, le service et la bonne humeur. Passe nous voir, ou écris-nous — on prend le temps de te répondre.",
  },
  actualites: {
    eyebrow: "Quoi de neuf",
    title: "Nos actualités",
    intro: "Les dernières nouvelles du four : nouveautés à la carte, événements et coulisses de la pizzeria.",
  },
  infos: {
    eyebrow: "Nous trouver",
    title: "Viens nous voir",
    intro: "À deux pas du marché. À emporter ou sur place — ta pizza t'attend.",
    ctaTitle: "On t'attend au four",
    ctaText: "Commande en ligne, viens la chercher quand elle sort du four.",
  },
};

export const DEFAULT_MENU: Omit<MenuItem, "pizzeria_id">[] = [
  { id: "margherita", type: "pizza",name: "Margherita", ingredients: "Tomate San Marzano, fior di latte, basilic frais, huile d'olive", price: 11.5, badges: [{ label: "Best-seller", tone: "amber" }], dispo: true },
  { id: "reine", type: "pizza",name: "Reine", ingredients: "Tomate, mozzarella, jambon blanc, champignons de Paris", price: 13, badges: [], dispo: true },
  { id: "diavola", type: "pizza",name: "Diavola", ingredients: "Tomate, mozzarella, ventricina piquante, un filet de miel", price: 13.5, badges: [{ label: "Piquant", tone: "tomato" }], dispo: true },
  { id: "ortolana", type: "pizza",name: "Ortolana", ingredients: "Courgettes, aubergines, poivrons grillés, mozzarella, pesto", price: 13, badges: [{ label: "Végé", tone: "basil" }], dispo: true },
  { id: "tartufo", type: "pizza",name: "Tartufo", ingredients: "Crème de truffe, mozzarella, champignons, roquette, parmesan", price: 16.5, was: 18.5, badges: [{ label: "Signature", tone: "amber" }], dispo: true },
  { id: "calzone", type: "pizza",name: "Calzone", ingredients: "Jambon de Parme, ricotta, champignons, mozzarella", price: 14, badges: [{ label: "Nouveau", tone: "tomato" }], dispo: true },
  { id: "quattro", type: "pizza",name: "Quattro Formaggi", ingredients: "Mozzarella, gorgonzola, parmesan, taleggio", price: 14.5, badges: [{ label: "Végé", tone: "basil" }], dispo: true },
  { id: "napoletana", type: "pizza",name: "Napoletana", ingredients: "Tomate, mozzarella, anchois, câpres, origan", price: 12.5, badges: [], dispo: true },
  { id: "bruschetta", type: "entree", name: "Bruschetta", ingredients: "Pain grillé au feu de bois, tomates, ail, basilic, huile d'olive", price: 7.5, badges: [], dispo: true },
  { id: "antipasti", type: "entree", name: "Antipasti della casa", ingredients: "Charcuterie italienne, mozzarella, légumes grillés, olives", price: 10.5, badges: [{ label: "À partager", tone: "amber" }], dispo: true },
  { id: "arancini", type: "entree", name: "Arancini", ingredients: "Boulettes de riz panées, cœur mozzarella & ragù", price: 7, badges: [], dispo: true },
  { id: "tiramisu", type: "dessert", name: "Tiramisu", ingredients: "Mascarpone, café, cacao, biscuit imbibé", price: 6.5, badges: [{ label: "Maison", tone: "amber" }], dispo: true },
  { id: "pannacotta", type: "dessert", name: "Panna cotta", ingredients: "Crème vanillée, coulis de fruits rouges", price: 6, badges: [], dispo: true },
  { id: "cannoli", type: "dessert", name: "Cannoli siciliani", ingredients: "Ricotta sucrée, pistache, écorces d'orange confite", price: 6.5, badges: [], dispo: true },
  { id: "limonata", type: "boisson", name: "Limonata", ingredients: "Citron de Sicile, pétillant · 33cl", price: 4, badges: [], dispo: true },
  { id: "chinotto", type: "boisson", name: "Chinotto", ingredients: "Soda amer italien · 33cl", price: 4, badges: [], dispo: true },
  { id: "sanpe", type: "boisson", name: "Eau pétillante", ingredients: "San Pellegrino · 50cl", price: 3.5, badges: [], dispo: true },
  { id: "vinrouge", type: "boisson", name: "Vin rouge", ingredients: "Côtes-du-Rhône · le verre 12cl", price: 5, badges: [], dispo: true },
];

export const MENU_TYPES = [
  { value: "pizza", label: "Pizzas" },
  { value: "plat", label: "Plats" },
  { value: "entree", label: "Entrées" },
  { value: "side", label: "Accompagnements" },
  { value: "dessert", label: "Desserts" },
  { value: "boisson", label: "Boissons" },
];
/** Les VALUES techniques, indépendantes de la cuisine (validations serveur,
 * import de carte) — seuls les libellés varient (cuisines.ts). */
export const MENU_TYPE_VALUES = [...MENU_TYPES.map((t) => t.value), "supplement"];
/**
 * Les suppléments ne sont jamais des produits vendus seuls : absents de
 * MENU_TYPES (sections vitrine, grille QuickAdd), présents seulement côté admin.
 */
export const SUPPLEMENT_TYPE = { value: "supplement", label: "Suppléments" };
export const ADMIN_MENU_TYPES = [...MENU_TYPES, SUPPLEMENT_TYPE];
export const typeLabel = (t: string) => ADMIN_MENU_TYPES.find((x) => x.value === t)?.label || "Autres";

/** Bloc de config par défaut, fusionné avec les valeurs de la pizzeria. */
export const DEFAULT_CONFIG: Omit<PizzeriaConfig, "id" | "slug"> = {
  cuisine: "pizzeria",
  name: "Bella Napoli",
  tagline: "Vraie napolitaine · feu de bois",
  intro:
    "Pâte maturée 48h, produits du marché, cuisson minute. On t'accueille comme à la maison — viens la chercher quand elle sort du four.",
  address: "14 rue du Marché, Aix-en-Provence",
  phone: "04 42 00 00 00",
  email: "ciao@bellanapoli.fr",
  // Mentions du ticket de caisse : jamais inventées par défaut, c'est au
  // pizzaiolo de les saisir — un SIRET faux sur un ticket est pire qu'absent.
  legalName: "",
  siret: "",
  vatNumber: "",
  meatOrigins: {},
  allergenNotice: "",
  brandColor: null,
  secondaryColor: null,
  accentColor: null,
  heroFrom: null,
  heroMid: null,
  heroTo: null,
  font: null,
  roundness: null,
  logo: null,
  logoLight: null,
  showLogo: true,
  photos: {},
  schedule: DEFAULT_SCHEDULE,
  forceClosed: false,
  locationOverride: null,
  closures: [],
  modes: { emporter: true, place: true, livraison: true },
  deliveryFee: 2.5,
  minOrder: 15,
  deliveryRadius: 3,
  deliveryZones: "Aix centre · Mazarin · La Torse · Sextius",
  payments: { cb: true, applepay: true, especes: true, tickets: false },
  slots: { interval: 15, capacity: 8, lead: 20 },
  reservation: {
    enabled: true,
    seats: 30,
    duration: 90,
    maxParty: 8,
    lead: 60,
    interval: 30,
    services: [
      { name: "Midi", start: "12:00", end: "14:00" },
      { name: "Soir", start: "19:00", end: "22:30" },
    ],
    freeze: 60,
  },
  pages: DEFAULT_PAGES,
  plan: "pro",
  published: true,
  isDemo: false,
  onlinePayment: false,
  stancerConnected: false,
  stancerMode: "test",
  posPrint: false,
  sumupConnected: false,
  instagramConnected: false,
  hasNews: false,
  orderHorizonDays: 3,
  standardEnabled: false,
  standardNumber: null,
  standardVoice: "claire",
  standardInstructions: "",
  standardOrderValidation: false,
  standardSmsRecap: true,
};
