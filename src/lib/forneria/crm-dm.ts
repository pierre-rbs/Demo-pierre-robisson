/**
 * Forneria — la séquence de DM Instagram : le modèle, sans base ni réseau.
 *
 * Après le passage social (s'abonner, aimer), on écrit. Une séquence par
 * pizzeria, quatre contacts au plus, dix jours :
 *
 *   J-1 commentaire → J0 premier DM → J+3 relance 1 → J+8 relance 2
 *   → J+10 sans réponse : pause de deux mois, puis retour en file.
 *
 * Ce module dit CE QUE LA SÉQUENCE DEMANDE aujourd'hui pour une fiche, et ce
 * qu'un texte a le droit de contenir. Il ne lit rien et n'écrit rien : la
 * file vit dans crm.ts (listDmQueue), les écritures dans prospection-store.ts,
 * l'orchestration dans la skill `forneria-dm-pilotes` du plugin. Pas de
 * `server-only` : les mêmes règles servent l'écran et les tests.
 *
 * Les valeurs (3, 8, 10 jours, 60 jours de pause, 380 signes) sortent du plan
 * de prospection du 21/09/2026, les 200 signes de la question du 08/10/2026 ;
 * elles font foi ici et nulle part ailleurs.
 */
import type { ProspectLeadRow } from "./crm-leads";
import { slotInstantUtc } from "./time";

/* -------------------------------------------------------------- Variantes */

/** Les trois premiers messages du plan. */
export const DM_VARIANTS = [
  { value: "A", label: "l'offre directe" },
  { value: "B", label: "le chiffre" },
  { value: "C", label: "la question seule" },
] as const;
export type DmVariant = (typeof DM_VARIANTS)[number]["value"];

/**
 * La variante que la file demande. Le 23/09/2026, les cinq premiers DM (A et
 * B, quatre paragraphes, 480 signes) sonnaient comme une pub dans les
 * « Demandes de messages » : sur Instagram, le premier message cherche une
 * réponse, pas une vente. C part donc par défaut ; l'offre suit, de la main de
 * Pierre, une fois qu'ils ont répondu. A et B restent acceptées par l'outil.
 */
export const DM_DEFAULT_VARIANT: DmVariant = "C";

/**
 * La variante C, depuis le 08/10/2026 : le fil de la veille, puis la question,
 * rien d'autre. Une pizzeria a répondu « j'ai pas tout compris à votre
 * message » à un DM de quatre phrases : un détail de leur compte redit après
 * le commentaire, Pierre présenté trop tôt, et une question tordue (« avec le
 * numéro dans votre bio, les commandes à emporter, c'est tout par téléphone
 * aujourd'hui ? »). La question reposée seule — « Actuellement, vous prenez
 * toutes les commandes au téléphone ? » — se comprend du premier coup. Pierre
 * se présente dans le second message, après leur réponse.
 */
export const DM_QUESTION = {
  max: 200,
  /** Le fil de la veille, puis la question : deux phrases, un « Bonjour, » ne compte pas. */
  maxSentences: 2,
  example: "Actuellement, vous prenez toutes les commandes au téléphone ?",
} as const;

/** Qui écrit : le second message le dit, le premier jamais. */
const PRESENTATION_RE = /\bpierre\b|forneria|magalas|\bsites?\b|\bje (?:fais|d[ée]veloppe|cr[ée]e|monte)\b/i;
/** Pierre s'est présenté : « je suis Pierre », « je fais des sites de commande ». */
export const DM_PRESENTED_RE = /\bje suis pierre\b|\bje (?:fais|d[ée]veloppe|cr[ée]e|monte)\b[^.?!]{0,60}\bsites?\b/i;

/* ------------------------------------------------------------- Messages */

/**
 * Les six sortes de messages, et la longueur que chacune tolère. Le premier
 * DM se lit d'un coup d'œil, dans la liste des demandes : 380 signes pour les
 * variantes A et B, 200 pour la question (DM_QUESTION). Le
 * commentaire est une phrase. Les deux derniers ne sont pas de la routine :
 * `entrant` est ce que la pizzeria écrit, `sortant` ce que Pierre lui répond.
 */
export const DM_KINDS = [
  { value: "commentaire", label: "commentaire de la veille", column: "dm_commented_at", max: 200 },
  { value: "dm", label: "premier DM", column: "dm_sent_at", max: 380 },
  { value: "relance1", label: "relance 1", column: "dm_relance1_at", max: 500 },
  { value: "relance2", label: "relance 2", column: "dm_relance2_at", max: 400 },
  { value: "entrant", label: "réponse reçue", column: null, max: 4000 },
  { value: "sortant", label: "réponse envoyée", column: null, max: 4000 },
] as const;
export type DmKind = (typeof DM_KINDS)[number]["value"];

