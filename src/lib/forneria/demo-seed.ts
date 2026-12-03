/**
 * Forneria — générateur de données de démonstration (commandes, réservations,
 * avis, actualités) pour les sites `is_demo`. Sert à peupler une vitrine vide
 * avant une capture d'écran : sans commandes, les écrans Commandes, Stats,
 * Clients et Avis n'affichent que des états vides.
 *
 * Module PUR : aucune écriture, aucun accès Supabase, `now` injecté. Il rend un
 * PLAN que la server action insère (actions/demo-data.ts) — testable en vitest
 * comme content-brief.ts.
 *
 * DÉTERMINISME — l'aléatoire vient d'un PRNG à graine dérivée du pizzeriaId,
 * jamais de Math.random() : régénérer un site donne exactement le même jeu, donc
 * des captures reproductibles et un test possible. Même réflexe que le
 * remplissage pseudo-aléatoire des créneaux vitrine (hashInt, availability.ts).
 *
 * Ce que le générateur respecte, et pourquoi (chaque règle vient d'une lecture
 * réelle du dashboard) :
 * - jamais de commande un jour ou une heure de FERMETURE (schedule) — sinon
 *   « Meilleurs jours » affiche du chiffre d'affaires un jour fermé ;
 * - `payment_status` jamais 'pending' ni 'failed' : getOrders() et
 *   getOrdersForInsights() les excluent, la commande serait invisible partout ;
 * - des commandes ACTIVES du jour, sans quoi l'écran Commandes reste vide (il
 *   masque les terminées par défaut) ;
 * - ~6 mois d'historique, pour que les onglets « 8 semaines » et « 6 mois » de
 *   StatsTrend aient une courbe pleine ;
 * - le même téléphone réutilisé fait un client fidèle (customerKey agrège sur le
 *   téléphone normalisé) ;
 * - `items[].id` pointe un VRAI menu_item : c'est le lien du top articles et des
 *   avis par produit ;
 * - `slot_date` est un dateKey `YYYY-M-D` NON zero-paddé (cf. time.ts) — un
 *   zero-padding casse le regroupement par jour et le plan de charge du four.
 *
 * PARE-CRON — /api/cron/emails tourne toutes les 15 min EN PROD et envoie de
 * VRAIS emails. Sans précaution, il écrirait aux adresses inventées ici. Chaque
 * passe est donc neutralisée à la source :
 * - passe 1 (avis commande, created_at > J-5) : toute commande récente porte
 *   déjà une ligne `review` — order_id est UNIQUE, le cron la voit « faite » ;
 * - passes 2, 3 et 4b (avis, rappel et confirmation de réservation) : les
 *   réservations générées n'ont PAS d'email, et les trois requêtes filtrent sur
 *   `.not("email", "is", null)`. Le carnet clients les rattache par téléphone,
 *   rien n'est perdu ;
 * - passe 4a (relance d'avis) : `sent_at` est toujours renseigné ;
 * - passe 5 (confirmation de commande) : `confirmation_sent_at` toujours aussi.
 * Les adresses restent malgré tout des domaines RÉSERVÉS à la fiction
 * (example.com, RFC 2606) et des numéros de la plage ARCEP 06 39 98 XX XX :
 * ces captures partent sur Instagram, aucune ne doit désigner quelqu'un.
 */
import { DOW } from "./defaults";
import { toMin } from "./format";
import { dateKeyInTz, slotInstantUtc } from "./time";
import type { CommentStatus, MenuItem, OrderItem, OrderMode, OrderSource, OrderStatus, WeekSchedule } from "./types";

/** Préfixes de référence : c'est le marquage des lignes générées, et donc le
 * critère de purge. Pas de colonne dédiée — il faudrait une migration sur
 * quatre tables pour une donnée qui ne vit que sur des sites démo. */
export const DEMO_ORDER_REF_PREFIX = "#D";
export const DEMO_RESERVATION_REF_PREFIX = "RD";

export type DemoSeedInput = {
  pizzeriaId: string;
  /** La VRAIE carte du site : les paniers sont tirés dedans. */
  menu: MenuItem[];
  schedule: WeekSchedule;
  timezone: string;
  deliveryFee: number;
  /** Injecté pour rendre les tests déterministes. */
  now: Date;
  /** Nombre de mois d'historique (6 = ce que consomme StatsTrend). */
  months?: number;
};

