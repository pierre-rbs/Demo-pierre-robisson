/**
 * Forneria — types métier partagés (vitrine + dashboard).
 * Dérivés du prototype design (common.jsx).
 */

export type MenuType = "pizza" | "plat" | "entree" | "side" | "dessert" | "boisson" | "supplement";
export type BadgeTone = "neutral" | "tomato" | "basil" | "amber";
/** « standard » = prise par le standard téléphonique IA (jamais par une main humaine). */
export type OrderSource = "ligne" | "tel" | "salle" | "comptoir" | "standard";
export type OrderMode = "emporter" | "livraison" | "salle";
export type OrderStatus = "nouvelle" | "en-cours" | "prete" | "remise" | "annulee";
export type PaymentStatus = "unpaid" | "pending" | "paid" | "failed" | "refunded";
export type StancerMode = "test" | "live";
export type ReservationStatus = "confirmee" | "annulee";

/** [open, close] en "HH:MM" */
export type TimeRange = [string, string];
/** `address` : emplacement du jour (food trucks) — absent = adresse principale. */
export type DaySchedule = { closed: boolean; slots: TimeRange[]; address?: string };
export type WeekSchedule = Record<string, DaySchedule>; // clés: lun…dim

/**
 * Annonce de localisation exceptionnelle (« ce soir on est ailleurs »), valable
 * pour la seule journée `date` (YYYY-MM-DD, fuseau pizzeria) puis inerte.
 */
export type LocationOverride = { date: string; address: string; note: string };

/**
 * Fermeture datée (congés, jour férié, « ce soir ») : jours entiers, bornes
 * incluses, dates ISO complètes (« 2026-08-10 ») — voir closures.ts.
 */
export type Closure = { id: string; from: string; until: string; note: string };

export type MenuBadge = { label: string; tone?: BadgeTone };

/** Taille/format d'un article (jsonb `sizes`) — ex. { label: "33 cm", price: 12.5 }. */
export type MenuSize = { label: string; price: number };

/**
 * Ciblage d'un supplément (jsonb `applies_to`, porté uniquement par type "supplement") :
 * proposé sur un produit si son type ∈ types OU son id ∈ item_ids. Vide/null = jamais proposé.
 */
export type SupplementTargets = { types: MenuType[]; item_ids: string[] };

export type MenuItem = {
  id: string;
  pizzeria_id?: string;
  name: string;
  type: MenuType;
  ingredients: string;
  /** Prix unique, ou prix le plus bas quand `sizes` est non vide (« dès X € »). */
  price: number;
  was?: number | null;
  /** Tailles/formats avec leur prix ; vide = prix unique. */
  sizes?: MenuSize[];
  /** Ciblage — suppléments uniquement (null sur les autres types). */
  applies_to?: SupplementTargets | null;
  /** Catégorie fiscale : pilote le taux de TVA à l'encaissement. Défaut 'immediat'. */
  vat_category?: "immediat" | "conditionne" | "alcool" | "autre";
  rating?: number | null;
  rating_count?: number | null;
  badges?: MenuBadge[];
  image_url?: string | null;
  source_image_path?: string | null;
  /** Photo uploadée par le pizzaiolo (publique) — cible du « revenir à ma photo ». */
  uploaded_image_url?: string | null;
  /** Variantes générées par IA, une par style (chargées côté dashboard). */
  ai_images?: AiImageVariant[];
  /** Point focal de l'image en % (50/50 = centre) — appliqué aux crops. */
  image_focus_x?: number;
  image_focus_y?: number;
  dispo: boolean;
  position?: number;
  /** Nombre de fois commandé (suppléments : tri « les plus choisis d'abord »). */
  order_count?: number;
  /** Fenêtre « Pizza du moment » (jours locaux pizzeria, bornes incluses) — les deux ensemble, null = article permanent. */
  special_from?: string | null;
  special_until?: string | null;
  /** Vue 3D éclatée proposée sur la vitrine : la pizza dessinée d'après ses ingrédients (pizza-3d.ts). */
  view3d_enabled?: boolean;
  /** Allergènes INCO (clés du registre allergens.ts), triés par numéro. */
  allergens?: import("./allergens").AllergenKey[];
  /** Relecture par le pizzaiolo — null = jamais relu : la vitrine n'affiche rien pour l'article. */
  allergens_confirmed_at?: string | null;
};

