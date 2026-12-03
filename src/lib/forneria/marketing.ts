/**
 * Forneria — constantes marketing partagées (landing, simulateur, pages
 * verticales /burger /tacos /asiatique /healthy).
 * Module pur, sans "use client" : les pages server importent FAQ et
 * LANDING_COPY pour metadata + JSON-LD — impossible depuis Landing.tsx, dont
 * les exports deviennent des références client côté serveur.
 */
import type { Metadata } from "next";
import type { Cuisine } from "./cuisines";
import { STANCER_FEE_LABEL } from "./stancer-fees";
import type { PublicTestimonial } from "./testimonials";

/** Prise de rendez-vous avec Pierre (Google Agenda, créneaux de 15 min). */
export const BOOKING_URL = "https://calendar.app.google/yUYnL4e1XfLkbhyp8";

/** Adresse de contact directe (section Contact de la landing). */
export const CONTACT_EMAIL = "pierre@forneria.fr";

/** Questions/réponses de la section FAQ de la landing (et du JSON-LD FAQPage). */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "Mes clients commandent par téléphone depuis toujours, pourquoi changer ?",
    a: "Rien ne change pour eux : le téléphone continue, et tes habitués gardent leurs habitudes. Simplement, chaque commande qui passe en ligne passe devant les suppléments, les boissons et les desserts — que personne n'a le temps de proposer au téléphone — et enrichit ton fichier client au passage. L'un n'empêche pas l'autre : Forneria vient en plus, pas en remplacement.",
  },
  {
    q: "Y a-t-il un engagement ?",
    a: "Non. C'est un abonnement mensuel sans engagement, résiliable à tout moment. Et les 14 premiers jours sont gratuits.",
  },
  {
    q: "Prenez-vous une commission sur mes commandes ?",
    a: `Jamais : Forneria prend 0 % — tu gardes 100 % de ton chiffre et l'argent va directement sur ton compte via Stancer, Forneria ne touche jamais à l'argent. Seuls les frais bancaires de Stancer s'appliquent sur le paiement en ligne : ${STANCER_FEE_LABEL} par transaction, l'un des tarifs les plus bas du marché (à titre de comparaison, Stripe prend plus du double). Aucun frais sur les commandes payées sur place.`,
  },
  {
    q: "Puis-je utiliser mon propre nom de domaine ?",
    a: "Oui, le domaine personnalisé est inclus dans l'abonnement, certificat SSL compris.",
  },
  {
    q: "Faut-il des compétences techniques ?",
    a: "Non. Tout se configure depuis le tableau de bord, sans une ligne de code. Si tu sais utiliser un smartphone, tu sais gérer ton site.",
  },
  {
    q: "Combien de temps pour être en ligne ?",
    a: "Un après-midi, souvent moins. Tu importes ta carte (une photo suffit, l'IA la lit), tu ajustes horaires et couleurs, et ton site est en ligne. Pas de prestataire à attendre, pas d'allers-retours — et le jour où tu changes un prix, c'est toi qui le fais, en 30 secondes.",
  },
  {
    q: "Comment fonctionne le paiement en ligne ?",
    a: `Tu ouvres ton propre compte chez Stancer, le prestataire de paiement : pièce d'identité, KBIS et RIB, puis quelques jours de validation de leur côté. Ensuite tu colles tes clés dans Forneria, et c'est parti : tes clients paient par carte au moment de la commande et les fonds arrivent directement chez toi. En attendant, ils commandent et paient sur place. Côté frais : 0 % pour Forneria, ${STANCER_FEE_LABEL} par transaction pour Stancer — parmi les moins chers du marché.`,
  },
  {
    q: "Est-ce que ça s'intègre à ma caisse ?",
    a: "L'impression automatique des tickets (Star CloudPRNT) et l'écran cuisine sont disponibles dès aujourd'hui. La connexion directe à la caisse SumUp POS Pro est en cours de finalisation.",
  },
  {
    q: "Que comprennent les 79 € par mois ?",
    a: "Tout : le site, la commande et le paiement en ligne, la réservation de table, l'écran cuisine, l'impression des tickets, les photos par IA et le domaine personnalisé. Il n'y a qu'une formule, pas d'options cachées ni de paliers.",
  },
];

/* ------------------------------------------------------- landings verticales */

/** Slug d'URL des landings par verticale (la home reste la landing pizzeria). */
export const LANDING_SLUGS: Record<Exclude<Cuisine, "pizzeria">, string> = {
  burger: "burger",
  tacos: "tacos",
  asiatique: "asiatique",
  sain: "healthy",
};

/**
 * Les cinq pages de vente : la home (pizzeria) et les verticales. Elles
 * affichent les derniers articles du blog, il faut donc les revalider quand
 * un article change — voir revalidateBlog() et le cron blog-publish.
 */
export const LANDING_PATHS = ["/", ...Object.values(LANDING_SLUGS).map((slug) => `/${slug}`)];