export type DemoOrder = {
  public_ref: string;
  source: OrderSource;
  client_name: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  address: string | null;
  marketing_consent: boolean | null;
  items: OrderItem[];
  pizza_count: number;
  total: number;
  mode: OrderMode;
  slot_date: string;
  slot_mins: number;
  status: OrderStatus;
  payment_status: "paid" | "unpaid";
  payment_provider: string | null;
  paid_at: string | null;
  /** Toujours renseigné : neutralise la passe 5 du cron emails (rattrapage des
   * confirmations de commande), qui écrirait sinon aux adresses fictives. */
  confirmation_sent_at: string;
  notes: string | null;
  created_at: string;
};

export type DemoReservation = {
  public_ref: string;
  source: "en ligne" | "telephone";
  name: string;
  /** Volontairement ABSENT du type : les trois passes du cron qui écrivent aux
   * clients d'une réservation filtrent sur `.not("email", "is", null)`. Ne pas
   * renseigner l'email est la neutralisation la plus sûre — et le carnet
   * clients rattache la réservation par téléphone de toute façon. */
  phone: string;
  party: number;
  date: string;
  mins: number;
  status: "confirmee" | "annulee";
  notes: string | null;
  /** Posées d'office : ceinture et bretelles avec l'absence d'email. */
  confirmation_sent_at: string;
  reminder_sent_at: string;
  created_at: string;
};

/** Avis rattaché à une commande par son INDEX dans `orders` : l'action ne
 * connaît les vrais `order_id` qu'après insertion. */
export type DemoReview = {
  orderIndex: number;
  email: string;
  token: string;
  /** null = avis sollicité mais sans réponse : la ligne existe (elle bloque la
   * passe 1 du cron) mais n'apparaît pas sur l'écran Avis, qui filtre sur
   * submitted_at. Aucun agrégat de note n'en tient compte non plus. */
  rating: number | null;
  comment: string | null;
  comment_status: CommentStatus;
  /** menu_item.id notés dans l'avis (1 à 2) — alimente menu_item.rating. */
  itemIds: string[];
  /** Toujours renseigné : neutralise la passe 4a (relance des avis non envoyés). */
  sent_at: string;
  submitted_at: string | null;
  created_at: string;
};

export type DemoNews = {
  source: "manual";
  title: string;
  body: string;
  published: boolean;
  posted_at: string;
};

export type DemoSeedPlan = {
  orders: DemoOrder[];
  reservations: DemoReservation[];
  reviews: DemoReview[];
  news: DemoNews[];
};

/* --------------------------------------------------------------- aléatoire */

