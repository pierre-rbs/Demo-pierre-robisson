/**
 * Forneria — vivier de prospection (onglet « Base ») : constantes, types et
 * normalisation des fiches importées d'un classeur d'extraction.
 *
 * Module frère de crm-stages.ts, sans `server-only` : les client components de
 * la Base en ont besoin autant que les server actions. Rien ici ne touche au
 * réseau ni à la base — c'est ce qui rend le mapping testable.
 */
import type { Sheet } from "./spreadsheet";
import type { DmView } from "./crm-dm";

export const LEAD_SOURCES = [
  { value: "prospects", label: "Pizzerias" },
  { value: "reserve", label: "Réserve" },
] as const;
export type ProspectLeadSource = (typeof LEAD_SOURCES)[number]["value"];

/** Ce que le lead a en ligne aujourd'hui — c'est l'accroche commerciale. */
export const LEAD_SEGMENTS = [
  "Aucun site",
  "Lien de dépannage",
  "Constructeur tiers",
  "Plateforme de livraison seule",
  "Site propre",
] as const;

/** Fiabilité de la qualification, du croisement SIRENE au simple pari. */
export const LEAD_CONFIDENCES = ["Confirmé (SIRENE)", "Probable", "À vérifier"] as const;

/**
 * Un motif d'écartement du catalogue (table prospect_dismiss_reason). Ce n'est
 * plus une constante : un motif inventé pendant une session de tri doit être là
 * à la suivante, c'est l'admin qui enrichit la liste depuis l'écran.
 */
export type DismissReason = { id: string; label: string };

/**
 * Le motif posé quand le repérage a cherché Instagram ET Facebook — web et
 * applications — sans rien trouver. Libellé du catalogue (prospect_dismiss_reason),
 * déjà employé à la main : sans cet écartement, les maisons fouillées en vain
 * restaient au vivier sans un mot, indiscernables de celles jamais regardées.
 */
export const NO_SOCIAL_DISMISS_REASON = "Aucun réseau social";

/** Filtre « écartés sans motif » — les écartements d'avant le catalogue. Une
 *  clé sentinelle plutôt que la chaîne vide, qui ne survit pas à une URL. */
export const NO_REASON_KEY = "__none__";

export const DISMISS_LABEL_MAX = 80;

/**
 * Un motif tapé à la main → l'étiquette qu'on enregistre, ou null si elle ne
 * tient pas debout. Miroir EXACT du check SQL de prospect_dismiss_reason : les
 * virgules et accolades casseraient le filtre PostgREST `cs.{…}` sur
 * dismissed_reasons, qui ne les échappe pas.
 */
export function normalizeDismissReasonLabel(value: string | null | undefined): string | null {
  const label = (value ?? "").replace(/\s+/g, " ").trim();
  if (!label || label.length > DISMISS_LABEL_MAX) return null;
  if (/[,{}"\\]/.test(label)) return null;
  return label;
}

/** Une page de la Base. Fixé côté serveur : le client ne le choisit pas. */
export const LEAD_PAGE_SIZE = 50;

export const LEAD_STATUSES = [
  { value: "pending", label: "À traiter" },
  { value: "promoted", label: "Au pipeline" },
  { value: "dismissed", label: "Écartés" },
  { value: "all", label: "Tous" },
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number]["value"];

export const LEAD_SORTS = [
  { value: "score", label: "Score décroissant" },
  { value: "name", label: "Nom A→Z" },
  { value: "city", label: "Ville" },
  // Une maison qui ouvre dans trois semaines n'a encore rien signé avec
  // personne : « à venir d'abord » est la vue la plus chaude du vivier.
  { value: "recent", label: "Ouverture : à venir, puis récentes" },
  { value: "oldest", label: "Ouverture : anciennes d'abord" },
  // Le travail de la routine quotidienne, du plus frais au plus ancien : sans
  // ces deux tris, les maisons suivies hier se noyaient dans le vivier.
  { value: "social", label: "Passage social : le plus récent" },
  { value: "links", label: "Repérage : le plus récent" },
  // La séquence de DM, du dernier message au plus ancien : c'est le tri des
  // vues « En séquence » et « Ont répondu ».
  { value: "dm", label: "Séquence DM : la plus récente" },
] as const;
export type LeadSort = (typeof LEAD_SORTS)[number]["value"];

/** Les deux tris de la colonne Ouverture, dans l'ordre où un clic les enchaîne. */
export const OPENING_SORTS = ["recent", "oldest"] as const;

type BadgeTone = "neutral" | "tomato" | "basil" | "amber";

/** Rendu du score, partagé par le tableau ET les puces de filtre pour qu'ils
 *  ne divergent jamais. 6 = le plus chaud. */
export const LEAD_SCORE_UI: Record<number, { tone: BadgeTone; solid: boolean; label: string }> = {
  6: { tone: "tomato", solid: true, label: "Aucun site et ouverte depuis moins de 18 mois" },
  5: { tone: "tomato", solid: false, label: "Aucun site, ou seulement sur une plateforme de livraison" },
  4: { tone: "amber", solid: false, label: "Lien de dépannage : Facebook, Instagram, Linktree…" },
  3: { tone: "neutral", solid: false, label: "À creuser" },
  2: { tone: "neutral", solid: false, label: "Constructeur tiers — il paie déjà quelque chose" },
  1: { tone: "neutral", solid: false, label: "Site propre — à écarter, sauf site visiblement mort" },
};

/**
 * Rendu de la colonne « Ouverture ». La date vient de SIRENE : elle peut être
 * à venir — une pizzeria qui n'a pas encore ouvert n'a signé avec personne,
 * c'est le lead le plus chaud du vivier, et le seul que le score ne voit pas.
 *
 * `today` est injectable pour que le test ne dépende pas du jour où il tourne.
 */
export type LeadOpening = {
  /** Date lisible, jj/mm/aaaa. */
  date: string;
  /** Ancienneté relative : « dans 3 semaines », « il y a 8 mois », « il y a 12 ans ». */
  age: string;
  /** Date future : la maison n'a pas encore ouvert ses portes. */
  upcoming: boolean;
  /** Ouverte depuis moins de 18 mois — le seuil du score 6. */
  young: boolean;
};

/** Nombre de mois entiers écoulés entre deux dates (négatif si `to` précède `from`). */
function monthsBetween(from: Date, to: Date): number {
  const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  return to.getUTCDate() < from.getUTCDate() ? months - 1 : months;
}

const DAY_MS = 86_400_000;

export function formatLeadOpening(openedOn: string | null | undefined, today: Date = new Date()): LeadOpening | null {
  if (!openedOn || !/^\d{4}-\d{2}-\d{2}$/.test(openedOn)) return null;
  const [y, m, d] = openedOn.split("-").map((part) => Number.parseInt(part, 10));
  const opened = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(opened.getTime())) return null;
  // Le jour courant en heure locale, ramené en UTC : sans ça, une ouverture du
  // jour se lit « demain » selon le fuseau.
  const ref = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));

  const days = Math.round((opened.getTime() - ref.getTime()) / DAY_MS);
  const months = days >= 0 ? monthsBetween(ref, opened) : monthsBetween(opened, ref);
  const date = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;

  if (days === 0) return { date, age: "aujourd'hui", upcoming: false, young: true };

  const span = Math.abs(days) < 31 ? plural(Math.abs(days), "jour") : months < 24 ? plural(months, "mois") : plural(Math.floor(months / 12), "an");
  return {
    date,
    age: days > 0 ? `dans ${span}` : `il y a ${span}`,
    upcoming: days > 0,
    young: days > 0 || months < 18,
  };
}