/** Les messages que la routine ENVOIE, dans l'ordre de la séquence. */
export const DM_OUTBOUND_KINDS = ["commentaire", "dm", "relance1", "relance2"] as const satisfies readonly DmKind[];
export type DmOutboundKind = (typeof DM_OUTBOUND_KINDS)[number];

export function dmKindLabel(kind: string): string {
  return DM_KINDS.find((k) => k.value === kind)?.label ?? kind;
}

/* -------------------------------------------------------------- Rythme */

export const DM_SEQUENCE = {
  /** Le commentaire doit dater de la veille : posé il y a moins de 18 h, on attend. */
  commentMinHours: 18,
  relance1Days: 3,
  relance2Days: 8,
  /** Sans réponse à J+10, on arrête. */
  pauseAfterDays: 10,
  /** Deux mois de silence avant de revenir avec un autre angle. */
  pauseDays: 60,
  /** Un brouillon qui n'est pas parti dans les 3 jours n'est plus d'actualité. */
  draftMaxDays: 3,
} as const;

/** Cinq maisons par jour au départ ; l'outil accepte jusqu'à dix. */
export const DM_DAILY_DEFAULT = 5;
export const DM_DAILY_MAX = 10;
/** Comme social_note : un mémo, pas un journal. */
export const DM_NOTE_MAX = 200;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type DmFields = Pick<
  ProspectLeadRow,
  | "instagramUrl"
  | "igFollowedAt"
  | "dismissedAt"
  | "dmCommentedAt"
  | "dmSentAt"
  | "dmRelance1At"
  | "dmRelance2At"
  | "dmRepliedAt"
  | "dmPausedUntil"
  | "dmStoppedAt"
>;

const ms = (iso: string | null | undefined): number | null => (iso ? new Date(iso).getTime() : null);

/** La pause court encore. */
export function dmPaused(lead: Pick<DmFields, "dmPausedUntil">, now: Date = new Date()): boolean {
  const until = ms(lead.dmPausedUntil);
  return until != null && until > now.getTime();
}

/**
 * Pierre a coupé la séquence à la main, depuis la carte : la maison a appelé,
 * on s'est vus, elle a répondu ailleurs qu'en DM. Plus rien d'automatique ne
 * part, et la fiche ne revient pas en file — jusqu'à ce qu'il la rouvre.
 */
export function dmStopped(lead: Pick<DmFields, "dmStoppedAt">): boolean {
  return !!lead.dmStoppedAt;
}

/**
 * Où en est la séquence d'une fiche, en un mot. Huit états, exclusifs :
 * `coupe` (arrêtée à la main, prime sur tout le reste), `jamais` (rien n'a été
 * fait, ou la pause est finie et la fiche est revenue en file), `pause`,
 * `repondu`, puis l'étape atteinte.
 */
export type DmStage = "jamais" | "commente" | "ecrit" | "relance1" | "relance2" | "repondu" | "pause" | "coupe";

export function dmStage(lead: DmFields, now: Date = new Date()): DmStage {
  if (dmStopped(lead)) return "coupe";
  if (dmPaused(lead, now)) return "pause";
  // Pause passée : la séquence précédente ne compte plus, la fiche est vierge.
  if (lead.dmPausedUntil) return "jamais";
  if (lead.dmRepliedAt) return "repondu";
  if (lead.dmRelance2At) return "relance2";
  if (lead.dmRelance1At) return "relance1";
  if (lead.dmSentAt) return "ecrit";
  if (lead.dmCommentedAt) return "commente";
  return "jamais";
}

/**
 * Ce que la séquence demande AUJOURD'HUI pour cette fiche : le prochain message
 * à envoyer, `pause` quand elle est épuisée, ou rien (pas encore l'heure, déjà
 * répondu, en pause). Le commentaire n'en fait pas partie : c'est un CHOIX de
 * la routine (dmCandidate), pas une échéance.
 */
export type DmDue = "dm" | "relance1" | "relance2" | "pause";