/**
 * Une couche de la vue 3D : le libellé affiché et sa nature — pizza : pâte,
 * base, fromage, garniture ; burger : pain (dessous et dessus), steak ;
 * salade : le lit de feuilles ou de céréales, dans son saladier.
 */
export type Pizza3dLayerKind = "dough" | "sauce" | "cheese" | "topping" | "bun" | "patty" | "bed";
export type Pizza3dLayer = {
  label: string;
  kind: Pizza3dLayerKind;
  /** Les ingrédients de la couche tels que le plan les a lus (burger, salade) ; absent, le libellé est redécoupé. */
  parts?: string[];
  /** Pastille de la couche, posée par le plan (burger, salade) ; absente, la couleur de son premier ingrédient. */
  color?: string;
};

export type AiImageStatus = "pending" | "processing" | "done" | "failed";

/** Une variante d'image IA d'un article, pour un style donné du registre. */
export type AiImageVariant = {
  id: string;
  menu_item_id: string;
  /** Id du registre de styles (`ai-image-styles.ts`) — string pour tolérer les futurs styles. */
  style: string;
  status: AiImageStatus;
  url: string | null;
  error: string | null;
  /** Consultation de la fiche depuis la génération — null = badge « Visuel IA prêt ». */
  seen_at: string | null;
  /** true : variante lancée depuis le tri des photos Google, appliquée automatiquement au done. */
  auto_apply?: boolean;
  updated_at: string;
};

export type TeamMember = {
  id: string;
  pizzeria_id?: string;
  name: string;
  role: string;
  bio: string;
  photo_url?: string | null;
  position?: number;
};

export type ReservationService = { name: string; start: string; end: string };

export type PizzeriaModes = { emporter: boolean; place?: boolean; livraison: boolean };
export type PizzeriaPayments = { cb: boolean; applepay: boolean; especes: boolean; tickets: boolean };
export type PizzeriaSlots = { interval: number; capacity: number; lead: number };
export type PizzeriaReservation = {
  enabled: boolean;
  /** Jauge en couverts — ne fait foi que tant que la salle n'est pas dessinée. */
  seats: number;
  duration: number;
  maxParty: number;
  lead: number;
  interval: number;
  services: ReservationService[];
  /**
   * Minutes avant le DÉBUT du service à partir desquelles le plan est figé :
   * plus aucune réservation ne change de table sans la main du pizzaiolo.
   */
  freeze?: number;
};

export type PageContent = Record<string, unknown> & { enabled?: boolean };
export type PagesConfig = Record<string, PageContent>;