function plural(n: number, unit: "jour" | "mois" | "an"): string {
  if (unit === "mois") return `${n} mois`;
  return `${n} ${unit}${n > 1 ? "s" : ""}`;
}

/**
 * Rendu de la colonne « Fiche vérifiée » (la colonne `confidence` du classeur).
 * Elle ne dit RIEN du potentiel commercial — seulement si le croisement SIRENE
 * confirme que la maison existe sous ce nom, à cette adresse. C'était le grand
 * malentendu de l'écran : trois mots sans mode d'emploi.
 *
 * Partagé par le tableau et le filtre, pour qu'ils ne divergent jamais.
 */
export const CONFIDENCE_COLUMN_LABEL = "Fiche vérifiée";

export const CONFIDENCE_COLUMN_HELP =
  "Ce que dit le croisement SIRENE : la maison existe-t-elle bien sous ce nom, à cette adresse ? Ça ne dit rien de son site ni de son potentiel.";

export const LEAD_CONFIDENCE_UI: Record<string, { tone: BadgeTone; short: string; help: string }> = {
  "Confirmé (SIRENE)": {
    tone: "basil",
    short: "SIRENE ✓",
    help: "Nom et SIRET concordent : l'établissement est enregistré et en activité.",
  },
  Probable: {
    tone: "neutral",
    short: "Probable",
    help: "L'appariement est vraisemblable, rien ne le confirme — ouvre la fiche avant d'appeler.",
  },
  "À vérifier": {
    tone: "amber",
    short: "À vérifier",
    help: "Aucun appariement SIRENE : rien ne dit encore que c'est une pizzeria en activité.",
  },
};

/** Les 13 départements d'Occitanie. Les fiches limitrophes gardent leur code nu. */
export const DEPARTMENT_LABELS: Record<string, string> = {
  "09": "Ariège",
  "11": "Aude",
  "12": "Aveyron",
  "30": "Gard",
  "31": "Haute-Garonne",
  "32": "Gers",
  "34": "Hérault",
  "46": "Lot",
  "48": "Lozère",
  "65": "Hautes-Pyrénées",
  "66": "Pyrénées-Orientales",
  "81": "Tarn",
  "82": "Tarn-et-Garonne",
};

export function departmentLabel(code: string): string {
  return DEPARTMENT_LABELS[code] ? `${code} — ${DEPARTMENT_LABELS[code]}` : code;
}

/** Trois niveaux, parce que deux ne suffisent pas : « c'est bien eux », « ça
 *  leur ressemble », « je ne sais pas ». Seul le premier s'écrit tout seul. */
export const LINK_CONFIDENCES = ["haute", "moyenne", "faible"] as const;
export type LinkConfidence = (typeof LINK_CONFIDENCES)[number];

export type LinkFinding = {
  url: string;
  confidence: LinkConfidence;
  /** Ce qui a emporté la décision — montré tel quel à l'admin qui arbitre. */
  why: string;
};