/**
 * Copy de la landing propre à chaque verticale. Tout ce qui est dérivable de
 * vocab()/CUISINE_META (workload, items, place…) reste dérivé dans Landing.tsx ;
 * ce record ne porte que les textes et données de mockup spécifiques.
 * Invariant : l'entrée `pizzeria` reproduit bit-à-bit la landing historique.
 */
export type LandingCopy = {
  metaTitle: string;
  metaDescription: string;
  /** Description du JSON-LD SoftwareApplication. */
  jsonLdDescription: string;
  heroEyebrow: string;
  heroH1: [string, string];
  /** Mockup du hero : commande de base + suggestions cochables. */
  upsellBase: { label: string; price: number };
  upsellItems: { key: string; cat: string; label: string; price: number }[];
  /** Les 2 lignes du comparatif téléphone/en ligne qui nomment le produit. */
  compareErrorRow: string;
  compareCapacityRow: string;
  featuresTitle: string;
  featureWorkloadText: string;
  featureVitrineText: string;
  featureAiPhotoText: string;
  pricingAiPhotoLabel: string;
  /** Mockup écran cuisine. */
  kdsOrders: { id: string; name: string; detail: string }[];
  stationSlots: { t: string; booked: number }[];
  stationCap: number;
  capacityNote: string;
  /** Mockup vitrine (aperçu navigateur). */
  vitrine: { domain: string; category: string; items: { name: string; price: string }[] };
  /** Mockup carnet clients. */
  clientFavorites: [string, string, string, string];
  favoriteLabel: string;
  /** Zooms. */
  spotCuisineText: string;
  spotCuisineBullet: string;
  spotClientsText: string;
  spotClientsBullet: string;
  aiSpotTitle: string;
  aiSpotText: string;
  aiSpotCaption: string;
  aiAltBefore: string;
  aiAltAfter: string;
  /** Avant/après de la section Photos IA — null tant que les visuels de la
   *  cuisine n'existent pas : le zoom est alors masqué sur cette verticale. */
  aiAssets: { before: string; after: string } | null;
  aboutTitle: string;
  aboutQuote: string;
  finalCtaEyebrow: string;
  /** Vitrine de démo liée (CTA « Voir une démo »). */
  demoName: string;
  demoSlug: string;
  simulator: { avgTicket: number; ordersLabel: string; daysLabel: string; daysUnit: string };
  /** Repli tant qu'aucun témoignage CRM n'est activé pour cette cuisine —
   *  avis d'exemple, remplacés dès qu'un vrai retour existe. */
  fallbackTestimonials: PublicTestimonial[];
};

const SIM_EVENING = { ordersLabel: "Commandes par soir d'ouverture", daysLabel: "Soirs d'ouverture par mois", daysUnit: "soirs d'ouverture" };