/** Config complète d'une pizzeria (table `pizzeria`, blocs jsonb inclus). */
export type PizzeriaConfig = {
  id: string;
  slug: string;
  /** Type de resto (registre cuisines.ts) — pilote thème, textes et catalogues par défaut. */
  cuisine: import("./cuisines").Cuisine;
  name: string;
  tagline: string;
  intro: string;
  address: string;
  phone: string;
  email: string;
  /** Mentions légales du ticket de caisse. `legalName` vide = on imprime `name`. */
  legalName: string;
  siret: string;
  vatNumber: string;
  /** Origine des viandes par famille (bœuf, porc, volaille, ovin, autres) — vide = non affichée. */
  meatOrigins: import("./allergens").MeatOrigins;
  /** Mention traces / contamination croisée sous la carte ; vide = phrase proposée par la plateforme. */
  allergenNotice: string;
  brandColor?: string | null; // couleur principale → --tomato-*
  secondaryColor?: string | null; // couleur secondaire (doré) → --amber-*
  accentColor?: string | null; // couleur d'appoint (vert) → --basil-*
  heroFrom?: string | null; // dégradé du hero : haut
  heroMid?: string | null; // dégradé du hero : milieu
  heroTo?: string | null; // dégradé du hero : bas
  font?: string | null;
  roundness?: string | null;
  /** Thème sur-mesure (prestation Forneria) — `{}` = rendu historique. */
  siteTheme?: import("./site-theme").SiteTheme;
  logo?: string | null; // version sombre — barre de navigation (fond clair)
  logoLight?: string | null; // version claire — hero de l'accueil (fond sombre)
  showLogo: boolean; // afficher le logo à la place du nom (sinon texte, même si un logo existe)
  photos: Record<string, string>;
  schedule: WeekSchedule | null;
  forceClosed: boolean;
  /** Annonce de localisation ponctuelle — expirée = conservée mais ignorée. */
  locationOverride?: LocationOverride | null;
  /** Fermetures datées : la prise de commande s'arrête ces jours-là et reprend toute seule. */
  closures: Closure[];
  modes: PizzeriaModes;
  deliveryFee: number;
  minOrder: number;
  deliveryRadius: number;
  deliveryZones: string;
  payments: PizzeriaPayments;
  slots: PizzeriaSlots;
  reservation: PizzeriaReservation;
  pages: PagesConfig;
  plan: string;
  published?: boolean;
  /** Vitrine de démonstration Forneria (pas un vrai commerce) — pilote le noindex. */
  isDemo: boolean;
  rating?: number | null; // note moyenne (avis clients soumis), null si aucun
  ratingCount?: number; // nombre d'avis soumis
  timezone?: string; // fuseau des créneaux (slot_date/mins en heure locale)
  customDomain?: string | null; // domaine perso relié à la vitrine
  domainStatus?: DomainStatus; // état du rattachement Vercel/DNS
  onlinePayment: boolean; // paiement en ligne (Stancer) proposé sur la vitrine
  stancerConnected: boolean; // compte Stancer de la pizzeria connecté
  stancerMode: StancerMode; // clés Stancer en mode test ou production
  posPrint: boolean; // impression auto du ticket cuisine (imprimante CloudPRNT)
  kitchenPaperMode?: boolean; // mode ticket papier : le bon imprimé vaut acceptation, la commande sort seule de l'écran
  printerSeenAt?: string | null; // dernier passage de l'imprimante (guide Caisse & cuisine)
  printerSeenVia?: "navigateur" | "epson" | "star" | null;
  sumupConnected: boolean; // caisse SumUp POS Pro reliée (OAuth) → injection des commandes
  instagramConnected: boolean; // compte Instagram professionnel relié (OAuth)
  instagramUsername?: string | null; // @handle affiché dans le dashboard et la vitrine
  instagramLastSyncAt?: string | null;
  hasNews: boolean; // ≥1 actu publiée (posts IG ou manuels) — pilote le lien nav, maintenu par trigger SQL
  googleMapsUrl?: string | null; // fiche Google Maps — source des photos de plats à l'import de carte
  onboardingTour?: OnboardingTour | null; // tuto « Bien démarrer » — null = jamais déclenché
  growthChecklist?: Record<string, boolean>; // étapes de mise en place cochées (registre : growth.ts)
  /** Jusqu'à quel jour on accepte une commande : 0 = aujourd'hui seulement, 3 = J+3 (défaut historique). Vitrine, QuickAdd et standard. */
  orderHorizonDays: number;
  /* ---- Standard téléphonique (activation par l'admin plateforme) ---- */
  standardEnabled: boolean;
  standardNumber: string | null; // numéro E.164 attribué par Forneria, cible du renvoi d'appel
  standardVoice: string; // clé du registre standard/voices.ts
  standardInstructions: string; // consignes libres du pizzaiolo, injectées dans le prompt
  standardOrderValidation: boolean; // « je confirme moi-même chaque commande »
  standardSmsRecap: boolean; // SMS de récapitulatif au client après une commande
  standardRequestedAt?: string | null; // demande d'activation envoyée par le propriétaire
  standardActivatedAt?: string | null;
};