/** Ce que la recherche assistée a trouvé pour un lead, canal par canal. */
export type LeadEnrichment = Partial<Record<LeadLinkField, LinkFinding>>;

/** Une ligne du vivier telle que l'affiche la Base. */
export type ProspectLeadRow = {
  id: string;
  source: ProspectLeadSource;
  score: number | null;
  segment: string | null;
  linkDetail: string | null;
  confidence: string | null;
  name: string;
  city: string | null;
  postalCode: string | null;
  /** Généré depuis le CP par la base — jamais écrit par le code. */
  department: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  managerName: string | null;
  openedOn: string | null;
  siret: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  notes: string | null;
  /** Non null = déjà au pipeline (état courant, à distinguer de promotedAt). */
  prospectId: string | null;
  promotedAt: string | null;
  dismissedAt: string | null;
  /** Motifs de l'écartement, du catalogue. Vide = écarté avant le catalogue. */
  dismissedReasons: string[];
  /** URL de liens refusés à la main : la recherche assistée ne les repropose plus. */
  rejectedLinks: string[];
  /** Date de la dernière fouille, tous réseaux confondus — null = jamais cherché. */
  enrichedAt: string | null;
  /** Instagram / Facebook cherché, compte trouvé ou non. Null = encore à chercher
   *  (si le lien manque) : c'est ce que lit la file de repérage. */
  igSearchedAt: string | null;
  fbSearchedAt: string | null;
  /** Trouvailles pas assez sûres pour être écrites : proposées, pas posées. */
  linkSuggestions: LeadEnrichment | null;
  /** Passage social — une date par geste et par réseau, null = pas encore fait. */
  igFollowedAt: string | null;
  igLikedAt: string | null;
  fbFollowedAt: string | null;
  fbLikedAt: string | null;
  /** Ce qui a bloqué : compte privé, lien mort, aucune publication… */
  socialNote: string | null;
  /** Séquence de DM Instagram (crm-dm.ts) — une date par étape, null = pas
   *  encore. dmPausedUntil passée = la fiche est revenue en file. */
  dmCommentedAt: string | null;
  dmSentAt: string | null;
  dmVariant: "A" | "B" | "C" | null;
  dmRelance1At: string | null;
  dmRelance2At: string | null;
  dmRepliedAt: string | null;
  dmPausedUntil: string | null;
  /** Séquences déjà menées à terme sans réponse. */
  dmCycle: number;
  /** IGSID appris à la première réponse, pour rattacher la conversation Meta. */
  dmIgsid: string | null;
  /** Ce qui a bloqué l'envoi : bouton Message absent, messagerie fermée… */
  dmNote: string | null;
  /** Séquence coupée à la main depuis la carte : plus aucun message automatique. */
  dmStoppedAt: string | null;
};

/* ---------------------------------------------------- Passage social */

/**
 * Les deux réseaux du passage social, et le champ où vit leur adresse validée.
 * `link_suggestions` et `rejected_links` n'entrent JAMAIS ici : ce sont des
 * pistes, pas des comptes — s'abonner sur la foi d'une piste ferait une trace
 * fausse.
 */
export const SOCIAL_NETWORKS = [
  {
    value: "instagram",
    label: "Instagram",
    urlField: "instagramUrl",
    urlColumn: "instagram_url",
    searchedField: "igSearchedAt",
    searchedColumn: "ig_searched_at",
  },
  {
    value: "facebook",
    label: "Facebook",
    urlField: "facebookUrl",
    urlColumn: "facebook_url",
    searchedField: "fbSearchedAt",
    searchedColumn: "fb_searched_at",
  },
] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number]["value"];

/**
 * Les réseaux qu'il reste à chercher sur une fiche : ni compte connu, ni
 * recherche déjà faite. Miroir EXACT du prédicat de prospect_lead_links_todo_idx
 * (migration 20260920120000) — vide = la fiche est sortie de la file de
 * repérage.
 *
 * Réseau par réseau, et non plus « une fouille pour la maison » : poser la
 * Page Facebook sortait la fiche de la file, et son Instagram n'était plus
 * jamais cherché.
 */
export function pendingLinkSearches(lead: Pick<ProspectLeadRow, "instagramUrl" | "facebookUrl" | "igSearchedAt" | "fbSearchedAt">): SocialNetwork[] {
  return SOCIAL_NETWORKS.filter((n) => !lead[n.urlField] && !lead[n.searchedField]).map((n) => n.value);
}

/**
 * Les quatre gestes du passage social, et la colonne que chacun horodate.
 * S'abonner puis aimer la dernière publication, sur chacun des deux réseaux :
 * le DM qui suit arrive d'un compte que le pizzaiolo a déjà vu passer.
 *
 * Chaque geste porte AUSSI le réseau dont il dépend, des deux côtés du miroir —
 * `urlColumn` pour le SQL, `urlField` pour l'écran. C'est ce qui évite qu'un
 * `gesture.startsWith("ig_")` recopié quelque part devienne la deuxième version
 * de la règle.
 */
