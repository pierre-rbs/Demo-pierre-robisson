/**
 * Forneria — les outils du standard téléphonique : leur contrat, et la
 * lecture de ce que le modèle nous envoie.
 *
 * Module PUR, testé. Les schémas sont des littéraux JSON Schema (comme les
 * outils MCP du projet — pas de zod), enrichis d'une `source` par paramètre :
 * « llm » (rempli par le modèle d'après la conversation) ou une variable de
 * contexte que NOUS posons (conversation_id, pizzeria_id) et que le modèle ne
 * peut pas forger. L'adaptateur du fournisseur (elevenlabs.ts) traduit ce
 * contrat dans son format ; les routes valident avec parseToolArgs, à la
 * main, et rendent une phrase française sur chaque champ manquant.
 *
 * Les dates arrivent en ISO padé (« 2026-09-23 ») : normalizeIsoDate les
 * ramène au dateKey non padé du dépôt via parseDateKey, jamais lexicalement.
 */
import { addDaysToDateKey, dateKeyInTz, parseDateKey } from "../time";
import { DOW } from "../defaults";

export type ToolParamSource = "llm" | "conversation_id" | "pizzeria_id";

export type ToolParam = {
  type: "string" | "integer" | "number" | "boolean" | "array" | "object";
  description?: string;
  enum?: string[];
  items?: ToolParam;
  properties?: Record<string, ToolParam>;
  required?: string[];
  source?: ToolParamSource;
};

export type StandardToolName = "standard_creneaux" | "standard_commander" | "standard_reservation_creneaux" | "standard_reserver" | "standard_message";

export type StandardToolDef = {
  name: StandardToolName;
  description: string;
  params: Record<string, ToolParam>;
  required: string[];
  /** Délai accordé par le fournisseur avant de considérer l'outil en échec. */
  timeoutSecs: number;
  /**
   * L'agent dit-il un mot AVANT d'appeler l'outil ? « force » : toujours — pour
   * la commande, où deux mots (« Je récapitule. », « Parfait ! ») couvrent
   * l'aller-retour au lieu d'un silence. Absent : jamais, l'outil répond trop
   * vite pour mériter un « un instant ».
   */
  preSpeech?: "force";
};

const CONTEXT: Record<string, ToolParam> = {
  conversation_id: { type: "string", source: "conversation_id" },
  pizzeria_id: { type: "string", source: "pizzeria_id" },
};

const JOUR: ToolParam = { type: "string", description: "Le jour voulu : « aujourd'hui », « demain », « après-demain », un jour de la semaine (« samedi »), ou une date AAAA-MM-JJ." };
const HEURE: ToolParam = { type: "string", description: "Une heure au format HH:MM (24 h), par exemple 19:30." };
// Le numéro du client est celui d'où il appelle (caller.ts) : le modèle ne le demande ni ne le dicte, sauf numéro masqué.
const TEL: ToolParam = {
  type: "string",
  description: "À laisser VIDE en temps normal : le numéro d'où le client appelle est déjà connu. À remplir seulement s'il donne de lui-même un autre numéro, ou si son numéro est masqué (10 chiffres français).",
};