/** Étapes du tuto « Bien démarrer » — un set coché par les actions réelles, pas un wizard ordonné. */
export type OnboardingTourStep =
  // Chapitre « Ma carte »
  | "menu_seen"
  | "item_created"
  | "photo_uploaded"
  | "ai_selected"
  // Chapitre « Mes pages »
  | "pages_seen"
  | "pages_saved"
  // Chapitre « Réglages »
  | "settings_seen"
  | "settings_saved"
  // Chapitre « Commandes »
  | "order_test"
  | "order_accepted"
  | "order_completed";

/** Progression du tuto « Bien démarrer » (colonne jsonb `pizzeria.onboarding_tour`). */
export type OnboardingTour = {
  started_at: string;
  source: "qr_invite" | "self_serve" | "manual_transfer" | "owner_transfer";
  dismissed_at: string | null;
  completed_at: string | null;
  steps: Partial<Record<OnboardingTourStep, string>>; // step → timestamp ISO du passage
};

/** Actu du flux « Actualités » : post Instagram synchronisé ou actu rédigée à la main. */
export type NewsPost = {
  id: string;
  source: "instagram" | "manual";
  title: string; // manuel uniquement (vide pour Instagram)
  body: string; // caption Instagram ou texte manuel
  imageUrl: string | null;
  published: boolean;
  postedAt: string;
  instagramPermalink: string | null;
  instagramMediaType: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM" | null;
};

export type DomainStatus = "none" | "pending" | "active" | "error";

/** Supplément snapshoté sur une ligne de commande (nom + prix au moment de la commande). */
export type OrderItemSupplement = { id?: string; name: string; price: number };

/**
 * Ligne de commande (jsonb). `id` = menu_item.id, absent sur les anciennes commandes.
 * `size` = label de la taille choisie ; `unit_price` = prix unitaire résolu par le
 * serveur au moment de la commande (absent sur les anciennes commandes).
 * `unit_price` INCLUT les suppléments — `supplements` n'est que le détail d'affichage.
 */
export type OrderItem = {
  id?: string;
  name: string;
  qty: number;
  size?: string;
  unit_price?: number;
  supplements?: OrderItemSupplement[];
  /** Ajouté via le bloc « Et avec ça ? » du checkout — mesure de l'upsell, jamais utilisé pour le prix. */
  upsell?: boolean;
  /** Rang d'envoi, sur une commande de salle : la table commande en plusieurs fois. */
  sendNo?: number;
  /** Consigne de préparation — « sans oignons », « bien cuite ». Elle doit suivre l'article partout. */
  note?: string;
};

export type Order = {
  id: string;
  pizzeria_id: string;
  public_ref: string;
  source: OrderSource;
  client_name: string;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string;
  email?: string;
  address?: string;
  items: OrderItem[];
  pizza_count: number;
  total: number;
  mode: OrderMode;
  slot_date?: string | null;
  slot_mins?: number | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_provider?: string | null;
  payment_id?: string | null;
  paid_at?: string | null;
  /** NULL = commande d'avant la case de consentement (inconnu ≠ refus). */
  marketing_consent?: boolean | null;
  /** Commande du standard à confirmer par le pizzaiolo (mode « je confirme moi-même ») ; levé à l'acceptation. */
  to_confirm?: boolean;
  notes?: string;
  created_at: string;
};

export type Reservation = {
  id: string;
  pizzeria_id: string;
  public_ref: string;
  source: string;
  name: string;
  phone: string;
  email?: string;
  party: number;
  date: string;
  mins: number;
  status: ReservationStatus;
  notes?: string;
  created_at: string;
  /** L'espace souhaité par le client — null : peu importe. */
  zone_id: string | null;
  /** Placée à la main par le pizzaiolo : le système ne la déplace plus. */
  pinned: boolean;
  /** Les tables qui lui sont attribuées ; vide = « à placer ». */
  table_ids: string[];
};