export const SOCIAL_GESTURES = [
  {
    value: "ig_follow",
    network: "instagram",
    kind: "follow",
    column: "ig_followed_at",
    field: "igFollowedAt",
    urlColumn: "instagram_url",
    urlField: "instagramUrl",
    label: "abonné sur Instagram",
    short: "Abonné",
  },
  {
    value: "ig_like",
    network: "instagram",
    kind: "like",
    column: "ig_liked_at",
    field: "igLikedAt",
    urlColumn: "instagram_url",
    urlField: "instagramUrl",
    label: "dernier post Instagram aimé",
    short: "Dernier post aimé",
  },
  {
    value: "fb_follow",
    network: "facebook",
    kind: "follow",
    column: "fb_followed_at",
    field: "fbFollowedAt",
    urlColumn: "facebook_url",
    urlField: "facebookUrl",
    label: "abonné à la Page Facebook",
    short: "Abonné",
  },
  {
    value: "fb_like",
    network: "facebook",
    kind: "like",
    column: "fb_liked_at",
    field: "fbLikedAt",
    urlColumn: "facebook_url",
    urlField: "facebookUrl",
    label: "dernière publication Facebook aimée",
    short: "Dernière publication aimée",
  },
] as const;
export type SocialGesture = (typeof SOCIAL_GESTURES)[number]["value"];

/** La note de blocage tient en une ligne : c'est un mémo, pas un journal. */
export const SOCIAL_NOTE_MAX = 200;

/**
 * Ce qu'il reste à faire sur un lead, dans l'ordre du geste. Vide = le passage
 * est complet pour les réseaux qu'on lui connaît ; un lead sans aucun réseau
 * n'a rien à faire dans la file et rend vide lui aussi.
 */
export function pendingSocialGestures(lead: ProspectLeadRow): SocialGesture[] {
  return SOCIAL_GESTURES.filter((g) => lead[g.urlField] && !lead[g.field]).map((g) => g.value);
}

/**
 * L'état du passage social d'un lead. QUATRE états, et non trois, pour une
 * raison précise : « à faire » doit vouloir dire exactement ce que dit le
 * prédicat de prospect_lead_social_todo_idx — on ne s'est pas encore abonné.
 *
 * C'est cet index qui matérialise la file de prospection, et le filtre de la
 * liste s'appuie dessus. Si « à faire » englobait aussi « abonné mais rien
 * d'aimé », le filtre ne pourrait plus l'utiliser (le prédicat de la requête
 * n'impliquerait plus celui de l'index), et surtout la colonne afficherait
 * « à faire » sur des lignes que le filtre « à faire » ne ramène pas. Un état
 * intermédiaire nommé règle les deux d'un coup.
 *
 * Les quatre sont exclusifs et couvrent tout le vivier : none + todo + partial
 * + done = l'ensemble des fiches.
 */
export const SOCIAL_FILTERS = [
  { value: "todo", label: "À faire", short: "À faire", help: "On ne s'est pas encore abonné au compte de cette maison." },
  {
    value: "partial",
    label: "Abonné, reste à aimer",
    short: "Reste à aimer",
    help: "Abonné sur tous les réseaux connus, mais il reste une dernière publication à aimer.",
  },
  { value: "done", label: "Fait", short: "Fait", help: "Abonné et dernière publication aimée, sur tous les réseaux qu'on lui connaît." },
  {
    value: "none",
    label: "Aucun réseau connu",
    short: "Pas de compte connu",
    help: "Ni Instagram ni Facebook sur cette fiche : rien à faire tant qu'on ne lui en trouve pas un.",
  },
] as const;
export type SocialFilter = (typeof SOCIAL_FILTERS)[number]["value"];

export function socialStatus(lead: ProspectLeadRow): SocialFilter {
  if (!SOCIAL_NETWORKS.some((n) => lead[n.urlField])) return "none";
  const pending = pendingSocialGestures(lead);
  if (!pending.length) return "done";
  // L'abonnement d'abord : c'est lui que la file du MCP réclame, et c'est lui
  // qui fait qu'on n'arrive plus en inconnu.
  return pending.some((g) => SOCIAL_GESTURES.find((spec) => spec.value === g)?.kind === "follow") ? "todo" : "partial";
}

/**
 * L'horodatage d'un geste, tel qu'on le relit sur la fiche. Les colonnes sont
 * en timestamptz : sans le fuseau explicite, un geste de 00h30 à Paris se
 * relirait la veille sur une machine réglée sur UTC — et c'est justement
 * « quand » qu'on vient chercher.
 */
export const SOCIAL_TZ = "Europe/Paris";

export function formatSocialAt(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: SOCIAL_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(at)
    .replace(/[\u202f\u00a0]/g, " ");
}

/**
 * Le dernier geste du passage social d'un lead. Miroir EXACT de la colonne
 * générée social_at (migration 20260919120000) : greatest() des quatre dates,
 * null si aucun geste. Recalculé ici plutôt que lu, pour que la Base continue
 * de s'afficher sur une base où la migration n'est pas encore passée.
 */
export function lastSocialAt(lead: Pick<ProspectLeadRow, "igFollowedAt" | "igLikedAt" | "fbFollowedAt" | "fbLikedAt">): string | null {
  let last: string | null = null;
  let lastMs = -Infinity;
  for (const iso of [lead.igFollowedAt, lead.igLikedAt, lead.fbFollowedAt, lead.fbLikedAt]) {
    const ms = iso ? new Date(iso).getTime() : Number.NaN;
    if (Number.isFinite(ms) && ms > lastMs) {
      last = iso;
      lastMs = ms;
    }
  }
  return last;
}