/** Hash 32 bits d'une chaîne (FNV-1a) — graine du PRNG. */
function seedFrom(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 : générateur à état, court et suffisant pour de la donnée fictive. */
function makeRng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(rng: () => number, list: T[]): T => list[Math.floor(rng() * list.length)];
const intBetween = (rng: () => number, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const round2 = (n: number) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------- identités */

const FIRST_NAMES = [
  "Julien", "Camille", "Marc", "Sophie", "Antoine", "Léa", "Nicolas", "Chloé", "Thomas", "Manon",
  "Guillaume", "Émilie", "Vincent", "Sarah", "Alexandre", "Julie", "Romain", "Claire", "Maxime", "Laura",
  "Pierre", "Amandine", "Hugo", "Marine", "Damien", "Céline", "Fabien", "Anaïs", "Olivier", "Pauline",
];

const LAST_NAMES = [
  "Martin", "Bernard", "Dubois", "Robert", "Petit", "Durand", "Leroy", "Moreau", "Simon", "Laurent",
  "Michel", "Garcia", "Roux", "Fournier", "Girard", "Bonnet", "Lambert", "Fontaine", "Rousseau", "Blanc",
];

const STREETS = [
  "rue des Cordeliers", "avenue des Belges", "cours Mirabeau", "rue Espariat", "boulevard Carnot",
  "rue Portalis", "place des Prêcheurs", "rue Granet", "avenue Victor-Hugo", "rue Mignet",
];

const ORDER_NOTES = [
  "Bien cuite s'il vous plaît",
  "Sans oignons",
  "Sonner à l'interphone, 2e étage",
  "Pas de piment pour la petite",
  "Je passe un peu plus tard, vers 20h15",
  "Coupée en 8 parts",
];

const RESERVATION_NOTES = ["Table près de la fenêtre si possible", "Anniversaire", "Une chaise haute merci", "Allergie aux fruits de mer"];

const REVIEW_COMMENTS = [
  "Pâte parfaite, on reviendra !",
  "Toujours au top, la meilleure du quartier.",
  "Très bon accueil et pizza excellente.",
  "Cuisson impeccable, produits frais, rien à dire.",
  "Un régal comme d'habitude.",
  "Bonne pizza mais un peu d'attente au retrait.",
  "Excellente Diavola, juste ce qu'il faut de piquant.",
  "Service rapide et sympa, on recommande.",
  "La truffe vaut vraiment le détour.",
  "Correct sans plus ce soir, la pâte était un peu épaisse.",
];

type Identity = { firstName: string; lastName: string; phone: string; email: string; address: string };

/**
 * Pool d'identités stables. Une même identité réapparaît sur plusieurs
 * commandes : c'est ce qui crée les clients fidèles du carnet (l'agrégation se
 * fait sur le téléphone normalisé). Les combinaisons prénom × nom sont
 * parcourues en base 30/20, donc 600 identités distinctes sans collision et
 * sans boucle de rejet.
 */
function buildIdentities(rng: () => number, count: number): Identity[] {
  const out: Identity[] = [];
  const max = Math.min(count, FIRST_NAMES.length * LAST_NAMES.length);
  for (let i = 0; i < max; i++) {
    const firstName = FIRST_NAMES[i % FIRST_NAMES.length];
    const lastName = LAST_NAMES[Math.floor(i / FIRST_NAMES.length) % LAST_NAMES.length];
    // Téléphone FR à 10 chiffres — clé d'identité du carnet clients. Plage
    // 06 39 98 XX XX : numéros réservés à la fiction par l'ARCEP, jamais
    // attribués. Une capture publique ne doit désigner aucun vrai abonné.
    const phone = `063998${String(intBetween(rng, 0, 9999)).padStart(4, "0")}`;
    const slug = `${firstName}.${lastName}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z.]/g, "");
    out.push({
      firstName,
      lastName,
      phone,
      // example.com : domaine réservé par la RFC 2606, aucune boîte réelle.
      email: `${slug}@example.com`,
      address: `${intBetween(rng, 1, 90)} ${pick(rng, STREETS)}`,
    });
  }
  return out;
}

/* ----------------------------------------------------------------- carte */

type Priced = { item: MenuItem; size?: string; price: number };

/** Prix et libellé de taille d'un article : une carte à tailles (sizes non vide)
 * en tire une au hasard, une carte à prix unique garde `price`. */
function priceOf(rng: () => number, item: MenuItem): Priced {
  const sizes = item.sizes ?? [];
  if (sizes.length) {
    const s = pick(rng, sizes);
    return { item, size: s.label, price: Number(s.price) };
  }
  return { item, price: Number(item.price) };
}

type MenuPools = { mains: MenuItem[]; sides: MenuItem[]; desserts: MenuItem[]; drinks: MenuItem[]; supplements: MenuItem[] };

function poolsOf(menu: MenuItem[]): MenuPools {
  const avail = menu.filter((m) => m.dispo !== false);
  const byType = (t: string) => avail.filter((m) => m.type === t);
  return {
    // « plat » couvre les cuisines non-pizza (le type reste "pizza" sur les
    // démos verticales, mais un site réel peut avoir les deux).
    mains: [...byType("pizza"), ...byType("plat")],
    sides: [...byType("side"), ...byType("entree")],
    desserts: byType("dessert"),
    drinks: byType("boisson"),
    supplements: byType("supplement"),
  };
}

/**
 * Panier d'une commande. Les premiers articles de la carte sortent plus souvent
 * (tirage biaisé vers le début) : le pizzaiolo range ses best-sellers en tête,
 * et « Top articles » devient lisible au lieu d'être plat.
 */
function buildItems(rng: () => number, pools: MenuPools): { items: OrderItem[]; pizzaCount: number; subtotal: number } {
  const items: OrderItem[] = [];
  let pizzaCount = 0;
  let subtotal = 0;

  const biased = (list: MenuItem[]): MenuItem => {
    // rng² ramène le tirage vers l'index 0 — les premiers de la carte dominent.
    const r = rng() * rng();
    return list[Math.floor(r * list.length)];
  };

  const mainCount = pools.mains.length ? intBetween(rng, 1, 3) : 0;
  for (let i = 0; i < mainCount; i++) {
    const priced = priceOf(rng, biased(pools.mains));
    const qty = rng() < 0.18 ? 2 : 1;
    // Supplément occasionnel — UN seul tirage : piocher l'id et le nom
    // séparément donnerait l'identifiant d'un supplément avec le libellé d'un
    // autre. Son prix entre dans unit_price (convention de createOrder : le
    // prix de ligne est toujours tout compris).
    const sup = pools.supplements.length && rng() < 0.22 ? pick(rng, pools.supplements) : null;
    const sups = sup ? [{ id: sup.id, name: sup.name, price: Number(sup.price) }] : undefined;
    const unit = round2(priced.price + (sups ? sups.reduce((s, x) => s + x.price, 0) : 0));
    items.push({
      id: priced.item.id,
      name: priced.item.name,
      qty,
      ...(priced.size ? { size: priced.size } : {}),
      unit_price: unit,
      ...(sups ? { supplements: sups } : {}),
    });
    pizzaCount += qty;
    subtotal += unit * qty;
  }

  // Ligne « Et avec ça ? » : SEULE source de la carte Ventes additionnelles.
  if (rng() < 0.3) {
    const extras = [...pools.sides, ...pools.desserts, ...pools.drinks];
    if (extras.length) {
      const priced = priceOf(rng, pick(rng, extras));
      items.push({
        id: priced.item.id,
        name: priced.item.name,
        qty: 1,
        ...(priced.size ? { size: priced.size } : {}),
        unit_price: round2(priced.price),
        upsell: true,
      });
      subtotal += priced.price;
    }
  }

  // Boisson « spontanée » (hors upsell) : panier plus réaliste.
  if (pools.drinks.length && rng() < 0.35) {
    const priced = priceOf(rng, pick(rng, pools.drinks));
    items.push({ id: priced.item.id, name: priced.item.name, qty: 1, unit_price: round2(priced.price) });
    subtotal += priced.price;
  }

  // Fusion des lignes identiques : le panier vitrine additionne les quantités
  // (deux clics sur la même pizza font « ×2 »), et deux lignes « Diavola ×1 »
  // côte à côte sur une carte de commande sauteraient aux yeux sur une capture.
  const merged: OrderItem[] = [];
  for (const line of items) {
    const key = (it: OrderItem) =>
      `${it.id}|${it.size ?? ""}|${(it.supplements ?? []).map((sp) => sp.id).join(",")}|${it.upsell ? "u" : ""}`;
    const existing = merged.find((m) => key(m) === key(line));
    if (existing) existing.qty += line.qty;
    else merged.push(line);
  }

  return { items: merged, pizzaCount, subtotal: round2(subtotal) };
}

/* -------------------------------------------------------------- créneaux */

type Service = { startMins: number; endMins: number };

/** Services ouverts d'un jour donné (dateKey), depuis le schedule. */
function servicesFor(schedule: WeekSchedule, dateKey: string): Service[] {
  const dow = dowOf(dateKey);
  const day = schedule?.[DOW[dow]];
  if (!day || day.closed) return [];
  return (day.slots || [])
    .map(([from, to]) => ({ startMins: toMin(from), endMins: toMin(to) }))
    .filter((s) => Number.isFinite(s.startMins) && Number.isFinite(s.endMins) && s.endMins > s.startMins);
}

/** Jour de la semaine (0 = dimanche) d'un dateKey `YYYY-M-D`, sans parse ambigu. */
function dowOf(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Créneau tiré dans un service, aligné sur 15 min (le pas des créneaux). */
function slotIn(rng: () => number, service: Service): number {
  const steps = Math.max(1, Math.floor((service.endMins - service.startMins) / 15));
  return service.startMins + intBetween(rng, 0, steps - 1) * 15;
}

/**
 * Créneau tiré vers le MILIEU du service : moyenne de deux tirages uniformes,
 * soit une distribution triangulaire. Un service ne se remplit pas à plat — il
 * a un coup de feu, et c'est justement ce que la charge du four doit montrer.
 * Un tirage uniforme étale les commandes sur vingt-six créneaux et laisse le
 * four à 1/8 partout, ce qui ne raconte rien.
 */
function slotInPeak(rng: () => number, service: Service, from = service.startMins): number {
  const span = service.endMins - from;
  if (span <= 15) return from;
  const steps = Math.max(1, Math.floor(span / 15));
  const draw = () => intBetween(rng, 0, steps - 1);
  return from + Math.round((draw() + draw()) / 2) * 15;
}

/** dateKey `YYYY-M-D` du jour décalé de `offset` jours par rapport à `now`. */
function dateKeyOffset(now: Date, offset: number, timezone: string): string {
  return dateKeyInTz(new Date(now.getTime() + offset * 86400000), timezone);
}

/* -------------------------------------------------------------- canaux */

/**
 * Canal de prise de commande. Répartition voulue : la moitié en ligne, un quart
 * en salle, un huitième au téléphone et un huitième au comptoir.
 */
function pickSource(rng: () => number): OrderSource {
  const r = rng();
  if (r < 0.5) return "ligne";
  if (r < 0.75) return "salle";
  if (r < 0.875) return "tel";
  return "comptoir";
}

/**
 * Mode DÉRIVÉ du canal, jamais tiré indépendamment : une commande prise à table
 * ne part pas en livraison, et un client au comptoir ne se fait pas livrer. Le
 * donut « Répartition des retraits » suit donc mécaniquement les canaux — un
 * quart de commandes en salle donne un quart de « sur place », ce qui est le
 * comportement d'une pizzeria qui a une salle.
 */
function modeForSource(rng: () => number, source: OrderSource): OrderMode {
  if (source === "salle") return "salle";
  // Au comptoir on emporte, sauf le client qui finit par s'installer.
  if (source === "comptoir") return rng() < 0.85 ? "emporter" : "salle";
  // En ligne et au téléphone : retrait ou livraison.
  const livraison = source === "ligne" ? 0.4 : 0.45;
  return rng() < livraison ? "livraison" : "emporter";
}

/* ----------------------------------------------------------- générateur */

/**
 * Nombre de commandes d'un service. Vendredi et samedi soir pèsent le double du
 * reste, et l'activité croît doucement dans le temps (`growth` de 0 à 1, du plus
 * ancien au plus récent) : une courbe qui monte raconte mieux l'outil qu'un plat.
 *
 * Calibrage : ~1 000 commandes et ~34 000 € sur six mois. C'est le volume du
 * CANAL FORNERIA (en ligne + saisies au comptoir), pas celui du restaurant
 * entier — un resto qui vient de se digitaliser fait quelques commandes par
 * service, pas quarante. Un chiffre trop gros décrédibiliserait la capture.
 */
function ordersForService(rng: () => number, dow: number, isEvening: boolean, growth: number): number {
  const weekendEvening = isEvening && (dow === 5 || dow === 6);
  const base = weekendEvening ? 7 : isEvening ? 4 : 2;
  const scaled = base * (0.72 + 0.45 * growth);
  return Math.max(1, Math.round(scaled + (rng() - 0.5) * 2.5));
}

export function buildDemoSeed(input: DemoSeedInput): DemoSeedPlan {
  const { pizzeriaId, menu, schedule, timezone, deliveryFee, now } = input;
  const months = input.months ?? 6;
  const rng = makeRng(seedFrom(pizzeriaId));
  const pools = poolsOf(menu);
  // Trois strates de clientèle, parce qu'un carnet où TOUT le monde est fidèle
  // ne ressemble à rien : une poignée d'habitués (le Top clients), un noyau de
  // réguliers, et une longue traîne de gens venus une ou deux fois.
  const identities = buildIdentities(rng, 320);
  const regulars = identities.slice(0, 12);
  const occasionals = identities.slice(12, 52);
  const oneShots = identities.slice(52);

  const orders: DemoOrder[] = [];
  const todayKey = dateKeyInTz(now, timezone);
  // ~6 mois : on remonte de 30 jours par mois, la borne exacte importe peu
  // (l'onglet « 6 mois » compte des mois calendaires).
  const totalDays = months * 30;
  let ref = 1;

  const nextRef = () => `${DEMO_ORDER_REF_PREFIX}${1000 + ref++}`;

  const pickIdentity = (): Identity => {
    const r = rng();
    if (r < 0.3) return pick(rng, regulars);
    if (r < 0.55) return pick(rng, occasionals);
    return pick(rng, oneShots);
  };

  for (let offset = -totalDays; offset <= 0; offset++) {
    const dateKey = dateKeyOffset(now, offset, timezone);
    const services = servicesFor(schedule, dateKey);
    if (!services.length) continue; // jour de fermeture : rien, jamais.
    const dow = dowOf(dateKey);
    const growth = (offset + totalDays) / totalDays;
    const isToday = dateKey === todayKey;

    for (const service of services) {
      const isEvening = service.startMins >= 16 * 60;
      const count = ordersForService(rng, dow, isEvening, growth);
      for (let i = 0; i < count; i++) {
        const { items, pizzaCount, subtotal } = buildItems(rng, pools);
        if (!items.length) continue;
        const identity = pickIdentity();
        const slotMins = slotIn(rng, service);
        const instant = slotInstantUtc(dateKey, slotMins, timezone);
        if (!instant) continue;

        // Aujourd'hui : on ne garde que le passé de la journée pour
        // l'historique ; les créneaux à venir alimentent le bloc « actives »
        // généré plus bas.
        if (isToday && instant.getTime() > now.getTime()) continue;

        const source = pickSource(rng);
        const mode = modeForSource(rng, source);
        // Le paiement en ligne suit le canal : une commande téléphonée se règle
        // au retrait. Jamais 'pending'/'failed' — invisibles du dashboard.
        const paidOnline = source === "ligne" && rng() < 0.75;
        const cancelled = rng() < 0.03;
        // La commande est passée un peu avant le créneau (le client anticipe),
        // mais JAMAIS avant l'ouverture du service : created_at pilote le graphe
        // « 7 derniers jours », « Meilleurs jours » et l'heure de pointe du
        // carnet clients. Un débordement ferait apparaître du chiffre d'affaires
        // un jour de fermeture — juste à côté d'une fiche horaires qui affiche
        // « Fermé ».
        // Plancher : l'ouverture du PREMIER service du jour, pas celle du
        // service en cours — « je commande à 14h pour ce soir » est banal, et
        // borner au service courant tasserait toutes les commandes sur son
        // heure d'ouverture (faux pic à 18h30 dans l'heure de pointe).
        const dayStart = slotInstantUtc(dateKey, services[0].startMins, timezone);
        const earliest = dayStart ? dayStart.getTime() : instant.getTime();
        const createdAt = new Date(Math.max(earliest, instant.getTime() - intBetween(rng, 20, 240) * 60000));
        const total = round2(subtotal + (mode === "livraison" ? deliveryFee : 0));

        orders.push({
          public_ref: nextRef(),
          source,
          client_name: `${identity.firstName} ${identity.lastName}`,
          first_name: identity.firstName,
          last_name: identity.lastName,
          phone: identity.phone,
          email: identity.email,
          address: mode === "livraison" ? identity.address : null,
          // Trois états : true/false = choix explicite, null = commande d'avant
          // la case de consentement (le carnet l'affiche « Inconnu »).
          marketing_consent: rng() < 0.12 ? null : rng() < 0.55,
          items,
          pizza_count: pizzaCount,
          total,
          mode,
          slot_date: dateKey,
          slot_mins: slotMins,
          status: cancelled ? "annulee" : "remise",
          payment_status: paidOnline ? "paid" : "unpaid",
          payment_provider: paidOnline ? "stancer" : null,
          paid_at: paidOnline ? createdAt.toISOString() : null,
          confirmation_sent_at: createdAt.toISOString(),
          notes: rng() < 0.12 ? pick(rng, ORDER_NOTES) : null,
          created_at: createdAt.toISOString(),
        });
      }
    }
  }

  // ----- Carnet À VENIR : le service en cours et les trois jours suivants ----
  //
  // Deux raisons de ne pas s'arrêter à l'historique :
  // 1. l'écran Commandes masque les terminées par défaut — sans commande
  //    active, il est vide ;
  // 2. le plan de charge du four affiche J → J+3. Ne remplir que le jour même
  //    laisse trois onglets déserts, et un four à 1/8 partout ne montre rien.
  //
  // Le volume décroît avec l'échéance (on commande surtout pour aujourd'hui ou
  // demain), et les créneaux sont tirés vers le milieu du service : c'est le
  // coup de feu qui doit saturer, pas la moyenne.
  const nowMins = minutesOfDay(now, timezone);
  // Dernier instant d'ouverture passé : sert de date de prise de commande quand
  // le jour courant est fermé (le client a commandé samedi soir pour mardi).
  let lastOpenInstant = now.getTime();
  for (let offset = 0; offset >= -8; offset--) {
    const key = dateKeyOffset(now, offset, timezone);
    const services = servicesFor(schedule, key);
    if (!services.length) continue;
    const end = services[services.length - 1].endMins;
    const instant = slotInstantUtc(key, end, timezone);
    if (instant && instant.getTime() <= now.getTime()) {
      lastOpenInstant = instant.getTime();
      break;
    }
  }

  // Le jour même, les commandes du service en cours sont déjà prises en main
  // (acceptées, au four, prêtes) ; celles des jours suivants ne peuvent
  // qu'attendre d'être acceptées.
  const todayStatuses: OrderStatus[] = ["en-cours", "prete", "en-cours", "nouvelle", "en-cours", "prete", "nouvelle"];
  // Dégressif : le gros du carnet est pour le jour même et le lendemain.
  const UPCOMING_BY_OFFSET = [14, 11, 6, 3];

  for (let offset = 0; offset < UPCOMING_BY_OFFSET.length; offset++) {
    const dateKey = dateKeyOffset(now, offset, timezone);
    const isToday = offset === 0;
    // Le jour même : seuls les créneaux encore devant nous, avec le délai de
    // préparation. Les autres jours : tout le service.
    const services = servicesFor(schedule, dateKey).filter((s) => !isToday || s.endMins > nowMins + 20);
    if (!services.length) continue;

    for (let i = 0; i < UPCOMING_BY_OFFSET[offset]; i++) {
      const service = pick(rng, services);
      const from = isToday ? Math.max(service.startMins, Math.ceil((nowMins + 20) / 15) * 15) : service.startMins;
      if (from >= service.endMins) continue;
      const slotMins = slotInPeak(rng, service, from);
      const { items, pizzaCount, subtotal } = buildItems(rng, pools);
      if (!items.length) continue;
      const identity = pickIdentity();
      // Canal restreint pour une commande à retirer PLUS TARD : on ne réserve
      // pas un couvert en salle par une commande, et le comptoir sert à passer
      // commande pour le soir. La répartition d'ensemble reste celle des
      // canaux (pickSource) puisque l'historique fait l'écrasante majorité du
      // volume — ces quelques dizaines de lignes ne la déplacent pas.
      const source: OrderSource = rng() < 0.8 ? "ligne" : rng() < 0.6 ? "tel" : "comptoir";
      const mode = modeForSource(rng, source);
      const paidOnline = source === "ligne" && rng() < 0.7;
      // Prise de commande : à l'instant pour aujourd'hui, sinon pendant le
      // dernier service ouvert — jamais un jour de fermeture, sans quoi le
      // graphe des ventes facturerait un lundi.
      const createdAt = isToday
        ? new Date(now.getTime() - intBetween(rng, 2, 40) * 60000)
        : new Date(lastOpenInstant - intBetween(rng, 5, 180) * 60000);

      orders.push({
        public_ref: nextRef(),
        source,
        client_name: `${identity.firstName} ${identity.lastName}`,
        first_name: identity.firstName,
        last_name: identity.lastName,
        phone: identity.phone,
        email: identity.email,
        address: mode === "livraison" ? identity.address : null,
        marketing_consent: rng() < 0.6,
        items,
        pizza_count: pizzaCount,
        total: round2(subtotal + (mode === "livraison" ? deliveryFee : 0)),
        mode,
        slot_date: dateKey,
        slot_mins: slotMins,
        status: isToday ? todayStatuses[i % todayStatuses.length] : "nouvelle",
        payment_status: paidOnline ? "paid" : "unpaid",
        payment_provider: paidOnline ? "stancer" : null,
        paid_at: paidOnline ? createdAt.toISOString() : null,
        confirmation_sent_at: createdAt.toISOString(),
        notes: rng() < 0.2 ? pick(rng, ORDER_NOTES) : null,
        created_at: createdAt.toISOString(),
      });
    }
  }

  /* ------------------------------------------------------- réservations */

  const reservations: DemoReservation[] = [];
  let resRef = 1;
  // Fenêtre volontairement plus courte que celle des commandes : le carnet de
  // réservation d'un resto se regarde sur quelques semaines, pas sur six mois.
  for (let offset = -75; offset <= 10; offset++) {
    const dateKey = dateKeyOffset(now, offset, timezone);
    const services = servicesFor(schedule, dateKey);
    if (!services.length) continue;
    if (rng() > 0.7) continue; // pas de réservation tous les jours
    const count = intBetween(rng, 1, 4);
    for (let i = 0; i < count; i++) {
      const service = pick(rng, services);
      const identity = pickIdentity();
      const mins = slotIn(rng, service);
      const instant = slotInstantUtc(dateKey, mins, timezone);
      // Créée 1 à 5 jours avant le repas, mais JAMAIS dans le futur : une résa
      // à J+10 aurait sinon une date de prise de commande postérieure à
      // aujourd'hui, et remonterait en tête d'une liste triée par created_at.
      const bookedAt = (instant?.getTime() ?? now.getTime()) - intBetween(rng, 1, 5) * 86400000;
      const createdAt = new Date(Math.min(bookedAt, now.getTime() - intBetween(rng, 1, 72) * 3600000));
      reservations.push({
        public_ref: `${DEMO_RESERVATION_REF_PREFIX}${1000 + resRef++}`,
        source: rng() < 0.6 ? "en ligne" : "telephone",
        name: `${identity.firstName} ${identity.lastName}`,
        phone: identity.phone,
        party: intBetween(rng, 2, 6),
        date: dateKey,
        mins,
        status: rng() < 0.08 ? "annulee" : "confirmee",
        notes: rng() < 0.25 ? pick(rng, RESERVATION_NOTES) : null,
        confirmation_sent_at: createdAt.toISOString(),
        reminder_sent_at: createdAt.toISOString(),
        created_at: createdAt.toISOString(),
      });
    }
  }

  /* --------------------------------------------------------------- avis */

  // Deux populations d'avis, pour deux raisons distinctes.
  //
  // 1. VITRINE — une trentaine d'avis SOUMIS sur des commandes passées : c'est
  //    ce que montrent l'écran Avis, la note moyenne du site (trigger
  //    review_pizzeria_rating) et les étoiles de la carte (review_item_rating).
  //    On n'écrit jamais pizzeria.rating ni menu_item.rating à la main.
  //
  // 2. PARE-CRON — toute commande de la fenêtre que balaie la passe 1
  //    (created_at > J-5, email + créneau, non annulée, paiement abouti) DOIT
  //    porter une ligne review, sinon le cron enverra un vrai email à une
  //    adresse inventée. Ces avis-là restent non soumis : ils n'apparaissent
  //    nulle part à l'écran, ils ne servent qu'à occuper la contrainte UNIQUE
  //    sur order_id. Marge à 7 jours plutôt que 5, pour couvrir un peuplement
  //    fait juste avant un passage du cron.
  const reviews: DemoReview[] = [];
  const covered = new Set<number>();
  const tokenFor = (index: number) => `demo-${pizzeriaId.slice(0, 8)}-${index}-${Math.floor(rng() * 1e9).toString(36)}`;

  const eligible = orders
    .map((o, index) => ({ o, index }))
    .filter(({ o }) => o.status === "remise" && o.items.some((it) => it.id));

  const reviewTarget = Math.min(35, eligible.length);
  const step = Math.max(1, Math.floor(eligible.length / Math.max(1, reviewTarget)));
  for (let i = 0, taken = 0; i < eligible.length && taken < reviewTarget; i += step) {
    const { o, index } = eligible[i];
    const submitted = new Date(new Date(o.created_at).getTime() + intBetween(rng, 2, 48) * 3600000);
    if (submitted.getTime() > now.getTime()) continue;
    // Notes majoritairement hautes, avec quelques 3 : une moyenne de 5,0 pile
    // sonnerait faux sur une capture.
    const rating = rng() < 0.72 ? 5 : rng() < 0.8 ? 4 : 3;
    reviews.push({
      orderIndex: index,
      email: o.email,
      token: tokenFor(index),
      rating,
      comment: rng() < 0.75 ? pick(rng, REVIEW_COMMENTS) : null,
      // Les trois premiers restent à modérer : la tuile « commentaires en
      // attente » de l'écran Avis a alors un compteur à montrer.
      comment_status: taken < 3 ? "pending" : "approved",
      // Dédupliqué : review_item est UNIQUE(review_id, menu_item_id), et un
      // panier peut porter deux lignes du même article (l'une nature, l'autre
      // avec supplément) — l'insert échouerait sur la contrainte.
      itemIds: [...new Set(o.items.map((it) => it.id).filter((id): id is string => !!id))].slice(0, 2),
      sent_at: new Date(new Date(o.created_at).getTime() + 2 * 3600000).toISOString(),
      submitted_at: submitted.toISOString(),
      created_at: o.created_at,
    });
    covered.add(index);
    taken++;
  }

  const cronWindowStart = now.getTime() - 7 * 86400000;
  orders.forEach((o, index) => {
    if (covered.has(index)) return;
    // Mêmes filtres que la passe 1 du cron, en plus large.
    if (o.status === "annulee") return;
    if (new Date(o.created_at).getTime() <= cronWindowStart) return;
    reviews.push({
      orderIndex: index,
      email: o.email,
      token: tokenFor(index),
      rating: null,
      comment: null,
      comment_status: "pending",
      itemIds: [],
      sent_at: new Date(new Date(o.created_at).getTime() + 2 * 3600000).toISOString(),
      submitted_at: null,
      created_at: o.created_at,
    });
    covered.add(index);
  });

  /* --------------------------------------------------------- actualités */

  const news: DemoNews[] = [
    {
      source: "manual",
      title: "Nouvelle pizza du moment",
      body: "On a sorti une nouvelle recette cette semaine — passez la goûter avant qu'elle ne quitte l'ardoise.",
      published: true,
      posted_at: new Date(now.getTime() - 3 * 86400000).toISOString(),
    },
    {
      source: "manual",
      title: "Commande en ligne : c'est ouvert",
      body: "Vous pouvez maintenant commander directement depuis le site et choisir votre créneau de retrait.",
      published: true,
      posted_at: new Date(now.getTime() - 12 * 86400000).toISOString(),
    },
    {
      source: "manual",
      title: "Fermeture exceptionnelle lundi",
      body: "On profite du lundi pour refaire le plein de farine et de mozzarella. Retour mardi midi.",
      published: true,
      posted_at: new Date(now.getTime() - 26 * 86400000).toISOString(),
    },
  ];

  return { orders, reservations, reviews, news };
}

/** Minutes depuis minuit dans le fuseau donné (miroir local de minutesInTz,
 * gardé ici pour ne pas élargir la surface d'import de time.ts). */
function minutesOfDay(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour12: false, hour: "numeric", minute: "numeric" }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  return (get("hour") % 24) * 60 + get("minute");
}