export type CommentStatus = "pending" | "approved" | "hidden";

/** Avis client sollicité par email après une commande ou une réservation. */
export type Review = {
  id: string;
  pizzeria_id: string;
  order_id?: string | null;
  reservation_id?: string | null;
  sent_at?: string | null;
  submitted_at?: string | null;
  rating?: number | null;
  comment?: string | null;
  comment_status: CommentStatus;
  created_at: string;
  items?: ReviewItem[];
};

export type ReviewItem = {
  id: string;
  menu_item_id: string;
  rating?: number | null;
  /** Nom du produit (jointure menu_item), pour l'affichage. */
  name?: string;
};

export type MenuImportStatus = "pending" | "processing" | "done" | "failed";

/** Import de carte par IA (onboarding ou dashboard) : suivi du job de lecture du menu uploadé. */
export type MenuImport = {
  id: string;
  pizzeria_id: string;
  status: MenuImportStatus;
  source_filename: string | null;
  /** Fichiers de la carte (une photo par page possible). */
  source_files: { path: string; mime: string; filename: string | null }[];
  error: string | null;
  items_count: number | null;
  updated_at: string;
};

/** Récupération des photos de la fiche Google Maps (tri manuel ensuite). */
export type GooglePhotoFetch = {
  id: string;
  status: MenuImportStatus;
  error: string | null;
  photos_count: number | null;
  updated_at: string;
};

export type PickupSlot = {
  dayOffset: number;
  dateKey: string;
  dayLabel: string;
  mins: number;
  t: string;
  remaining: number;
  capacity: number;
  full: boolean;
};

export type ReservationSlot = { svc: string; mins: number; t: string; remaining: number; full: boolean };
export type ReservationDay = { offset: number; dateKey: string; label: string };

/** Session de connexion d'un appareil (onglet Réglages → Appareils). */
export type DeviceSession = {
  id: string;
  userAgent: string | null;
  ip: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  /** Session encore présente dans auth.sessions (appareil connecté). */
  isActive: boolean;
  /** Session de l'appareil qui consulte la page. */
  isCurrent: boolean;
};

/* -------------------------------------------------------------------------- */
/* La salle : le plan, et les tickets qui y vivent                             */
/* -------------------------------------------------------------------------- */

export type RoomShape = "round" | "square" | "rect";
export type RoomFixtureType = "mur" | "porte" | "fenetre" | "bar" | "comptoir" | "escalier" | "plante" | "wc";
export type RoomTicketStatus = "saisie" | "envoye" | "prete" | "servi" | "addition" | "paye";
export type RoomLineStatus = "saisie" | "envoyee" | "prete" | "servie" | "annulee";

/**
 * L'état visuel d'une table sur le plan — il se DÉDUIT du ticket, il ne se
 * stocke pas (sauf « nettoyer », qui est le drapeau `dirty` posé à
 * l'encaissement). Se lire à deux mètres est tout l'enjeu.
 */
export type RoomTableState = "libre" | "saisie" | "envoye" | "prete" | "servi" | "addition" | "nettoyer";

/** Positions et dimensions en DÉCIMÈTRES entiers (1 unité = 10 cm). */
/** `bookable` à faux : la zone reste dessinée et servie, elle n'est plus proposée à la réservation. */
export type RoomZone = { id: string; name: string; position: number; width: number; height: number; bookable: boolean };
export type RoomTable = {
  id: string;
  zoneId: string;
  name: string;
  shape: RoomShape;
  seats: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * L'orientation en degrés, pivot au centre. Une salle réelle n'est pas une
   * grille : les tables se posent de biais contre un angle, le bar suit le mur.
   */
  rot: number;
  groupId: string | null;
  dirty: boolean;
  /** Proposée à la réservation en ligne. */
  bookable: boolean;
  /** La liste de tables groupables dont elle fait partie, et son rang dedans. */
  comboId: string | null;
  comboPos: number;
};
export type RoomFixture = { id: string; zoneId: string; type: RoomFixtureType; x: number; y: number; w: number; h: number; rot: number };
export type RoomGroup = { id: string; tableIds: string[] };
/**
 * Une liste ORDONNÉE de tables qu'on peut coller pour une grande tablée — les
 * tables se lisent par leur `comboId`/`comboPos`. Rien à voir avec RoomGroup,
 * le collage éphémère d'un service : ici c'est le paramétrage. `position` est
 * la préférence entre listes.
 */