/** Les morceaux d'une date vue depuis Paris — un geste de 00h30 appartient au
 *  jour qui commence, pas à la veille UTC. */
function parisParts(at: Date): { y: number; m: number; d: number; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: SOCIAL_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day), time: `${parts.hour}:${parts.minute}` };
}

/**
 * Minuit à Paris, `daysAgo` jours avant aujourd'hui, en ISO UTC. C'est la borne
 * des vues « aujourd'hui » et « 7 jours » : une fenêtre glissante de 24 h
 * perdrait la session de 9 h dès le lendemain 10 h.
 *
 * Le décalage se lit à 00:00 UTC du jour visé — une heure avant tout changement
 * d'heure européen (01:00 UTC), et donc le même qu'à minuit Paris.
 */
export function parisDayStart(daysAgo: number, now: Date = new Date()): string {
  const { y, m, d } = parisParts(now);
  const day = new Date(Date.UTC(y, m - 1, d - daysAgo));
  const zone =
    new Intl.DateTimeFormat("en-US", { timeZone: SOCIAL_TZ, timeZoneName: "longOffset" })
      .formatToParts(day)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  // « GMT+02:00 », ou « GMT » tout court quand le décalage est nul.
  const offset = zone.replace("GMT", "") || "+00:00";
  return new Date(`${day.toISOString().slice(0, 10)}T00:00:00${offset}`).toISOString();
}

/**
 * Quand a eu lieu un geste, dit comme on le dirait : « aujourd'hui 10:32 »,
 * « hier 18:05 », puis la date seule. C'est ce qui permet de repérer d'un coup
 * d'œil la session du matin dans la colonne.
 */
export function formatActivityAt(iso: string | null | undefined, now: Date = new Date()): { text: string; today: boolean } | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const p = parisParts(at);
  const t = parisParts(now);
  const days = Math.round((Date.UTC(t.y, t.m - 1, t.d) - Date.UTC(p.y, p.m - 1, p.d)) / DAY_MS);
  if (days === 0) return { text: `aujourd'hui ${p.time}`, today: true };
  if (days === 1) return { text: `hier ${p.time}`, today: false };
  const date = `${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}`;
  return { text: p.y === t.y ? date : `${date}/${p.y}`, today: false };
}

/**
 * Les vues « travail récent » de la Base : ce que la routine quotidienne a fait,
 * et donc à qui écrire. Chacune pose un filtre ET le tri qui va avec — une vue
 * « suivis aujourd'hui » rangée par score se relirait comme un tas.
 *
 * `days` compte en jours calendaires à Paris, aujourd'hui compris ; null = sans
 * borne (tous ceux qui ont déjà reçu un geste).
 */
export const LEAD_RECENT_VIEWS = [
  {
    value: "social_today",
    label: "Suivis aujourd'hui",
    kind: "social",
    days: 1,
    help: "Les maisons auxquelles on s'est abonné ou dont on a aimé une publication aujourd'hui.",
  },
  {
    value: "social_week",
    label: "Suivis sur 7 jours",
    kind: "social",
    days: 7,
    help: "Le passage social des sept derniers jours, du plus récent au plus ancien.",
  },
  {
    value: "social_all",
    label: "Tous les suivis",
    kind: "social",
    days: null,
    help: "Toutes les maisons où l'on s'est déjà présenté : elles ont vu passer Forneria, ce sont elles qu'on contacte en premier.",
  },
  {
    value: "links_today",
    label: "Fouillées aujourd'hui",
    kind: "links",
    days: 1,
    help: "Les maisons dont on a cherché les comptes Instagram et Facebook aujourd'hui, trouvés ou non.",
  },
] as const;
export type LeadRecentView = (typeof LEAD_RECENT_VIEWS)[number]["value"];

/* ------------------------------------------- Repérage : la recherche au nom seul */

/** Les mots qui ne disent pas QUELLE maison : ils ne suffisent pas à faire d'une
 *  requête une recherche du nom. */
const GENERIC_NAME_WORDS = new Set([
  "pizzeria", "pizzerias", "pizza", "pizzas", "restaurant", "resto", "snack", "camion", "food", "truck",
  "chez", "le", "la", "les", "l", "de", "du", "des", "d", "et", "au", "aux", "a", "en", "the", "and", "da", "di", "e",
]);

function searchTokens(value: string | null | undefined): string[] {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
}

/**
 * Parmi les recherches tapées dans Instagram ou Facebook, y en a-t-il une qui
 * cherche la maison PAR SON NOM SEUL ?
 *
 * C'est la requête qui trouve le plus : beaucoup de comptes n'ont aucune
 * localisation, et ajouter la ville les fait disparaître des résultats. Le
 * 15/09/2026, « pasta focaccia capendu » puis « pastaefocaccia » ont suffi à
 * déclarer Pasta & Focaccia introuvable — et à l'écarter — alors que « pasta
 * focaccia » tapé seul donnait le compte en premier.
 *
 * Une requête compte si elle contient au moins un mot distinctif du nom (en
 * mot entier : « pastaefocaccia » est un handle deviné, pas le nom) et aucun
 * mot de la ville ni le code postal. Un nom fait seulement de mots génériques
 * (« Pizzeria ») n'a pas de mot distinctif : toute requête sans la ville compte.
 */