export const LANDING_COPY: Record<Cuisine, LandingCopy> = {
  pizzeria: {
    metaTitle: "Commande en ligne pour pizzeria, 0 % commission — Forneria",
    metaDescription:
      "Au téléphone, personne ne vend le tiramisu. En ligne, desserts et boissons sont proposés à chaque commande : +15 % de panier en moyenne. Commande, paiement, click & collect, réservation, écran cuisine — et ton site internet de pizzeria déjà fait. 79 € HT/mois, 14 jours d'essai, sans engagement.",
    jsonLdDescription:
      "Commande en ligne, click & collect, paiement, réservation de table et site internet pour pizzeria — sans commission sur les commandes.",
    heroEyebrow: "La plateforme des pizzerias",
    heroH1: ["Au téléphone, personne", "ne vend le tiramisu."],
    upsellBase: { label: "2× Regina", price: 25 },
    upsellItems: [
      { key: "burrata", cat: "Supplément pizza", label: "Burrata crémeuse", price: 2.5 },
      { key: "limonade", cat: "Boisson", label: "Limonade artisanale", price: 3.5 },
      { key: "tiramisu", cat: "Dessert", label: "Tiramisu de la nonna", price: 4.5 },
    ],
    compareErrorRow: "L'erreur notée dans le bruit du coup de feu finit en pizza refaite",
    compareCapacityRow: "Le rush s'étale : chaque créneau a sa capacité, le four ne déborde plus",
    featuresTitle: "De la vitrine au four",
    featureWorkloadText:
      "Chaque commande avance par étapes claires — reçue, en préparation, prête. Et la charge du four, créneau par créneau, te montre le coup de feu avant qu'il arrive.",
    featureVitrineText:
      "Un vrai site internet de pizzeria : carte, concept, infos pratiques, équipe. Plusieurs pages, responsive, pensé pour donner faim.",
    featureAiPhotoText: "Prends ta pizza en photo : l'IA la transforme en visuel pro, prêt pour ta carte.",
    pricingAiPhotoLabel: "Photos de pizzas générées par IA",
    kdsOrders: [
      { id: "#214", name: "Léa", detail: "2 pizzas · à emporter · 18:15" },
      { id: "#213", name: "Marco", detail: "3 pizzas · livraison · 18:30" },
      { id: "#212", name: "Sofia", detail: "1 pizza · sur place · 18:30" },
    ],
    stationSlots: [
      { t: "18:00", booked: 3 },
      { t: "18:15", booked: 5 },
      { t: "18:30", booked: 8 },
      { t: "18:45", booked: 6 },
      { t: "19:00", booked: 4 },
      { t: "19:15", booked: 2 },
    ],
    stationCap: 8,
    capacityNote: "Capacité : 8 pizzas / 15 min — créneau plein = fermé à la commande.",
    vitrine: {
      domain: "bella-napoli.fr",
      category: "Pizzeria napolitaine",
      items: [
        { name: "Margherita", price: "9,50 €" },
        { name: "Diavola", price: "12,00 €" },
      ],
    },
    clientFavorites: ["Regina", "4 Fromages", "Margherita", "Diavola"],
    favoriteLabel: "Pizza préférée",
    spotCuisineText:
      "Les commandes arrivent en direct sur l'écran cuisine et avancent par étapes claires, d'un simple geste. À côté, la charge du four se remplit créneau par créneau : tu vois le rush arriver au lieu de le subir.",
    spotCuisineBullet: "Charge du four par créneau de 15 min, capacité réglable",
    spotClientsText:
      "Chaque commande remplit ton carnet d'adresses toute seule : nom, téléphone, email et accord pour recevoir tes offres. Et pour chacun de tes clients, Forneria calcule ce que ta caisse ne te dira jamais — sa pizza préférée, son panier moyen, sa fréquence de commande, sa dernière visite. Ton fichier client t'appartient, pas à une plateforme : le jour où tu veux les joindre, tu peux.",
    spotClientsBullet: "Par client : nombre de commandes, total dépensé, panier moyen, pizza préférée, dernière commande",
    aiSpotTitle: "Ta pizza, sous son meilleur jour",
    aiSpotText:
      "Prends ta pizza en photo avec ton téléphone : l'IA en fait un visuel digne d'un studio. Elle ne réinvente rien — même pizza, même garniture, mêmes ingrédients. Elle soigne juste la lumière, le cadrage et la mise en scène, pour une carte qui donne faim.",
    aiSpotCaption: "Glisse pour comparer — même pizza, mêmes ingrédients, rien d'inventé.",
    aiAltBefore: "Photo de pizza prise au téléphone",
    aiAltAfter: "Visuel de la même pizza généré par IA",
    aiAssets: { before: "/landing/pizza-photo.webp", after: "/landing/pizza-ia.webp" },
    aboutTitle: "Toi la pâte, moi le code",
    aboutQuote:
      "Une pizzeria qui tourne n'a pas besoin qu'on lui refasse son métier. Mais au téléphone, personne n'a le temps de vendre un dessert — et chaque soir, un peu de chiffre reste sur la table. Forneria, c'est ton site déjà fait, la commande en ligne qui propose le dessert à ta place, et des outils qui te font gagner du temps. Sans rien changer à ta façon de travailler :",
    finalCtaEyebrow: "Andiamo",
    demoName: "Bella Napoli",
    demoSlug: "bella-napoli",
    simulator: { avgTicket: 22, ...SIM_EVENING },
    fallbackTestimonials: [
      {
        metric: "+ 1 900 €",
        metricLabel: "de chiffre d'affaires par mois",
        quote:
          "Le soir, au téléphone, on n'a pas le temps de proposer les desserts. En ligne, les clients ajoutent le tiramisu et les boissons tout seuls. Je l'ai vu sur la caisse dès le premier mois.",
        author: "Pascal",
        pizzeria: "Amore",
        city: "Hérault",
        url: "https://forneria.fr/amore-pizza",
        logo: null,
      },
      {
        metric: "+ 19 %",
        metricLabel: "de panier moyen sur les commandes en ligne",
        quote:
          "Une commande en ligne, c'est presque toujours une boisson ou un dessert en plus. Et pendant le rush, le téléphone nous laisse enfin travailler.",
        author: "Julie",
        pizzeria: "Chez Peppino",
        city: "Angers",
        url: null,
        logo: null,
      },
    ],
  },

  burger: {
    metaTitle: "Commande en ligne pour burger, 0 % commission — Forneria",
    metaDescription:
      "Au téléphone, personne ne vend le milkshake. En ligne, sides, boissons et desserts sont proposés à chaque commande : +15 % de panier en moyenne. Commande, paiement, click & collect, écran cuisine — et le site de ta burgerie déjà fait. 79 € HT/mois, 14 jours d'essai, sans engagement.",
    jsonLdDescription:
      "Commande en ligne, click & collect, paiement et site internet pour burgers — sans commission sur les commandes.",
    heroEyebrow: "La plateforme des burgers",
    heroH1: ["Au téléphone, personne", "ne vend le milkshake."],
    upsellBase: { label: "2× Classic Smash", price: 25 },
    upsellItems: [
      { key: "bacon", cat: "Supplément burger", label: "Bacon fumé", price: 2 },
      { key: "frites", cat: "Side", label: "Frites fraîches", price: 4.5 },
      { key: "milkshake", cat: "Dessert", label: "Milkshake", price: 6.5 },
    ],
    compareErrorRow: "L'erreur notée dans le bruit du coup de feu finit en burger refait",
    compareCapacityRow: "Le rush s'étale : chaque créneau a sa capacité, la plancha ne déborde plus",
    featuresTitle: "De la vitrine à la plancha",
    featureWorkloadText:
      "Chaque commande avance par étapes claires — reçue, en préparation, prête. Et la charge plancha, créneau par créneau, te montre le coup de feu avant qu'il arrive.",
    featureVitrineText:
      "Un vrai site internet pour ta burgerie : carte, concept, infos pratiques, équipe. Plusieurs pages, responsive, pensé pour donner faim.",
    featureAiPhotoText: "Prends ton burger en photo : l'IA le transforme en visuel pro, prêt pour ta carte.",
    pricingAiPhotoLabel: "Photos de burgers générées par IA",
    kdsOrders: [
      { id: "#214", name: "Léa", detail: "2 burgers · à emporter · 18:15" },
      { id: "#213", name: "Marco", detail: "3 burgers · livraison · 18:30" },
      { id: "#212", name: "Sofia", detail: "1 burger · sur place · 18:30" },
    ],
    stationSlots: [
      { t: "18:00", booked: 4 },
      { t: "18:15", booked: 6 },
      { t: "18:30", booked: 10 },
      { t: "18:45", booked: 8 },
      { t: "19:00", booked: 5 },
      { t: "19:15", booked: 3 },
    ],
    stationCap: 10,
    capacityNote: "Capacité : 10 burgers / 15 min — créneau plein = fermé à la commande.",
    vitrine: {
      domain: "smash-club.fr",
      category: "Smash burgers",
      items: [
        { name: "Classic Smash", price: "12,50 €" },
        { name: "Double Cheese", price: "14,00 €" },
      ],
    },
    clientFavorites: ["Classic Smash", "Truffe & Comté", "Double Cheese", "Bacon Stack"],
    favoriteLabel: "Burger préféré",
    spotCuisineText:
      "Les commandes arrivent en direct sur l'écran cuisine et avancent par étapes claires, d'un simple geste. À côté, la charge plancha se remplit créneau par créneau : tu vois le rush arriver au lieu de le subir.",
    spotCuisineBullet: "Charge plancha par créneau de 15 min, capacité réglable",
    spotClientsText:
      "Chaque commande remplit ton carnet d'adresses toute seule : nom, téléphone, email et accord pour recevoir tes offres. Et pour chacun de tes clients, Forneria calcule ce que ta caisse ne te dira jamais — son burger préféré, son panier moyen, sa fréquence de commande, sa dernière visite. Ton fichier client t'appartient, pas à une plateforme : le jour où tu veux les joindre, tu peux.",
    spotClientsBullet: "Par client : nombre de commandes, total dépensé, panier moyen, burger préféré, dernière commande",
    aiSpotTitle: "Ton burger, sous son meilleur jour",
    aiSpotText:
      "Prends ton burger en photo avec ton téléphone : l'IA en fait un visuel digne d'un studio. Elle ne réinvente rien — même burger, même garniture, mêmes ingrédients. Elle soigne juste la lumière, le cadrage et la mise en scène, pour une carte qui donne faim.",
    aiSpotCaption: "Glisse pour comparer — même burger, mêmes ingrédients, rien d'inventé.",
    aiAltBefore: "Photo de burger prise au téléphone",
    aiAltAfter: "Visuel du même burger généré par IA",
    aiAssets: null,
    aboutTitle: "Toi la plancha, moi le code",
    aboutQuote:
      "Une burgerie qui tourne n'a pas besoin qu'on lui refasse son métier. Mais au téléphone, personne n'a le temps de vendre un milkshake — et chaque soir, un peu de chiffre reste sur la table. Forneria, c'est ton site déjà fait, la commande en ligne qui propose le dessert à ta place, et des outils qui te font gagner du temps. Sans rien changer à ta façon de travailler :",
    finalCtaEyebrow: "Ça chauffe",
    demoName: "Smash Club",
    demoSlug: "smash-club",
    simulator: { avgTicket: 15, ...SIM_EVENING },
    fallbackTestimonials: [
      {
        metric: "+ 1 400 €",
        metricLabel: "de chiffre d'affaires par mois",
        quote:
          "Pendant le rush, personne ne propose les frites ou le milkshake au téléphone. En ligne, les clients les ajoutent tout seuls — je l'ai vu sur la caisse dès le premier mois.",
        author: "Nico",
        pizzeria: "Le Comptoir Burger",
        city: "Nantes",
        url: null,
        logo: null,
      },
      {
        metric: "+ 17 %",
        metricLabel: "de panier moyen sur les commandes en ligne",
        quote:
          "Une commande en ligne, c'est presque toujours un side ou un dessert en plus. Et pendant le coup de feu, le téléphone nous laisse enfin travailler.",
        author: "Sarah",
        pizzeria: "Butcher's",
        city: "Lille",
        url: null,
        logo: null,
      },
    ],
  },

  tacos: {
    metaTitle: "Commande en ligne pour tacos, 0 % commission — Forneria",
    metaDescription:
      "Au téléphone, personne ne vend les churros. En ligne, sides, boissons et desserts sont proposés à chaque commande : +15 % de panier en moyenne. Commande, paiement, click & collect, écran cuisine — et le site de ta taquería déjà fait. 79 € HT/mois, 14 jours d'essai, sans engagement.",
    jsonLdDescription:
      "Commande en ligne, click & collect, paiement et site internet pour tacos — sans commission sur les commandes.",
    heroEyebrow: "La plateforme des tacos",
    heroH1: ["Au téléphone, personne", "ne vend les churros."],
    upsellBase: { label: "2× Al Pastor", price: 19 },
    upsellItems: [
      { key: "elote", cat: "Side", label: "Elote", price: 5.5 },
      { key: "jamaica", cat: "Boisson", label: "Agua de Jamaica", price: 4 },
      { key: "churros", cat: "Dessert", label: "Churros", price: 6 },
    ],
    compareErrorRow: "L'erreur notée dans le bruit du coup de feu finit en tacos refait",
    compareCapacityRow: "Le rush s'étale : chaque créneau a sa capacité, la plancha ne déborde plus",
    featuresTitle: "De la vitrine à la plancha",
    featureWorkloadText:
      "Chaque commande avance par étapes claires — reçue, en préparation, prête. Et la charge plancha, créneau par créneau, te montre le coup de feu avant qu'il arrive.",
    featureVitrineText:
      "Un vrai site internet pour ta taquería : carte, concept, infos pratiques, équipe. Plusieurs pages, responsive, pensé pour donner faim.",
    featureAiPhotoText: "Prends tes tacos en photo : l'IA les transforme en visuel pro, prêt pour ta carte.",
    pricingAiPhotoLabel: "Photos de tacos générées par IA",
    kdsOrders: [
      { id: "#214", name: "Léa", detail: "2 tacos · à emporter · 18:15" },
      { id: "#213", name: "Marco", detail: "3 tacos · livraison · 18:30" },
      { id: "#212", name: "Sofia", detail: "1 tacos · sur place · 18:30" },
    ],
    stationSlots: [
      { t: "18:00", booked: 5 },
      { t: "18:15", booked: 8 },
      { t: "18:30", booked: 12 },
      { t: "18:45", booked: 9 },
      { t: "19:00", booked: 6 },
      { t: "19:15", booked: 3 },
    ],
    stationCap: 12,
    capacityNote: "Capacité : 12 tacos / 15 min — créneau plein = fermé à la commande.",
    vitrine: {
      domain: "la-taqueria.fr",
      category: "Taquería mexicaine",
      items: [
        { name: "Al Pastor", price: "9,50 €" },
        { name: "Birria", price: "12,50 €" },
      ],
    },
    clientFavorites: ["Al Pastor", "Birria", "Carnitas", "Diablo"],
    favoriteLabel: "Tacos préféré",
    spotCuisineText:
      "Les commandes arrivent en direct sur l'écran cuisine et avancent par étapes claires, d'un simple geste. À côté, la charge plancha se remplit créneau par créneau : tu vois le rush arriver au lieu de le subir.",
    spotCuisineBullet: "Charge plancha par créneau de 15 min, capacité réglable",
    spotClientsText:
      "Chaque commande remplit ton carnet d'adresses toute seule : nom, téléphone, email et accord pour recevoir tes offres. Et pour chacun de tes clients, Forneria calcule ce que ta caisse ne te dira jamais — ses tacos préférés, son panier moyen, sa fréquence de commande, sa dernière visite. Ton fichier client t'appartient, pas à une plateforme : le jour où tu veux les joindre, tu peux.",
    spotClientsBullet: "Par client : nombre de commandes, total dépensé, panier moyen, tacos préféré, dernière commande",
    aiSpotTitle: "Tes tacos, sous leur meilleur jour",
    aiSpotText:
      "Prends tes tacos en photo avec ton téléphone : l'IA en fait un visuel digne d'un studio. Elle ne réinvente rien — mêmes tacos, même garniture, mêmes ingrédients. Elle soigne juste la lumière, le cadrage et la mise en scène, pour une carte qui donne faim.",
    aiSpotCaption: "Glisse pour comparer — mêmes tacos, mêmes ingrédients, rien d'inventé.",
    aiAltBefore: "Photo de tacos prise au téléphone",
    aiAltAfter: "Visuel des mêmes tacos généré par IA",
    aiAssets: null,
    aboutTitle: "Toi la tortilla, moi le code",
    aboutQuote:
      "Une taquería qui tourne n'a pas besoin qu'on lui refasse son métier. Mais au téléphone, personne n'a le temps de vendre les churros — et chaque soir, un peu de chiffre reste sur la table. Forneria, c'est ton site déjà fait, la commande en ligne qui propose le dessert à ta place, et des outils qui te font gagner du temps. Sans rien changer à ta façon de travailler :",
    finalCtaEyebrow: "Vámonos",
    demoName: "La Taquería",
    demoSlug: "la-taqueria",
    simulator: { avgTicket: 11, ...SIM_EVENING },
    fallbackTestimonials: [
      {
        metric: "+ 1 100 €",
        metricLabel: "de chiffre d'affaires par mois",
        quote:
          "Au téléphone on prend la commande, point. En ligne, le guacamole et les churros partent avec une commande sur deux — sans que personne ne les propose.",
        author: "Karim",
        pizzeria: "El Camion",
        city: "Marseille",
        url: null,
        logo: null,
      },
      {
        metric: "+ 18 %",
        metricLabel: "de panier moyen sur les commandes en ligne",
        quote:
          "Une commande en ligne, c'est presque toujours une boisson ou un dessert en plus. Et pendant le rush, le téléphone nous laisse enfin travailler.",
        author: "Rosa",
        pizzeria: "Casa Mendez",
        city: "Toulouse",
        url: null,
        logo: null,
      },
    ],
  },

  asiatique: {
    metaTitle: "Commande en ligne pour restaurant asiatique, 0 % commission — Forneria",
    metaDescription:
      "Au téléphone, personne ne vend les mochis. En ligne, entrées, boissons et desserts sont proposés à chaque commande : +15 % de panier en moyenne. Commande, paiement, click & collect, écran cuisine — et le site de ton restaurant déjà fait. 79 € HT/mois, 14 jours d'essai, sans engagement.",
    jsonLdDescription:
      "Commande en ligne, click & collect, paiement et site internet pour restaurant asiatique — sans commission sur les commandes.",
    heroEyebrow: "La plateforme des restos asiatiques",
    heroH1: ["Au téléphone, personne", "ne vend les mochis."],
    upsellBase: { label: "2× Pad Thaï", price: 27 },
    upsellItems: [
      { key: "gyoza", cat: "Entrée", label: "Gyoza", price: 7 },
      { key: "thevert", cat: "Boisson", label: "Thé vert glacé", price: 4 },
      { key: "mochi", cat: "Dessert", label: "Mochi glacés", price: 6 },
    ],
    compareErrorRow: "L'erreur notée dans le bruit du coup de feu finit en plat refait",
    compareCapacityRow: "Le rush s'étale : chaque créneau a sa capacité, le wok ne déborde plus",
    featuresTitle: "De la vitrine au wok",
    featureWorkloadText:
      "Chaque commande avance par étapes claires — reçue, en préparation, prête. Et la charge du wok, créneau par créneau, te montre le coup de feu avant qu'il arrive.",
    featureVitrineText:
      "Un vrai site internet pour ton restaurant : carte, concept, infos pratiques, équipe. Plusieurs pages, responsive, pensé pour donner faim.",
    featureAiPhotoText: "Prends ton plat en photo : l'IA le transforme en visuel pro, prêt pour ta carte.",
    pricingAiPhotoLabel: "Photos de plats générées par IA",
    kdsOrders: [
      { id: "#214", name: "Léa", detail: "2 plats · à emporter · 18:15" },
      { id: "#213", name: "Marco", detail: "3 plats · livraison · 18:30" },
      { id: "#212", name: "Sofia", detail: "1 plat · sur place · 18:30" },
    ],
    stationSlots: [
      { t: "18:00", booked: 4 },
      { t: "18:15", booked: 6 },
      { t: "18:30", booked: 10 },
      { t: "18:45", booked: 8 },
      { t: "19:00", booked: 5 },
      { t: "19:15", booked: 3 },
    ],
    stationCap: 10,
    capacityNote: "Capacité : 10 plats / 15 min — créneau plein = fermé à la commande.",
    vitrine: {
      domain: "bao-wok.fr",
      category: "Comptoir asiatique",
      items: [
        { name: "Pad Thaï", price: "13,50 €" },
        { name: "Ramen shoyu", price: "15,00 €" },
      ],
    },
    clientFavorites: ["Pad Thaï", "Ramen shoyu", "Canard laqué", "Bibimbap"],
    favoriteLabel: "Plat préféré",
    spotCuisineText:
      "Les commandes arrivent en direct sur l'écran cuisine et avancent par étapes claires, d'un simple geste. À côté, la charge du wok se remplit créneau par créneau : tu vois le rush arriver au lieu de le subir.",
    spotCuisineBullet: "Charge du wok par créneau de 15 min, capacité réglable",
    spotClientsText:
      "Chaque commande remplit ton carnet d'adresses toute seule : nom, téléphone, email et accord pour recevoir tes offres. Et pour chacun de tes clients, Forneria calcule ce que ta caisse ne te dira jamais — son plat préféré, son panier moyen, sa fréquence de commande, sa dernière visite. Ton fichier client t'appartient, pas à une plateforme : le jour où tu veux les joindre, tu peux.",
    spotClientsBullet: "Par client : nombre de commandes, total dépensé, panier moyen, plat préféré, dernière commande",
    aiSpotTitle: "Ton plat, sous son meilleur jour",
    aiSpotText:
      "Prends ton plat en photo avec ton téléphone : l'IA en fait un visuel digne d'un studio. Elle ne réinvente rien — même plat, même dressage, mêmes ingrédients. Elle soigne juste la lumière, le cadrage et la mise en scène, pour une carte qui donne faim.",
    aiSpotCaption: "Glisse pour comparer — même plat, mêmes ingrédients, rien d'inventé.",
    aiAltBefore: "Photo de plat prise au téléphone",
    aiAltAfter: "Visuel du même plat généré par IA",
    aiAssets: null,
    aboutTitle: "Toi le wok, moi le code",
    aboutQuote:
      "Un restaurant qui tourne n'a pas besoin qu'on lui refasse son métier. Mais au téléphone, personne n'a le temps de vendre les mochis — et chaque soir, un peu de chiffre reste sur la table. Forneria, c'est ton site déjà fait, la commande en ligne qui propose le dessert à ta place, et des outils qui te font gagner du temps. Sans rien changer à ta façon de travailler :",
    finalCtaEyebrow: "On y va",
    demoName: "Bao & Wok",
    demoSlug: "bao-wok",
    simulator: { avgTicket: 16, ...SIM_EVENING },
    fallbackTestimonials: [
      {
        metric: "+ 1 600 €",
        metricLabel: "de chiffre d'affaires par mois",
        quote:
          "Le soir, entre le wok et le téléphone, personne ne propose les entrées. En ligne, les gyozas et les bao partent tout seuls avec les plats.",
        author: "Mei",
        pizzeria: "Dragon d'Or",
        city: "Lyon",
        url: null,
        logo: null,
      },
      {
        metric: "+ 16 %",
        metricLabel: "de panier moyen sur les commandes en ligne",
        quote:
          "Une commande en ligne, c'est presque toujours une entrée ou un dessert en plus. Et pendant le rush, le téléphone nous laisse enfin travailler.",
        author: "Hoa",
        pizzeria: "Petit Saïgon",
        city: "Paris",
        url: null,
        logo: null,
      },
    ],
  },

  sain: {
    metaTitle: "Commande en ligne pour restaurant healthy, 0 % commission — Forneria",
    metaDescription:
      "Au téléphone, personne ne vend le kombucha. En ligne, jus, douceurs et à-côtés sont proposés à chaque commande : +15 % de panier en moyenne. Commande, paiement, click & collect, écran cuisine — et le site de ta cantine déjà fait. 79 € HT/mois, 14 jours d'essai, sans engagement.",
    jsonLdDescription:
      "Commande en ligne, click & collect, paiement et site internet pour restaurant healthy — sans commission sur les commandes.",
    heroEyebrow: "La plateforme des restos healthy",
    heroH1: ["Au téléphone, personne", "ne vend le kombucha."],
    upsellBase: { label: "2× Bowl saumon & avocat", price: 29 },
    upsellItems: [
      { key: "avocat", cat: "Supplément bowl", label: "Avocat en plus", price: 2 },
      { key: "jusvert", cat: "Boisson", label: "Jus vert pressé", price: 5.5 },
      { key: "chia", cat: "Douceur", label: "Pudding de chia", price: 5.5 },
    ],
    compareErrorRow: "L'erreur notée dans le bruit du coup de feu finit en bowl refait",
    compareCapacityRow: "Le rush s'étale : chaque créneau a sa capacité, la cuisine ne déborde plus",
    featuresTitle: "De la vitrine à la cuisine",
    featureWorkloadText:
      "Chaque commande avance par étapes claires — reçue, en préparation, prête. Et la charge cuisine, créneau par créneau, te montre le coup de feu avant qu'il arrive.",
    featureVitrineText:
      "Un vrai site internet pour ta cantine : carte, concept, infos pratiques, équipe. Plusieurs pages, responsive, pensé pour donner faim.",
    featureAiPhotoText: "Prends ton bowl en photo : l'IA le transforme en visuel pro, prêt pour ta carte.",
    pricingAiPhotoLabel: "Photos de bowls générées par IA",
    kdsOrders: [
      { id: "#214", name: "Léa", detail: "2 bowls · à emporter · 12:15" },
      { id: "#213", name: "Marco", detail: "3 bowls · livraison · 12:30" },
      { id: "#212", name: "Sofia", detail: "1 bowl · sur place · 12:30" },
    ],
    stationSlots: [
      { t: "12:00", booked: 5 },
      { t: "12:15", booked: 8 },
      { t: "12:30", booked: 12 },
      { t: "12:45", booked: 9 },
      { t: "13:00", booked: 6 },
      { t: "13:15", booked: 3 },
    ],
    stationCap: 12,
    capacityNote: "Capacité : 12 bowls / 15 min — créneau plein = fermé à la commande.",
    vitrine: {
      domain: "racines.fr",
      category: "Cantine de saison",
      items: [
        { name: "Bowl saumon & avocat", price: "14,50 €" },
        { name: "Buddha bowl", price: "12,50 €" },
      ],
    },
    clientFavorites: ["Bowl saumon & avocat", "Buddha bowl", "Poke thon", "Bowl Racines"],
    favoriteLabel: "Bowl préféré",
    spotCuisineText:
      "Les commandes arrivent en direct sur l'écran cuisine et avancent par étapes claires, d'un simple geste. À côté, la charge cuisine se remplit créneau par créneau : tu vois le rush de midi arriver au lieu de le subir.",
    spotCuisineBullet: "Charge cuisine par créneau de 15 min, capacité réglable",
    spotClientsText:
      "Chaque commande remplit ton carnet d'adresses toute seule : nom, téléphone, email et accord pour recevoir tes offres. Et pour chacun de tes clients, Forneria calcule ce que ta caisse ne te dira jamais — son bowl préféré, son panier moyen, sa fréquence de commande, sa dernière visite. Ton fichier client t'appartient, pas à une plateforme : le jour où tu veux les joindre, tu peux.",
    spotClientsBullet: "Par client : nombre de commandes, total dépensé, panier moyen, bowl préféré, dernière commande",
    aiSpotTitle: "Ton bowl, sous son meilleur jour",
    aiSpotText:
      "Prends ton bowl en photo avec ton téléphone : l'IA en fait un visuel digne d'un studio. Elle ne réinvente rien — même bowl, même dressage, mêmes ingrédients. Elle soigne juste la lumière, le cadrage et la mise en scène, pour une carte qui donne faim.",
    aiSpotCaption: "Glisse pour comparer — même bowl, mêmes ingrédients, rien d'inventé.",
    aiAltBefore: "Photo de bowl prise au téléphone",
    aiAltAfter: "Visuel du même bowl généré par IA",
    aiAssets: null,
    aboutTitle: "Toi la cuisine, moi le code",
    aboutQuote:
      "Une cantine qui tourne n'a pas besoin qu'on lui refasse son métier. Mais au téléphone, personne n'a le temps de proposer le jus pressé — et chaque service, un peu de chiffre reste sur la table. Forneria, c'est ton site déjà fait, la commande en ligne qui propose la douceur à ta place, et des outils qui te font gagner du temps. Sans rien changer à ta façon de travailler :",
    finalCtaEyebrow: "C'est parti",
    demoName: "Racines",
    demoSlug: "racines",
    simulator: {
      avgTicket: 13,
      ordersLabel: "Commandes par jour d'ouverture",
      daysLabel: "Jours d'ouverture par mois",
      daysUnit: "jours d'ouverture",
    },
    fallbackTestimonials: [
      {
        metric: "+ 900 €",
        metricLabel: "de chiffre d'affaires par mois",
        quote:
          "À midi, la file avance et personne ne propose le jus ou le dessert. En ligne, le kombucha et le pudding partent avec un bowl sur trois.",
        author: "Camille",
        pizzeria: "Verte Cantine",
        city: "Bordeaux",
        url: null,
        logo: null,
      },
      {
        metric: "+ 15 %",
        metricLabel: "de panier moyen sur les commandes en ligne",
        quote:
          "Une commande en ligne, c'est presque toujours une boisson ou une douceur en plus. Et pendant le rush de midi, le téléphone nous laisse enfin travailler.",
        author: "Yohan",
        pizzeria: "Graine",
        city: "Rennes",
        url: null,
        logo: null,
      },
    ],
  },
};

/** Metadata Next.js d'une landing verticale (la home garde la sienne dans page.tsx). */
export function landingMetadata(cuisine: Exclude<Cuisine, "pizzeria">): Metadata {
  const copy = LANDING_COPY[cuisine];
  const path = `/${LANDING_SLUGS[cuisine]}`;
  return {
    title: { absolute: copy.metaTitle },
    description: copy.metaDescription,
    alternates: { canonical: path },
    openGraph: { title: copy.metaTitle, description: copy.metaDescription, url: path },
  };
}

/** JSON-LD d'une landing verticale : SoftwareApplication décliné uniquement
 *  (Organization et FAQPage restent sur la home — pas de duplication). */
export function landingJsonLd(cuisine: Exclude<Cuisine, "pizzeria">, siteUrl: string): object[] {
  const copy = LANDING_COPY[cuisine];
  return [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Forneria",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: `${siteUrl}/${LANDING_SLUGS[cuisine]}`,
      description: copy.jsonLdDescription,
      offers: {
        "@type": "Offer",
        price: "79.00",
        priceCurrency: "EUR",
        description: "Abonnement mensuel unique, sans engagement, 14 jours d'essai gratuit.",
      },
    },
  ];
}