export function dmDue(lead: DmFields, now: Date = new Date()): DmDue | null {
  if (dmStopped(lead) || dmPaused(lead, now) || lead.dmRepliedAt) return null;
  const t = now.getTime();
  if (!lead.dmSentAt) {
    const commented = ms(lead.dmCommentedAt);
    // Une pause finie remet la fiche à zéro : son ancien commentaire ne vaut plus.
    if (commented == null || lead.dmPausedUntil) return null;
    return t - commented >= DM_SEQUENCE.commentMinHours * HOUR_MS ? "dm" : null;
  }
  const sent = ms(lead.dmSentAt)!;
  if (!lead.dmRelance1At) return t - sent >= DM_SEQUENCE.relance1Days * DAY_MS ? "relance1" : null;
  if (!lead.dmRelance2At) return t - sent >= DM_SEQUENCE.relance2Days * DAY_MS ? "relance2" : null;
  return t - sent >= DM_SEQUENCE.pauseAfterDays * DAY_MS ? "pause" : null;
}

/**
 * Une fiche qu'on peut COMMENCER aujourd'hui (lui poser le commentaire de la
 * veille) : un compte Instagram connu, qu'on suit déjà, pas écartée ni coupée,
 * et soit jamais approchée, soit revenue de pause. Miroir du filtre PostgREST
 * de listDmQueue (crm.ts) : si l'un bouge, l'autre suit.
 */
export function dmCandidate(lead: DmFields, now: Date = new Date()): boolean {
  if (!lead.instagramUrl || !lead.igFollowedAt || lead.dismissedAt || dmStopped(lead)) return false;
  if (lead.dmPausedUntil) return !dmPaused(lead, now);
  return !lead.dmCommentedAt && !lead.dmSentAt;
}

/**
 * Ce que l'écran Base sait montrer de la séquence : quatre vues, exclusives
 * sur le vivier vivant (écartées exclues, cartes du pipeline comprises — une
 * maison en séquence a sa carte). Miroir des filtres PostgREST de
 * `dmViewFilter` (crm.ts) : si l'un bouge, l'autre suit.
 */
export const DM_VIEWS = [
  {
    value: "dm_a_commencer",
    label: "À commencer",
    help: "Suivies sur Instagram et jamais approchées, ou revenues de pause : la file où la routine prend ses cinq maisons du jour.",
  },
  {
    value: "dm_en_sequence",
    label: "En séquence",
    help: "Commentaire posé ou DM envoyé, pas encore de réponse : les relances suivent d'elles-mêmes à J+3 et J+8.",
  },
  {
    value: "dm_repondu",
    label: "Ont répondu",
    help: "La pizzeria a écrit : plus de relance, la conversation continue sur sa carte du pipeline.",
  },
  {
    value: "dm_pause",
    label: "En pause",
    help: "Deux relances sans réponse, ou envoi impossible : on n'écrit plus pendant deux mois, puis la maison revient dans la file. Les séquences coupées à la main depuis la carte y sont aussi, sans date de retour.",
  },
] as const;
export type DmView = (typeof DM_VIEWS)[number]["value"];

/** Comment chaque étape se lit dans une cellule du tableau. */
export const DM_STAGE_UI: Record<DmStage, { short: string; help: string }> = {
  jamais: { short: "—", help: "Pas encore écrit." },
  commente: { short: "Commentée", help: "Le commentaire de la veille est posé : le premier DM part au prochain passage de la routine." },
  ecrit: { short: "DM envoyé", help: "Premier DM parti, pas encore de réponse. Relance 1 à J+3." },
  relance1: { short: "Relance 1", help: "Première relance partie, toujours rien. Relance 2 à J+8." },
  relance2: { short: "Relance 2", help: "Message de sortie parti. Sans réponse à J+10, la maison passe en pause deux mois." },
  repondu: { short: "A répondu", help: "La pizzeria a écrit : la conversation est sur sa carte du pipeline." },
  pause: { short: "En pause", help: "On n'écrit plus jusqu'à cette date ; la maison reviendra dans la file avec un autre angle." },
  coupe: { short: "Coupée", help: "Séquence coupée à la main depuis la carte : plus aucun message automatique, tant qu'elle n'est pas reprise." },
};

/** Le bilan des variantes, tel que l'écran et le MCP le lisent. */
export type DmStats = {
  byVariant: { variant: DmVariant; sent: number; replied: number }[];
  comments: number;
  dms: number;
  relances: number;
  replies: number;
  paused: number;
  inSequence: number;
  /** Les sept derniers jours : commentaires, DM, relances, réponses. */
  week: { comments: number; dms: number; relances: number; replies: number };
};