export function hasNameOnlySearch(
  lead: Pick<ProspectLeadRow, "name" | "city" | "postalCode">,
  queries: readonly string[] | null | undefined,
): boolean {
  const nameTokens = searchTokens(lead.name);
  const distinctive = nameTokens.filter((t) => !GENERIC_NAME_WORDS.has(t));
  // Un mot de la ville qui est aussi dans le nom (« Pizza Saint-Jean » à
  // Saint-Jean-de-Védas) appartient au nom : il ne disqualifie pas la requête.
  const place = new Set([
    ...searchTokens(lead.city).filter((t) => t.length >= 3 && !GENERIC_NAME_WORDS.has(t) && !nameTokens.includes(t)),
    ...searchTokens(lead.postalCode),
  ]);
  return (queries ?? []).some((query) => {
    const tokens = searchTokens(query);
    if (!tokens.length || tokens.some((t) => place.has(t))) return false;
    return distinctive.length === 0 || tokens.some((t) => distinctive.includes(t));
  });
}

/** Ce qu'un import envoie au serveur — qui re-normalise tout de son côté. */
export type ProspectLeadInput = {
  source: ProspectLeadSource;
  score: number | null;
  segment: string | null;
  linkDetail: string | null;
  confidence: string | null;
  name: string;
  city: string | null;
  postalCode: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  managerName: string | null;
  openedOn: string | null;
  siret: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
};

export type ProspectLeadQuery = {
  q?: string;
  department?: string;
  scores?: number[];
  segment?: string;
  confidence?: string;
  /** Vue « Écartés » seulement. NO_REASON_KEY = ceux qui n'en portent aucun. */
  dismissReason?: string;
  source?: ProspectLeadSource;
  withPhone?: boolean;
  /** Défaut "pending" : l'écran sert à trouver du travail restant. */
  status?: LeadStatus;
  /** Passage social : à faire · fait · aucun réseau connu. */
  social?: SocialFilter;
  /** Vue « travail récent » : ce que la routine a fait aujourd'hui, cette semaine… */
  recent?: LeadRecentView;
  /** Vue de la séquence de DM : à commencer, en séquence, ont répondu, en pause. */
  dm?: DmView;
  sort?: LeadSort;
  /** 0-indexée. */
  page?: number;
};

/**
 * Sur quel réseau on peut frapper. Quatre nombres EXCLUSIFS qui s'additionnent
 * au vivier vivant : une maison n'est comptée qu'une fois.
 */
export type LeadNetworkFacets = {
  /** Instagram seul. */
  instagram: number;
  /** Facebook seul. */
  facebook: number;
  /** Les deux comptes sont connus. */
  both: number;
  /** Ni l'un ni l'autre : rien à faire tant qu'on ne lui en trouve pas un. */
  none: number;
};

/**
 * La case de la répartition où tombe un lead — miroir EXACT du CASE de
 * prospect_lead_facets (migration 20260907120000). L'écran s'en sert pour
 * savoir si une correction de lien déplace les compteurs : eux viennent du
 * serveur, et rien ne les rejoue tout seul.
 *
 * Le SQL teste `is not null` là où l'on teste la véracité : une URL vide
 * n'existe pas en base, normalizeLeadUrl écrit null.
 */
export function leadNetworkKey(lead: Pick<ProspectLeadRow, "instagramUrl" | "facebookUrl">): keyof LeadNetworkFacets {
  if (lead.instagramUrl && lead.facebookUrl) return "both";
  if (lead.instagramUrl) return "instagram";
  if (lead.facebookUrl) return "facebook";
  return "none";
}

/**
 * L'ordre de lecture de la répartition : les deux réseaux, le cumul, le reste à
 * trouver. Partagé par l'écran et le rendu MCP, pour qu'ils ne divergent pas.
 *
 * Deux libellés parce qu'on les lit de deux façons : `label` en liste (« Les
 * deux : 412 »), `phrase` dans la ligne de l'écran (« 412 sur les deux ») — et
 * « sans compte repéré » ne se met pas derrière un « sur ».
 */
export const LEAD_NETWORKS_UI = [
  { key: "instagram", label: "Instagram seul", phrase: "sur Instagram seul" },
  { key: "facebook", label: "Facebook seul", phrase: "sur Facebook seul" },
  { key: "both", label: "Les deux", phrase: "sur les deux" },
  { key: "none", label: "Aucun compte repéré", phrase: "sans compte repéré" },
] as const satisfies readonly { key: keyof LeadNetworkFacets; label: string; phrase: string }[];