export const STANDARD_TOOLS: readonly StandardToolDef[] = [
  {
    name: "standard_creneaux",
    description:
      "Vérifie les heures de retrait ou de livraison d'un jour. Passe TOUJOURS heure_souhaitee quand le client a donné une heure : la réponse dit si elle est disponible. Rend aussi « libres », la liste COMPLÈTE des heures libres du jour : une heure de la liste est possible, une heure absente ne l'est pas.",
    params: {
      ...CONTEXT,
      jour: JOUR,
      heure_souhaitee: { ...HEURE, description: "L'heure demandée par le client, HH:MM. À passer dès qu'il en a donné une." },
      nb_pizzas: { type: "integer", description: "Nombre de pizzas (ou plats principaux) de la commande, au moins 1." },
      mode: { type: "string", enum: ["emporter", "livraison"], description: "« emporter » (le client vient chercher) ou « livraison », s'il l'a déjà dit." },
    },
    required: ["jour", "nb_pizzas"],
    timeoutSecs: 10,
  },
  {
    name: "standard_commander",
    description:
      "Enregistre la commande, en deux temps. Premier appel, dès que tu as les articles, le mode, l'heure et le nom : rien n'est enregistré, l'outil rend la phrase de vérification (articles, heure, total) à dire au client. Second appel, avec les mêmes arguments, dès que le client a dit oui : la commande est enregistrée.",
    params: {
      ...CONTEXT,
      articles: {
        type: "array",
        description: "Les articles commandés, avec le nom exact de la carte.",
        items: {
          type: "object",
          properties: {
            nom: { type: "string", description: "Le nom de l'article tel qu'il figure sur la carte." },
            taille: { type: "string", description: "La taille choisie (ex. « 33 cm », « grande ») si l'article en propose plusieurs." },
            quantite: { type: "integer", description: "La quantité, au moins 1." },
            supplements: { type: "array", description: "Les suppléments demandés, par leur nom.", items: { type: "string", description: "Le nom d'un supplément, tel qu'il figure sur la carte." } },
            remarque: { type: "string", description: "Une consigne de préparation pour cet article (« sans oignons », « bien cuite »)." },
            suggere: { type: "boolean", description: "true si le client a ajouté cet article après ta proposition de boisson ou de dessert." },
          },
          required: ["nom", "quantite"],
        },
      },
      mode: { type: "string", enum: ["emporter", "livraison"], description: "« emporter » ou « livraison »." },
      date: { type: "string", description: "Le jour de retrait ou de livraison, AAAA-MM-JJ (tel que rendu par standard_creneaux)." },
      heure: { ...HEURE, description: "L'heure du créneau choisi, HH:MM : une heure de la liste « libres » rendue par standard_creneaux." },
      prenom: { type: "string", description: "Le prénom (ou le nom) que le client donne pour la commande." },
      nom: { type: "string", description: "Le nom de famille du client, s'il l'a donné." },
      telephone: TEL,
      adresse: { type: "string", description: "L'adresse complète de livraison (obligatoire en livraison)." },
      remarques: { type: "string", description: "Une remarque générale sur la commande, si le client en fait une." },
    },
    required: ["articles", "mode", "date", "heure", "prenom"],
    timeoutSecs: 20,
    preSpeech: "force",
  },
  {
    name: "standard_reservation_creneaux",
    description: "Donne les heures encore disponibles pour réserver une table un jour donné, pour un nombre de personnes.",
    params: {
      ...CONTEXT,
      jour: JOUR,
      nb_personnes: { type: "integer", description: "Nombre de personnes, au moins 1." },
      heure_souhaitee: { ...HEURE, description: "L'heure souhaitée, HH:MM, si elle est connue." },
    },
    required: ["jour", "nb_personnes"],
    timeoutSecs: 10,
  },
  {
    name: "standard_reserver",
    description: "Enregistre une réservation de table dès que le client a dit oui au jour, à l'heure, au nombre de personnes et au nom. Rend la phrase à dire au client.",
    params: {
      ...CONTEXT,
      date: { type: "string", description: "Le jour, AAAA-MM-JJ (tel que rendu par standard_reservation_creneaux)." },
      heure: HEURE,
      nb_personnes: { type: "integer", description: "Nombre de personnes." },
      prenom_nom: { type: "string", description: "Le nom sous lequel la table est réservée." },
      telephone: TEL,
      remarques: { type: "string", description: "Anniversaire, poussette, terrasse… si le client le précise." },
    },
    required: ["date", "heure", "nb_personnes", "prenom_nom"],
    timeoutSecs: 20,
  },
  {
    name: "standard_message",
    description: "Prend un message pour l'équipe : demande de rappel, question à laquelle tu ne peux pas répondre, réclamation, grosse commande ou événement.",
    params: {
      ...CONTEXT,
      motif: { type: "string", enum: ["rappel", "message", "reclamation", "autre"], description: "« rappel » si le client veut être rappelé, « reclamation » pour une plainte, « message » pour une info à transmettre, « autre » sinon." },
      message: { type: "string", description: "Le message, en une ou deux phrases, tel que le client l'a formulé." },
      prenom_nom: { type: "string", description: "Le nom du client, s'il l'a donné." },
      telephone: { ...TEL, description: "Le numéro auquel rappeler, seulement s'il en donne un autre que celui d'où il appelle (ou si son numéro est masqué)." },
    },
    required: ["motif", "message"],
    timeoutSecs: 10,
  },
];