/** L'état de la séquence, dit en une ligne pour la fiche et les files. */
export function dmStateLine(lead: DmFields & Pick<ProspectLeadRow, "dmVariant" | "dmCycle" | "dmNote">, now: Date = new Date()): string {
  const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");
  const stage = dmStage(lead, now);
  const cycle = lead.dmCycle ? ` · ${lead.dmCycle} séquence(s) déjà menée(s) sans réponse` : "";
  const note = lead.dmNote ? ` · note : ${lead.dmNote}` : "";
  switch (stage) {
    case "coupe":
      return `séquence coupée à la main le ${day(lead.dmStoppedAt)} : aucun message automatique${lead.dmSentAt ? ` (DM du ${day(lead.dmSentAt)})` : ""}${note}`;
    case "jamais":
      return `jamais écrit${cycle}${note}`;
    case "commente":
      return `commentaire posé le ${day(lead.dmCommentedAt)}, DM à envoyer${cycle}${note}`;
    case "ecrit":
      return `DM envoyé le ${day(lead.dmSentAt)} (variante ${lead.dmVariant ?? "?"}), sans réponse${cycle}${note}`;
    case "relance1":
      return `relance 1 le ${day(lead.dmRelance1At)} (DM du ${day(lead.dmSentAt)}, variante ${lead.dmVariant ?? "?"}), sans réponse${cycle}${note}`;
    case "relance2":
      return `relance 2 le ${day(lead.dmRelance2At)} (DM du ${day(lead.dmSentAt)}, variante ${lead.dmVariant ?? "?"}), sans réponse${cycle}${note}`;
    case "repondu":
      return `a répondu le ${day(lead.dmRepliedAt)} (DM du ${day(lead.dmSentAt)}, variante ${lead.dmVariant ?? "?"})${note}`;
    case "pause":
      return `en pause jusqu'au ${day(lead.dmPausedUntil)}${cycle}${note}`;
  }
}

/* ------------------------------------------------------------- Le texte */

/**
 * Le vocabulaire qui trahit un vendeur, tiré du plan : on écrit comme un
 * artisan parle à un autre artisan. Chaque entrée = un motif et ce qu'il
 * fallait dire à la place.
 */