export type ProspectLeadFacets = {
  total: number;
  pending: number;
  promoted: number;
  dismissed: number;
  byScore: { value: number; count: number }[];
  bySegment: { value: string; count: number }[];
  byConfidence: { value: string; count: number }[];
  bySource: { value: ProspectLeadSource; count: number }[];
  byDepartment: { code: string; label: string; count: number }[];
  /** Sur les leads ÉCARTÉS (les autres facettes portent sur le vivier à traiter). */
  byDismissReason: { value: string; count: number }[];
  /**
   * Réseaux repérés sur le vivier VIVANT : écartées exclues, cartes du pipeline
   * comprises — c'est le périmètre du passage social, pas celui des facettes de
   * filtre ci-dessus (qui portent sur le vivier à traiter).
   */
  network: LeadNetworkFacets;
  /** Une par vue « travail récent », sur le périmètre par défaut de l'écran
   *  (vivier à traiter, pizzerias) — le nombre de lignes que la vue ramène. */
  recent: Record<LeadRecentView, number>;
  /** Une par vue de la séquence de DM, sur le vivier vivant (pizzerias, écartées
   *  exclues, cartes comprises) — là aussi le nombre de lignes que la vue ramène. */
  dm: Record<DmView, number>;
};

/* ------------------------------------------------------------- Clés */

/** Minuscules, sans accents ni ponctuation : « L' Atelier Pizza » et
 *  « L'Atelier  Pizza » doivent tomber sur la même clé. */
function normalizeKeyPart(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Clé d'import : ce qui fait qu'une fiche est « la même » d'une extraction à
 *  l'autre. L'adresse en fait partie — deux pizzerias homonymes d'une même
 *  ville sont deux établissements. */
export function leadImportKey(name: string, postalCode?: string | null, address?: string | null): string {
  return [normalizeKeyPart(name), normalizeKeyPart(postalCode), normalizeKeyPart(address)].join("|");
}

/** Clé de rapprochement lead ↔ carte déjà saisie à la main : nom + CP. Sans
 *  l'adresse, dont le libellé diverge entre Google et une saisie manuelle. */
export function leadMatchKey(name: string, postalCode?: string | null): string {
  return [normalizeKeyPart(name), normalizeKeyPart(postalCode)].join("|");
}

/* -------------------------------------------------- Lecture d'une feuille */

/** En-tête du classeur → champ. Le mapping se fait par NOM : la feuille
 *  « Réserve à vérifier » n'a pas la colonne Facebook, les positions glissent. */
const HEADER_MAP: Record<string, keyof ProspectLeadInput> = {
  score: "score",
  segment: "segment",
  "detail lien": "linkDetail",
  confiance: "confidence",
  nom: "name",
  ville: "city",
  cp: "postalCode",
  "code postal": "postalCode",
  adresse: "address",
  telephone: "phone",
  tel: "phone",
  "site web": "website",
  site: "website",
  gerant: "managerName",
  ouverture: "openedOn",
  siret: "siret",
  facebook: "facebookUrl",
  instagram: "instagramUrl",
};

/** Colonnes de travail du classeur, sciemment laissées de côté : le suivi
 *  appartient au pipeline une fois le lead promu, et la note d'un lead est
 *  celle de l'admin — un ré-import ne doit pas l'effacer. Connues, donc jamais
 *  signalées comme inconnues. */
const IGNORED_HEADERS = new Set(["statut dm", "date dm", "notes"]);

/** Longueurs de garde : la base est en `text`, mais un fichier délirant ne doit
 *  pas faire d'une ligne un pavé. */
const MAX_LENGTH: Partial<Record<keyof ProspectLeadInput, number>> = {
  name: 200,
  city: 120,
  address: 300,
  phone: 40,
  website: 2000,
  managerName: 120,
  siret: 20,
  facebookUrl: 2000,
  instagramUrl: 2000,
  segment: 80,
  linkDetail: 80,
  confidence: 80,
};

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Les valeurs arrivent en texte d'un classeur, mais déjà typées d'un
 *  ré-import côté serveur : on accepte les deux. */
type RawValue = string | number | null | undefined;

function cleanText(value: RawValue, max: number): string | null {
  const trimmed = String(value ?? "").replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/** Le classeur écrit des dates ISO. Tout autre format part à null plutôt que de
 *  faire échouer l'insert sur une colonne `date`. */
function cleanDate(value: RawValue): string | null {
  const trimmed = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function cleanScore(value: RawValue): number | null {
  const n = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isFinite(n) ? n : null;
}

/** Une fiche brute (déjà mappée) → une ligne prête à insérer, ou null si elle
 *  n'a pas de nom (une ligne sans nom n'est pas un prospect). */
export function normalizeLeadInput(raw: Partial<Record<keyof ProspectLeadInput, RawValue>>, source: ProspectLeadSource): ProspectLeadInput | null {
  const name = cleanText(raw.name, MAX_LENGTH.name!);
  if (!name) return null;
  return {
    source,
    name,
    score: cleanScore(raw.score),
    segment: cleanText(raw.segment, MAX_LENGTH.segment!),
    linkDetail: cleanText(raw.linkDetail, MAX_LENGTH.linkDetail!),
    confidence: cleanText(raw.confidence, MAX_LENGTH.confidence!),
    city: cleanText(raw.city, MAX_LENGTH.city!),
    postalCode: cleanText(raw.postalCode, 10),
    address: cleanText(raw.address, MAX_LENGTH.address!),
    phone: cleanText(raw.phone, MAX_LENGTH.phone!),
    website: cleanText(raw.website, MAX_LENGTH.website!),
    managerName: cleanText(raw.managerName, MAX_LENGTH.managerName!),
    openedOn: cleanDate(raw.openedOn),
    siret: cleanText(raw.siret, MAX_LENGTH.siret!),
    facebookUrl: cleanText(raw.facebookUrl, MAX_LENGTH.facebookUrl!),
    instagramUrl: cleanText(raw.instagramUrl, MAX_LENGTH.instagramUrl!),
  };
}

/** Les trois liens que l'admin peut corriger à la main depuis la Base. Un
 *  ré-import les COMPLÈTE sans jamais les effacer : le classeur laisse la
 *  colonne Instagram vide, c'est à nous de la remplir. */
export const LEAD_LINK_FIELDS = ["website", "instagramUrl", "facebookUrl"] as const;
export type LeadLinkField = (typeof LEAD_LINK_FIELDS)[number];

export const LEAD_LINK_LABELS: Record<LeadLinkField, string> = {
  website: "Site web",
  instagramUrl: "Instagram",
  facebookUrl: "Facebook",
};

/** Une URL saisie à la main arrive rarement complète : « instagram.com/x » et
 *  « @x » doivent devenir des liens cliquables, le vide doit devenir null. */
export function normalizeLeadUrl(value: string | null | undefined, field: LeadLinkField = "website"): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (/^@[\w.]+$/.test(raw)) {
    if (field === "instagramUrl") return `https://www.instagram.com/${raw.slice(1)}`;
    if (field === "facebookUrl") return `https://www.facebook.com/${raw.slice(1)}`;
  }
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, "")}`;
  try {
    return new URL(withScheme).toString().slice(0, 2000);
  } catch {
    return null;
  }
}

/** Recherche Google prête à ouvrir : le premier geste du repérage, quand la
 *  fiche n'a ni site ni réseau et qu'il faut aller voir ce qui existe. La ville
 *  lève l'ambiguïté des « Pizzeria » et des « La Dolce Vita », dont le classeur
 *  compte des dizaines. */
export function leadSearchUrl(lead: { name: string; city?: string | null; postalCode?: string | null }): string {
  const where = lead.city ?? lead.postalCode ?? "";
  return `https://www.google.com/search?q=${encodeURIComponent(`${lead.name} ${where}`.trim())}`;
}