export const TOOL_BY_NAME: ReadonlyMap<string, StandardToolDef> = new Map(STANDARD_TOOLS.map((t) => [t.name, t]));

export function isStandardToolName(name: string): name is StandardToolName {
  return TOOL_BY_NAME.has(name);
}

/* ------------------------------------------------------------ dates & heures */

/** « 2026-09-03 » (ou « 2026-9-3 ») → « 2026-9-3 » ; null si ce n'est pas une date. */
export function normalizeIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const key = `${Number(m[1])}-${Number(m[2])}-${Number(m[3])}`;
  return parseDateKey(key) ? key : null;
}

/** « 19:30 », « 19h30 », « 19 h », « 19h » → minutes depuis minuit ; null sinon. */
export function parseHourLabel(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = value.trim().toLowerCase().match(/^(\d{1,2})\s*(?:[:h]\s*(\d{0,2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = m[2] ? Number(m[2]) : 0;
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}

const WORD_DAYS: Record<string, number> = { "aujourd'hui": 0, aujourdhui: 0, "ce soir": 0, "ce midi": 0, demain: 1, "apres-demain": 2, "apres demain": 2, "après-demain": 2, "après demain": 2 };
const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/**
 * Le jour que le client veut, en dateKey : un mot (« demain »), un jour de la
 * semaine (la prochaine occurrence, aujourd'hui compris), ou une date ISO.
 */
export function resolveDayWord(value: unknown, now: Date, timezone?: string | null): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim().toLowerCase();
  const iso = normalizeIsoDate(raw);
  if (iso) return iso;
  const todayKey = dateKeyInTz(now, timezone || "Europe/Paris");
  const word = raw.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const known = Object.entries(WORD_DAYS).find(([k]) => k.normalize("NFD").replace(/[̀-ͯ]/g, "") === word);
  if (known) return addDaysToDateKey(todayKey, known[1]);
  const wd = WEEKDAYS.findIndex((d) => d === word || `${d} prochain` === word);
  if (wd >= 0) {
    const p = parseDateKey(todayKey)!;
    const todayDow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
    const delta = (wd - todayDow + 7) % 7;
    return addDaysToDateKey(todayKey, delta);
  }
  return null;
}

/** Le dateKey du dépôt au format ISO padé que le modèle sait relire (« 2026-09-03 »). */
export function toIsoDate(dateKey: string): string {
  const p = parseDateKey(dateKey);
  if (!p) return dateKey;
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export const dowOf = (dateKey: string): string => {
  const p = parseDateKey(dateKey);
  return p ? DOW[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] : "lun";
};

/* --------------------------------------------------------------- arguments */

export type CreneauxArgs = { jour: string; heure_souhaitee?: string; nb_pizzas: number; mode?: "emporter" | "livraison" };
export type CommanderArgs = {
  articles: { nom: string; taille?: string; quantite: number; supplements?: string[]; remarque?: string; /** Ajouté après la proposition de boisson ou de dessert — la mesure de la vente additionnelle. */ suggere?: boolean }[];
  mode: "emporter" | "livraison";
  date: string;
  heure: string;
  prenom: string;
  nom?: string;
  /** Absent le plus souvent : le numéro retenu est celui de l'appelant (caller.ts). */
  telephone?: string;
  adresse?: string;
  remarques?: string;
};
export type ReservationCreneauxArgs = { jour: string; nb_personnes: number; heure_souhaitee?: string };
export type ReserverArgs = { date: string; heure: string; nb_personnes: number; prenom_nom: string; telephone?: string; remarques?: string };
export type MessageArgs = { motif: "rappel" | "message" | "reclamation" | "autre"; message: string; prenom_nom?: string; telephone?: string };

export type ToolArgsByName = {
  standard_creneaux: CreneauxArgs;
  standard_commander: CommanderArgs;
  standard_reservation_creneaux: ReservationCreneauxArgs;
  standard_reserver: ReserverArgs;
  standard_message: MessageArgs;
};

type Parsed<N extends StandardToolName> = { ok: true; args: ToolArgsByName[N] } | { ok: false; message: string };

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const int = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isInteger(n) ? n : Number.isFinite(n) ? Math.round(n) : undefined;
};
const mode = (v: unknown): "emporter" | "livraison" | undefined => (v === "emporter" || v === "livraison" ? v : typeof v === "string" && /livr/i.test(v) ? "livraison" : typeof v === "string" && /emport|retrait|chercher/i.test(v) ? "emporter" : undefined);
const missing = (field: string, label: string) => ({ ok: false as const, message: `Il manque ${label} (${field}).` });

/** Valide les arguments d'un outil ; chaque manque rend une phrase que l'agent peut relayer. */
export function parseToolArgs<N extends StandardToolName>(name: N, body: unknown): Parsed<N> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  switch (name) {
    case "standard_creneaux": {
      const jour = str(b.jour);
      if (!jour) return missing("jour", "le jour voulu");
      const nb = int(b.nb_pizzas);
      if (!nb || nb < 1) return missing("nb_pizzas", "le nombre de pizzas");
      // Le mode ne change rien à la place au four : l'heure se vérifie avant de l'avoir demandé.
      return { ok: true, args: { jour, heure_souhaitee: str(b.heure_souhaitee), nb_pizzas: Math.min(nb, 50), mode: mode(b.mode) } as ToolArgsByName[N] };
    }
    case "standard_commander": {
      const rawItems = Array.isArray(b.articles) ? b.articles : [];
      const articles: CommanderArgs["articles"] = [];
      for (const it of rawItems) {
        const o = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
        const nom = str(o.nom);
        if (!nom) return missing("articles[].nom", "le nom d'un article");
        const qty = int(o.quantite) ?? 1;
        const sups = Array.isArray(o.supplements) ? (o.supplements.map(str).filter(Boolean) as string[]) : undefined;
        articles.push({ nom, taille: str(o.taille), quantite: Math.max(1, qty), supplements: sups?.length ? sups : undefined, remarque: str(o.remarque), suggere: o.suggere === true || o.suggere === "true" ? true : undefined });
      }
      if (!articles.length) return missing("articles", "les articles de la commande");
      const m = mode(b.mode);
      if (!m) return missing("mode", "le mode : à emporter ou livraison");
      const date = str(b.date);
      if (!date) return missing("date", "le jour de retrait");
      const heure = str(b.heure);
      if (!heure) return missing("heure", "l'heure du créneau");
      const prenom = str(b.prenom);
      if (!prenom) return missing("prenom", "le prénom du client");
      return {
        ok: true,
        args: { articles, mode: m, date, heure, prenom, nom: str(b.nom), telephone: str(b.telephone), adresse: str(b.adresse), remarques: str(b.remarques) } as ToolArgsByName[N],
      };
    }
    case "standard_reservation_creneaux": {
      const jour = str(b.jour);
      if (!jour) return missing("jour", "le jour voulu");
      const nb = int(b.nb_personnes);
      if (!nb || nb < 1) return missing("nb_personnes", "le nombre de personnes");
      return { ok: true, args: { jour, nb_personnes: nb, heure_souhaitee: str(b.heure_souhaitee) } as ToolArgsByName[N] };
    }
    case "standard_reserver": {
      const date = str(b.date);
      if (!date) return missing("date", "le jour");
      const heure = str(b.heure);
      if (!heure) return missing("heure", "l'heure");
      const nb = int(b.nb_personnes);
      if (!nb || nb < 1) return missing("nb_personnes", "le nombre de personnes");
      const prenom_nom = str(b.prenom_nom);
      if (!prenom_nom) return missing("prenom_nom", "le nom du client");
      return { ok: true, args: { date, heure, nb_personnes: nb, prenom_nom, telephone: str(b.telephone), remarques: str(b.remarques) } as ToolArgsByName[N] };
    }
    case "standard_message": {
      const motifRaw = str(b.motif)?.toLowerCase();
      const motif = motifRaw === "rappel" || motifRaw === "reclamation" || motifRaw === "message" ? motifRaw : motifRaw === "réclamation" ? "reclamation" : "autre";
      const message = str(b.message);
      if (!message) return missing("message", "le message");
      return { ok: true, args: { motif, message: message.slice(0, 1000), prenom_nom: str(b.prenom_nom), telephone: str(b.telephone) } as ToolArgsByName[N] };
    }
  }
  return { ok: false, message: "Outil inconnu." };
}