const FORBIDDEN_WORDS: { re: RegExp; say: string }[] = [
  { re: /\bsaas\b/i, say: "« votre site », « vos commandes »" },
  { re: /\bplateforme\b/i, say: "« votre site »" },
  { re: /\bsolution\b/i, say: "« votre site de commande »" },
  { re: /\bdigital/i, say: "« en ligne »" },
  { re: /\bpartenariat\b/i, say: "« je cherche quelques pizzerias pour tester »" },
  { re: /\bb[eê]ta/i, say: "« tester »" },
  { re: /\bpilote/i, say: "« quelques pizzerias pour tester »" },
  { re: /\bfeedback/i, say: "« vous me dites ce qui va et ce qui ne va pas »" },
  { re: /retours? d'exp[ée]rience/i, say: "« vous me dites ce qui va et ce qui ne va pas »" },
  { re: /\bonboarding\b/i, say: "« je m'occupe de tout installer »" },
  { re: /\bparam[ée]trage\b/i, say: "« je m'occupe de tout installer »" },
  { re: /mise en production/i, say: "« je m'occupe de tout installer »" },
  { re: /\bd[ée]mo\b/i, say: "« je vous montre, 20 minutes, en visio »" },
  { re: /\bcall\b/i, say: "« en visio »" },
  { re: /rendez-vous d[ée]couverte/i, say: "« je vous montre en visio »" },
  { re: /sans engagement/i, say: "« vous arrêtez quand vous voulez »" },
  { re: /p[ée]riode d'essai/i, say: "« gratuit pendant 1 an »" },
];

/**
 * Les formules de jury : un commentaire qui note le travail du pizzaiolo, même
 * en bien, le fait se demander pour qui on se prend. Constaté le 22/09/2026 sur
 * « bonne idée pour Lavit », « le four est bien mené », « dressage propre ». On
 * dit l'envie, ou on pose une question de métier. Les compliments génériques
 * (« superbe », « miam ») sont dans la même liste : ils disent qu'on n'a pas
 * regardé.
 */
const JURY_PHRASES: RegExp[] = [
  // Pas de \b après un « é » : sans le drapeau u, la frontière de mot est ASCII.
  /bien men[ée]/i,
  /\bma[iî]tris[ée]/i,
  /\bpropre\b/i,
  /\bimpeccable/i,
  /\bparfait/i,
  /\br[ée]ussi/i,
  /bonne id[ée]e/i,
  /fallait oser/i,
  /\bcourage/i,
  /\bbravo pour (la|le|votre|ta|ton) (technique|travail|cuisson|p[âa]te|dressage)/i,
  /\bpas mal\b/i,
  /\bau top\b|\btop\b/i,
  /\bexcellent/i,
  /\bsuperbe/i,
  /\bmagnifique/i,
  /\bsublime/i,
  /\bmiam/i,
  /trop (bon|envie)/i,
  /\bla meilleure\b|\ble meilleur\b/i,
  /n'h[ée]sitez pas|n'h[ée]site pas/i,
];
/** Un pictogramme, un hashtag : pas dans un commentaire Forneria. */
const EMOJI_RE = /\p{Extended_Pictographic}/u;

const LINK_RE = /https?:\/\/|www\.|\b[\w-]+\.(?:fr|com|net|org|io)\b/i;
const PRICE_RE = /\d\s?€|\beuros?\b/i;

/**
 * Ce qui empêche un texte de partir. Vide = bon. Les règles viennent du plan
 * et des sources qu'il cite : court, sans lien ni prix au premier message, une
 * seule question fermée à la fin, jamais le vocabulaire d'un vendeur. Le
 * commentaire ne parle pas de Forneria — il parle de leur post.
 *
 * `entrant` et `sortant` ne sont pas jugés : on n'édite ni ce que la pizzeria
 * écrit, ni la réponse de Pierre, qui suit d'autres règles (ramener au
 * rendez-vous en deux phrases).
 *
 * Le premier DM de variante C (la question, celle de la file) suit en plus
 * DM_QUESTION : deux phrases, une question, personne de présenté.
 */
export function dmTextIssues(kind: DmKind, body: string, variant?: DmVariant | null): string[] {
  const spec = DM_KINDS.find((k) => k.value === kind);
  const text = body.trim();
  const issues: string[] = [];
  if (!spec) return [`Sorte de message inconnue : ${kind}.`];
  if (!text) return ["Le texte est vide."];
  const asksQuestion = kind === "dm" && variant === "C";
  const max = asksQuestion ? DM_QUESTION.max : spec.max;
  if (text.length > max) issues.push(`Trop long : ${text.length} signes, ${max} au plus pour ${asksQuestion ? "la question" : spec.label}.`);
  if (kind === "entrant" || kind === "sortant") return issues;

  if (kind === "commentaire") {
    if (/forneria|\bsite\b|commande|en ligne/i.test(text)) issues.push("Le commentaire parle de leur post, jamais de Forneria ni de site.");
    const jury = JURY_PHRASES.map((re) => text.match(re)?.[0]).filter((m): m is string => !!m);
    if (jury.length) {
      issues.push(`« ${jury.join(" », « ")} » note leur travail : c'est un jury qui parle. Dis l'envie (« une part de celle-là, tout de suite ») ou pose une question de métier (« elle sort d'un four à bois ? »).`);
    }
    if (EMOJI_RE.test(text)) issues.push("Pas d'emoji dans un commentaire Forneria : les mots suffisent.");
    if (/#\w/.test(text)) issues.push("Pas de hashtag dans un commentaire.");
    if ((text.match(/!/g) ?? []).length > 1) issues.push("Un point d'exclamation au plus.");
    if (/^(bonjour|bonsoir|salut|hello)\b/i.test(text)) issues.push("Pas de « bonjour » ni de prénom dans un commentaire : c'est public, on entre directement dans la phrase.");
  }
  if (kind === "commentaire" || kind === "dm") {
    if (LINK_RE.test(text)) issues.push(`Aucun lien dans ${spec.label} : c'est un signal de spam pour Instagram, et le lien ne vient qu'en réponse à une demande.`);
    if (PRICE_RE.test(text) && !(kind === "dm" && /1\s?€/.test(text))) issues.push(`Pas de prix dans ${spec.label} : le tarif se dit quand on le demande.`);
  }
  if (kind === "dm") {
    if (!text.endsWith("?")) issues.push(`Le premier DM finit sur une question fermée (« ${DM_QUESTION.example} »).`);
    // Variantes A et B : deux au plus, celle qui fait le pont entre leur détail et
    // la demande (« vous prenez les commandes toute la journée : au téléphone ? »), puis la demande.
    const questions = (text.match(/\?/g) ?? []).length;
    if (asksQuestion) issues.push(...questionIssues(text, questions));
    else if (questions > 2) issues.push(`Deux questions au plus — le pont et la demande finale : ${questions} points d'interrogation.`);
  }
  for (const { re, say } of FORBIDDEN_WORDS) {
    const m = text.match(re);
    if (m) issues.push(`« ${m[0]} » est un mot de vendeur — dire plutôt ${say}.`);
  }
  return issues;
}

/** Un « Bonjour, » ou « Bonjour Marc ! » seul n'est pas une phrase du message. */
const GREETING_RE = /^(?:bonjour|bonsoir|salut|hello)\b[^.!?]{0,30}[.!?]?$/i;

/** Les règles de la question (variante C) — DM_QUESTION. */
function questionIssues(text: string, questions: number): string[] {
  const issues: string[] = [];
  const sentences = text.split(/(?<=[.!?…])\s+/).filter((s) => s && !GREETING_RE.test(s));
  if (sentences.length > DM_QUESTION.maxSentences) {
    issues.push(
      `${sentences.length} phrases : deux au plus, le fil de la veille (« je vous ai laissé un mot hier sous votre post sur … ») puis la question. Leur détail est dans le commentaire d'hier : on ne le redit pas.`,
    );
  }
  if (questions > 1) issues.push(`Une seule question, à la fin : ${questions} points d'interrogation.`);
  // « Bonjour Pierre, » salue leur pizzaiolo : ce n'est pas nous qui nous présentons.
  const presented = text.replace(/^(?:bonjour|bonsoir|salut|hello)\s+[^,.!?]{0,30}[,.!?]/i, "").match(PRESENTATION_RE);
  if (presented) {
    issues.push(`« ${presented[0]} » : personne ne se présente dans le premier message, c'est trop tôt. Pierre le fait dans le second, après leur réponse.`);
  }
  const question = sentences.at(-1) ?? text;
  if (!/t[ée]l[ée]phone/i.test(question) || !/commande/i.test(question) || /c['’]est tout\b/i.test(question)) {
    issues.push(`La question se comprend du premier coup, sur les commandes et le téléphone, sans tournure : « ${DM_QUESTION.example} »`);
  }
  return issues;
}

/* ------------------------------------------------- Ce qu'on a le droit de citer */

/**
 * Les mots qui nomment une garniture ou une recette. Un commentaire ou un DM
 * ne les emploie que s'ils ont été LUS — dans la légende du post, sur la carte,
 * dans la bio — jamais devinés sur une photo. Le 22/09/2026, la routine a
 * commenté « saucisse émiettée » sous une photo légendée « Pizza Kebab » : le
 * pizzaiolo lit ça comme quelqu'un qui n'a pas regardé. Une racine par mot,
 * sans accent, pour attraper le pluriel et les dérivés (« saucisses »,
 * « champignon », « fumé »).
 */
const INGREDIENT_STEMS = [
  "saucisse", "chorizo", "merguez", "kebab", "poulet", "jambon", "lardon", "bacon", "pancetta", "speck", "bresaola",
  "guanciale", "coppa", "salami", "pepperoni", "viande", "boeuf", "veau", "agneau", "canard", "magret", "chevre", "mozzarella",
  "burrata", "stracciatella", "gorgonzola", "reblochon", "raclette", "camembert", "brie", "boursin", "parmesan", "ricotta",
  "emmental", "cheddar", "feta", "scamorza", "provolone", "roquette", "champignon", "cepe", "girolle", "truffe", "oignon",
  "poivron", "olive", "anchois", "thon", "saumon", "crevette", "fruit de mer", "calamar", "moule", "creme", "tomate", "basilic",
  "pesto", "oeuf", "miel", "figue", "artichaut", "aubergine", "courgette", "epinard", "mais", "ananas", "pomme de terre",
  "patate", "noix", "pistache", "nutella", "banane", "chantilly", "caramel", "chocolat", "fraise", "poire", "raisin", "citron",
  "pomme", "curry", "harissa", "sauce blanche", "sauce tomate", "sauce bbq", "barbecue", "moutarde", "raifort", "fume",
];

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe");

/** Les garnitures que le texte nomme. */
export function ingredientsNamed(body: string): string[] {
  const text = fold(body);
  return INGREDIENT_STEMS.filter((stem) => text.includes(stem));
}

/**
 * Ce qu'un texte cite sans l'avoir lu. `citation` est ce que la routine a
 * relevé mot pour mot — la légende, la ligne de la carte, la bio — ou vide
 * quand elle n'a que la photo. Chaque garniture nommée dans le texte doit se
 * retrouver dans la citation ; sinon c'est une supposition, et une supposition
 * fausse coûte plus qu'un commentaire vague.
 */
export function unreadIngredients(body: string, citation: string | null | undefined): string[] {
  const source = fold(citation ?? "");
  return ingredientsNamed(body).filter((stem) => !source.includes(stem));
}

/**
 * Le texte tel qu'on le compare : Instagram rend le message envoyé avec ses
 * blancs repliés. C'est ce qui permet de reconnaître un brouillon dans l'écho
 * de l'API, et de refuser deux DM identiques.
 */
export function normalizeDmBody(body: string): string {
  return body.normalize("NFC").replace(/\s+/g, " ").trim();
}

/* -------------------------------------------------------------- Le handle */

/** Les premiers segments d'URL Instagram qui ne sont pas des comptes. */
const RESERVED_SEGMENTS = new Set(["p", "reel", "reels", "explore", "stories", "accounts", "direct", "tv", "share"]);

/**
 * Le handle d'une URL Instagram telle qu'on la stocke (ou d'un « @handle »),
 * en minuscules, ou null si l'URL ne désigne pas un compte. C'est la clé qui
 * rattache une conversation lue dans l'API Meta à une fiche du vivier.
 */
export function instagramHandle(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (/^@[\w.]+$/.test(raw)) return raw.slice(1).toLowerCase();
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!/(^|\.)instagram\.com$/i.test(url.hostname)) return null;
    const segment = url.pathname.split("/").filter(Boolean)[0];
    if (!segment || RESERVED_SEGMENTS.has(segment.toLowerCase()) || !/^[\w.]+$/.test(segment)) return null;
    return segment.toLowerCase();
  } catch {
    return null;
  }
}

/* ------------------------------------------- La réponse : le second message */

/**
 * Le SECOND message : ce que la tâche des réponses (toutes les heures) écrit à
 * une pizzeria qui a répondu à la séquence. Les objectifs, message par message
 * (Pierre, 08/10/2026) :
 *
 *   commentaire (J-1) → qu'ils reconnaissent le nom le lendemain ;
 *   premier DM et relances → UNE réponse, n'importe laquelle ;
 *   second message (ici) → qu'ils acceptent de recevoir leur site, déjà fait
 *     sur leur carte — un « ok », un merci, ou simplement pas de « non » ;
 *   troisième (Pierre, au jour annoncé) → le lien de leur site, qu'ils
 *     l'ouvrent et le prennent (email dans le bandeau = un an gratuit).
 *
 * Pourquoi le site et pas un rendez-vous : sur les quatre premières réponses
 * (23/09 – 03/10), aucun des créneaux de visio proposés n'a été pris, et les
 * deux sites envoyés ont été ouverts — Pizzeria Pilote est passée « Gagné » sur le
 * sien. Un rendez-vous demande un agenda ; un site demande d'ouvrir un lien.
 * Et une tâche automatique n'a pas à engager l'agenda de Pierre.
 *
 * Le style est celui de Pierre (réponse à Pizzeria Pilote, 23/09) : répondre à ce
 * qu'ils ont dit d'abord, le prix sans détour s'il touche à leur question,
 * aucun calcul pour convaincre, annoncer plutôt que demander.
 */
export const DM_REPLY = {
  /** Au-delà de deux réponses de la tâche, la conversation est celle de Pierre. */
  maxPerLead: 2,
  max: 700,
  /** Le site promis part deux jours après la réponse — un dimanche glisse au lundi. */
  siteDays: 2,
  /** Le rappel « monter le site » tombe le lendemain de la réponse, à 10 h. */
  reminderMinutes: 10 * 60,
} as const;

const DM_TZ = "Europe/Paris";
const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** Le jour de Paris d'un instant, en 'AAAA-MM-JJ'. */
export function parisDayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DM_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function addDays(dayKey: string, days: number): string {
  const d = new Date(`${dayKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const weekdayOf = (dayKey: string) => new Date(`${dayKey}T12:00:00Z`).getUTCDay();

/** « samedi 10 » — un jour se nomme, jamais « en début de semaine ». */
export function dayLabel(dayKey: string): string {
  return `${WEEKDAYS[weekdayOf(dayKey)]} ${Number(dayKey.slice(8, 10))}`;
}

/**
 * Le jour où Pierre envoie le site promis : deux jours après la réponse, assez
 * pour le monter sur leur vraie carte, assez peu pour qu'ils s'en souviennent.
 */
export function siteDeliveryDay(fromIso: string): string {
  const day = addDays(parisDayKey(fromIso), DM_REPLY.siteDays);
  return weekdayOf(day) === 0 ? addDays(day, 1) : day;
}

/** Le rappel de Pierre : le lendemain de la réponse, 10 h à Paris. */
export function siteReminderAt(fromIso: string): string {
  const at = slotInstantUtc(addDays(parisDayKey(fromIso), 1), DM_REPLY.reminderMinutes, DM_TZ);
  return (at ?? new Date(new Date(fromIso).getTime() + 86_400_000)).toISOString();
}

/** La réponse annonce-t-elle leur site ? (« je vous prépare votre site », « je vous l'envoie samedi ») */
export function promisesSite(body: string): boolean {
  return /pr[ée]par\w*[^.?!]*\bsite\b|\bsite\b[^.?!]*\benvoi|\bje (vous|te) l['’]envoie\b/i.test(body);
}

/** Les montants en euros d'un texte, tels quels (« 79 », « 4 500 », « 1 »). */
function euroAmounts(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(\d[\d\s.,]*?)\s?(?:€|euros?\b)/gi)) {
    const n = Number(m[1].replace(/[\s.]/g, "").replace(",", "."));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

const ASKING_RE = /ça vous (dirait|dit|int[ée]resse|tente)|ça te (dirait|dit|tente)|qu['’]en pensez-vous|[êe]tes-vous int[ée]ress|seriez-vous int[ée]ress/i;
const HOUR_RE = /\b([01]?\d|2[0-3])\s?h(?:\s?[0-5]\d)?\b/i;

/**
 * Ce qui empêche la réponse de la tâche de partir. Vide = bon. `deliveryDay`
 * est le jour d'envoi du site (siteDeliveryDay) : une réponse qui l'annonce
 * doit le nommer, et lui seul.
 */
export function dmReplyIssues(body: string, deliveryDay: string): string[] {
  const text = body.trim();
  if (!text) return ["Le texte est vide."];
  const issues: string[] = [];
  if (text.length > DM_REPLY.max) issues.push(`Trop long : ${text.length} signes, ${DM_REPLY.max} au plus — il le lit debout, entre deux fournées.`);

  for (const m of text.matchAll(/\b(?:https?:\/\/)?(?:www\.)?((?:[\w-]+\.)+(?:fr|com|net|org|io))\b/gi)) {
    if (m[1].toLowerCase() !== "forneria.fr") {
      issues.push(`Aucun lien hors de forneria.fr (« ${m[0]} ») : le lien de leur site, c'est Pierre qui l'envoie, au jour annoncé.`);
    }
  }
  const amounts = euroAmounts(text);
  if (amounts.some((n) => n !== 79)) {
    issues.push("Pas de calcul ni d'autre montant : le seul chiffre en euros d'une réponse est le prix, 79 € HT par mois. L'année gratuite est l'argument — « ça devrait vous laisser le temps de voir si c'est rentable pour vous ou non » (Pierre, Pizzeria Pilote).");
  } else if (amounts.length && !/79\s?(?:€|euros?)\s?HT/i.test(text)) {
    issues.push("Le prix se dit hors taxes : « 79 € HT par mois ».");
  }
  if (/\d\s?%/.test(text)) issues.push("Pas de pourcentage pour convaincre : ce sont eux qui jugeront, avec leurs chiffres.");
  if (HOUR_RE.test(text) || /\bvisio\b|\brendez-vous\b|\bcr[ée]neau/i.test(text)) {
    issues.push("Ni heure, ni visio, ni créneau : la tâche n'engage pas l'agenda de Pierre. On annonce leur site et le jour où il part ; l'installation, c'est Pierre qui la cale.");
  }
  if (ASKING_RE.test(text)) issues.push("Annoncer, ne pas demander : « je vous prépare votre site », jamais « ça vous dirait ? », qui appelle un non.");
  if (/gratuit\w* à vie/i.test(text)) issues.push("Jamais « gratuit à vie » : gratuit pendant un an.");
  if (EMOJI_RE.test(text)) issues.push("Pas d'emoji : Pierre n'en met pas.");
  if ((text.match(/!/g) ?? []).length > 1) issues.push("Un point d'exclamation au plus.");
  if ((text.match(/\?/g) ?? []).length > 1) issues.push("Une question au plus : le second message annonce, il ne fait pas passer d'entretien.");
  for (const { re, say } of FORBIDDEN_WORDS) {
    // « sans engagement » est la phrase même de Pierre quand il dit le prix.
    if (/sans engagement/.test(re.source)) continue;
    const m = text.match(re);
    if (m) issues.push(`« ${m[0]} » est un mot de vendeur — dire plutôt ${say}.`);
  }

  if (promisesSite(text)) {
    const promised = WEEKDAYS[weekdayOf(deliveryDay)];
    const named = WEEKDAYS.filter((d) => new RegExp(`\\b${d}\\b`, "i").test(text));
    if (!named.includes(promised) || named.length > 1) {
      issues.push(`Leur site s'annonce avec son jour, et un seul : « je vous envoie le lien ${promised} » (${dayLabel(deliveryDay)}, deux jours après leur réponse).`);
    }
  }
  return issues;
}