/** Une fiche normalisée → la ligne à insérer. Volontairement SANS
 *  prospect_id / promoted_at / dismissed_at / first_seen_at : PostgREST ne met
 *  à jour que les colonnes présentes, donc un ré-import rafraîchit la donnée
 *  d'extraction et laisse intact le travail de tri déjà fait. */
export function leadInsertRow(lead: ProspectLeadInput) {
  return {
    source: lead.source,
    import_key: leadImportKey(lead.name, lead.postalCode, lead.address),
    score: lead.score,
    segment: lead.segment,
    link_detail: lead.linkDetail,
    confidence: lead.confidence,
    name: lead.name,
    city: lead.city,
    postal_code: lead.postalCode,
    address: lead.address,
    phone: lead.phone,
    website: lead.website,
    manager_name: lead.managerName,
    opened_on: lead.openedOn,
    siret: lead.siret,
    facebook_url: lead.facebookUrl,
    instagram_url: lead.instagramUrl,
  };
}

/** « Réserve à vérifier » → 'reserve'. Le nom de la feuille fait foi ; le
 *  paramètre ne sert qu'aux CSV, qui n'en ont pas. */
export function sourceFromSheetName(sheetName: string, fallback: ProspectLeadSource = "prospects"): ProspectLeadSource {
  return normalizeHeader(sheetName).includes("reserve") ? "reserve" : fallback;
}

/** Une feuille du classeur → des lignes prêtes à insérer. */
export function parseLeadSheet(
  sheet: Sheet,
  fallbackSource: ProspectLeadSource = "prospects",
): { source: ProspectLeadSource; rows: ProspectLeadInput[]; ignoredHeaders: string[]; skipped: number } {
  const source = sourceFromSheetName(sheet.name, fallbackSource);
  const header = sheet.rows[0] ?? [];
  const columns = new Map<number, keyof ProspectLeadInput>();
  const ignoredHeaders: string[] = [];

  header.forEach((raw, index) => {
    const key = normalizeHeader(raw);
    if (!key) return;
    const field = HEADER_MAP[key];
    if (field) columns.set(index, field);
    else if (!IGNORED_HEADERS.has(key)) ignoredHeaders.push(raw.trim());
  });

  const rows: ProspectLeadInput[] = [];
  let skipped = 0;
  for (const cells of sheet.rows.slice(1)) {
    if (!cells.length) continue;
    const raw: Partial<Record<keyof ProspectLeadInput, RawValue>> = {};
    for (const [index, field] of columns) raw[field] = cells[index] ?? "";
    const lead = normalizeLeadInput(raw, source);
    if (lead) rows.push(lead);
    else skipped += 1;
  }
  return { source, rows, ignoredHeaders, skipped };
}

/** Le classeur a-t-il l'air d'être une extraction de leads ? Sert à écarter un
 *  fichier déposé par erreur avant d'envoyer 6 000 lignes au serveur. */
export function looksLikeLeadSheet(sheet: Sheet): boolean {
  const header = (sheet.rows[0] ?? []).map(normalizeHeader);
  return header.includes("nom") && (header.includes("ville") || header.includes("cp"));
}