export type RoomCombo = { id: string; zoneId: string; name: string; position: number };

export type RoomPlan = { zones: RoomZone[]; tables: RoomTable[]; fixtures: RoomFixture[]; groups: RoomGroup[]; combos: RoomCombo[] };

export type RoomTicketLine = {
  id: string;
  menuItemId: string | null;
  label: string;
  size: string | null;
  supplements: OrderItemSupplement[];
  /** Prix unitaire TTC en centimes, FIGÉ à la saisie. */
  unitCents: number;
  qty: number;
  paidQty: number;
  vatCategory: import("./caisse/vat").VatCategory;
  seat: number | null;
  note: string;
  status: RoomLineStatus;
  cancelReason: string;
  sendNo: number | null;
  /** L'heure du départ en cuisine — c'est elle qui dit quel envoi attend le plus. */
  sentAt: string | null;
  createdBy: string;
  createdAt: string;
};

export type RoomPayment = {
  id: string;
  method: import("./caisse/labels").PaymentMethod;
  amountCents: number;
  partLabel: string;
  cashGivenCents: number;
  createdBy: string;
  createdAt: string;
};

export type RoomTicket = {
  id: string;
  publicRef: string;
  tableId: string | null;
  groupId: string | null;
  seats: number;
  status: RoomTicketStatus;
  orderId: string | null;
  discountCents: number;
  discountReason: string;
  tipCents: number;
  sendCount: number;
  openedBy: string;
  openedAt: string;
  closedAt: string | null;
  lines: RoomTicketLine[];
  payments: RoomPayment[];
};

/* -------------------------------------------------------------------------- */
/* Le standard téléphonique : un appel et ce qu'il a produit                   */
/* -------------------------------------------------------------------------- */

export type PhoneCallStatus = "en_cours" | "terminee" | "echec";
export type PhoneCallOutcome = "commande" | "reservation" | "renseignement" | "message" | "abandon" | "echec";
export type PhoneCallDirection = "entrant" | "sortant";

/** Une réplique de la transcription — `agent` = le standard, `user` = l'appelant, `t` = secondes depuis le début. */
export type PhoneCallLine = { role: "agent" | "user"; text: string; t?: number };

/** Un outil appelé pendant la conversation, tel que journalisé par le serveur. */
export type PhoneCallEvent = { name: string; ok: boolean; code?: string; at: string; note?: string };

/**
 * Un appel du standard (table `phone_call`). Il est le PARENT de ses issues :
 * la commande ou la réservation prise pendant l'appel est pointée d'ici.
 * Les champs `order_*` / `reservation_*` viennent de la jointure de la requête.
 */
export type PhoneCall = {
  id: string;
  pizzeria_id: string;
  provider_call_id: string;
  direction: PhoneCallDirection;
  caller_number: string | null;
  status: PhoneCallStatus;
  outcome: PhoneCallOutcome | null;
  started_at: string;
  ended_at: string | null;
  duration_s: number | null;
  summary: string | null;
  transcript: PhoneCallLine[];
  events: PhoneCallEvent[];
  cost_eur: number | null;
  order_id: string | null;
  reservation_id: string | null;
  callback_requested: boolean;
  callback_note: string;
  callback_done_at: string | null;
  customer_name: string;
  customer_phone: string;
  seen_at: string | null;
  order_ref?: string | null;
  order_status?: OrderStatus | null;
  order_total?: number | null;
  order_to_confirm?: boolean;
  reservation_ref?: string | null;
};
