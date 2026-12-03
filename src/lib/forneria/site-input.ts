/**
 * Forneria — ce que le serveur MCP accepte pour une vitrine, vérifié et
 * traduit : les réglages du site (clés françaises → ConfigPatch), un article
 * de la carte, un membre de l'équipe.
 *
 * Le dashboard écrit depuis des écrans qui contraignent déjà la saisie ; le MCP
 * reçoit ce qu'un modèle a écrit. D'où une vérification plus stricte ici, et
 * des messages qui disent quoi corriger plutôt qu'un champ ignoré en silence.
 *
 * Les photos, les pages et les blocs de réglages (modes, paiements, créneaux,
 * réservation) se FUSIONNENT avec l'existant : changer un texte d'une page ne
 * doit pas obliger à renvoyer toutes les autres. Ce module rend donc, à côté
 * du patch, les morceaux à fusionner ; site-store.ts lit l'existant et fusionne.
 *
 * Module PUR : aucune écriture, aucun accès réseau — testable en vitest.
 */
import { FONTS, ROUNDNESS } from "./theme";
import { isCuisine } from "./cuisines";
import { DOW, MENU_TYPE_VALUES } from "./defaults";
import { PHOTO_SLOTS, isPhotoSlot } from "./photo-slots";
import type { ConfigPatch } from "./config-row";
import type { BadgeTone, DaySchedule, MenuBadge, MenuSize, MenuType, WeekSchedule } from "./types";

export type Invalid = { ok: false; error: string };
const invalid = (error: string): Invalid => ({ ok: false, error });

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);

/* ------------------------------------------------------------ Briques */

export const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Texte borné ; `null`/absent n'est pas un texte. */
function textField(v: unknown, label: string, max: number): string | Invalid {
  if (typeof v !== "string") return invalid(`« ${label} » doit être un texte.`);
  const t = v.trim();
  if (t.length > max) return invalid(`« ${label} » dépasse ${max} caractères.`);
  return t;
}

function numberField(v: unknown, label: string, opts: { min?: number; max?: number; int?: boolean } = {}): number | Invalid {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) return invalid(`« ${label} » doit être un nombre.`);
  if (opts.int && !Number.isInteger(n)) return invalid(`« ${label} » doit être un nombre entier.`);
  if (opts.min !== undefined && n < opts.min) return invalid(`« ${label} » doit valoir au moins ${opts.min}.`);
  if (opts.max !== undefined && n > opts.max) return invalid(`« ${label} » doit valoir au plus ${opts.max}.`);
  return n;
}

function boolField(v: unknown, label: string): boolean | Invalid {
  if (typeof v !== "boolean") return invalid(`« ${label} » doit valoir true ou false.`);
  return v;
}

/** Une couleur : hexadécimal, ou chaîne vide pour revenir au défaut. */
function colorField(v: unknown, label: string): string | null | Invalid {
  if (v === "" || v === null) return null;
  if (typeof v !== "string" || !HEX_COLOR.test(v.trim())) return invalid(`« ${label} » attend une couleur hexadécimale (#122c49), ou "" pour le défaut.`);
  return v.trim().toLowerCase();
}

/** Une URL d'image : https (réhébergée ensuite si elle vient d'ailleurs), data-URL, ou "" pour retirer. */
export function imageField(v: unknown, label: string): string | null | Invalid {
  if (v === "" || v === null) return null;
  if (typeof v !== "string") return invalid(`« ${label} » attend une URL d'image.`);
  const s = v.trim();
  if (!/^https:\/\//i.test(s) && !s.startsWith("data:image/") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(s)) {
    return invalid(`« ${label} » attend une URL https (ou "" pour retirer).`);
  }
  return s;
}

const isInvalid = (v: unknown): v is Invalid => isObject(v) && (v as Raw).ok === false && typeof (v as Raw).error === "string";

/* ------------------------------------------------------------ Horaires */

/** Une journée : fermée, ou des créneaux « HH:MM » croissants. */
export function parseDay(raw: unknown, day: string): DaySchedule | Invalid {
  if (!isObject(raw)) return invalid(`Horaires du ${day} : attendu { "closed": false, "slots": [["12:00", "14:00"]] }.`);
  const closed = raw.closed === true;
  const slotsRaw = raw.slots ?? [];
  if (!Array.isArray(slotsRaw)) return invalid(`Horaires du ${day} : « slots » doit être une liste de paires ["12:00", "14:00"].`);
  const slots: [string, string][] = [];
  for (const s of slotsRaw) {
    if (!Array.isArray(s) || s.length !== 2 || typeof s[0] !== "string" || typeof s[1] !== "string" || !HHMM.test(s[0]) || !HHMM.test(s[1])) {
      return invalid(`Horaires du ${day} : chaque créneau est une paire ["HH:MM", "HH:MM"].`);
    }
    if (toMinutes(s[1]) <= toMinutes(s[0])) {
      return invalid(`Horaires du ${day} : ${s[0]}–${s[1]} se ferme avant d'ouvrir. Au-delà de minuit, fermer à 23:59.`);
    }
    slots.push([s[0], s[1]]);
  }
  slots.sort((a, b) => toMinutes(a[0]) - toMinutes(b[0]));
  for (let i = 1; i < slots.length; i++) {
    if (toMinutes(slots[i][0]) < toMinutes(slots[i - 1][1])) return invalid(`Horaires du ${day} : deux créneaux se chevauchent.`);
  }
  if (!closed && !slots.length) return invalid(`Horaires du ${day} : ouvert mais sans créneau — mets "closed": true, ou des créneaux.`);
  const out: DaySchedule = { closed, slots: closed ? [] : slots };
  if (typeof raw.address === "string" && raw.address.trim()) out.address = raw.address.trim().slice(0, 200);
  return out;
}

/** Les jours fournis, vérifiés ; les autres gardent leur valeur (fusion dans site-store). */
export function parseSchedule(raw: unknown): Partial<WeekSchedule> | Invalid {
  if (!isObject(raw)) return invalid(`« horaires » attend un objet par jour : { "lun": {...}, "mar": {...} } (clés ${DOW.join(", ")}).`);
  const out: Partial<WeekSchedule> = {};
  for (const [day, value] of Object.entries(raw)) {
    if (!DOW.includes(day)) return invalid(`Jour inconnu « ${day} » — clés attendues : ${DOW.join(", ")}.`);
    const parsed = parseDay(value, day);
    if (isInvalid(parsed)) return parsed;
    out[day] = parsed;
  }
  return out;
}

/* ------------------------------------------------------------ Réglages */

/**
 * Les champs simples de site_modifier : clé française → clé ConfigPatch et
 * vérification. Les blocs (horaires, photos, pages, modes…) ont leur branche.
 */
const SIMPLE_FIELDS: Record<string, { key: keyof ConfigPatch; parse: (v: unknown, label: string) => unknown }> = {
  nom: { key: "name", parse: (v, l) => {
    const t = textField(v, l, 80);
    return typeof t === "string" && !t ? invalid("Le nom ne peut pas être vide.") : t;
  } },
  accroche: { key: "tagline", parse: (v, l) => textField(v, l, 160) },
  intro: { key: "intro", parse: (v, l) => textField(v, l, 700) },
  adresse: { key: "address", parse: (v, l) => textField(v, l, 200) },
  telephone: { key: "phone", parse: (v, l) => textField(v, l, 40) },
  email: { key: "email", parse: (v, l) => {
    const t = textField(v, l, 200);
    return typeof t === "string" && t && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? invalid("« email » n'a pas la forme d'une adresse.") : t;
  } },
  raison_sociale: { key: "legalName", parse: (v, l) => textField(v, l, 200) },
  siret: { key: "siret", parse: (v, l) => textField(v, l, 20) },
  tva_intracom: { key: "vatNumber", parse: (v, l) => textField(v, l, 20) },
  mention_allergenes: { key: "allergenNotice", parse: (v, l) => textField(v, l, 600) },
  couleur_principale: { key: "brandColor", parse: colorField },
  couleur_secondaire: { key: "secondaryColor", parse: colorField },
  couleur_appoint: { key: "accentColor", parse: colorField },
  degrade_haut: { key: "heroFrom", parse: colorField },
  degrade_milieu: { key: "heroMid", parse: colorField },
  degrade_bas: { key: "heroTo", parse: colorField },
  police: { key: "font", parse: (v) => (v === "" || v === null ? null : typeof v === "string" && FONTS[v] ? v : invalid(`« police » inconnue — valeurs : ${Object.keys(FONTS).join(", ")}, ou "" pour le défaut.`)) },
  coins: { key: "roundness", parse: (v) => (v === "" || v === null ? null : typeof v === "string" && ROUNDNESS[v] ? v : invalid(`« coins » inconnu — valeurs : ${Object.keys(ROUNDNESS).join(", ")}.`)) },
  logo: { key: "logo", parse: imageField },
  logo_clair: { key: "logoLight", parse: imageField },
  afficher_logo: { key: "showLogo", parse: boolField },
  fermeture_exceptionnelle: { key: "forceClosed", parse: boolField },
  frais_livraison: { key: "deliveryFee", parse: (v, l) => numberField(v, l, { min: 0, max: 100 }) },
  minimum_commande: { key: "minOrder", parse: (v, l) => numberField(v, l, { min: 0, max: 1000 }) },
  rayon_livraison: { key: "deliveryRadius", parse: (v, l) => numberField(v, l, { min: 0, max: 100 }) },
  zones_livraison: { key: "deliveryZones", parse: (v, l) => textField(v, l, 300) },
  horizon_commande_jours: { key: "orderHorizonDays", parse: (v, l) => numberField(v, l, { min: 0, max: 60, int: true }) },
  publie: { key: "published", parse: boolField },
  type_resto: { key: "cuisine", parse: (v) => (isCuisine(v) ? v : invalid("« type_resto » inconnu.")) },
  origines_viandes: { key: "meatOrigins", parse: (v) => (isObject(v) ? v : invalid("« origines_viandes » attend un objet { \"boeuf\": \"France\", … }.")) },
  fermetures: { key: "closures", parse: (v) => (Array.isArray(v) ? v : invalid("« fermetures » attend une liste [{ \"from\": \"2026-10-01\", \"until\": \"2026-10-07\", \"note\": \"Congés\" }].")) },
  emplacement_du_jour: { key: "locationOverride", parse: (v) => {
    if (v === null) return null;
    if (!isObject(v) || typeof v.date !== "string" || !DATE_KEY.test(v.date) || typeof v.address !== "string" || !v.address.trim()) {
      return invalid("« emplacement_du_jour » attend { \"date\": \"AAAA-MM-JJ\", \"address\": \"…\", \"note\": \"…\" }, ou null pour l'effacer.");
    }
    return { date: v.date, address: v.address.trim().slice(0, 200), note: typeof v.note === "string" ? v.note.trim().slice(0, 200) : "" };
  } },
};

/** Les blocs fusionnés champ par champ avec l'existant, et le type de chaque champ. */
export const MERGED_BLOCKS = {
  modes: { key: "modes", fields: { emporter: "bool", place: "bool", livraison: "bool" } },
  paiements: { key: "payments", fields: { cb: "bool", applepay: "bool", especes: "bool", tickets: "bool" } },
  creneaux: { key: "slots", fields: { interval: "int", capacity: "int", lead: "int" } },
  reservation: {
    key: "reservation",
    fields: { enabled: "bool", seats: "int", duration: "int", maxParty: "int", lead: "int", interval: "int", services: "services", freeze: "int" },
  },
} as const satisfies Record<string, { key: keyof ConfigPatch; fields: Record<string, "bool" | "int" | "services"> }>;

export type SiteSettingsInput = {
  /** Champs remplacés tels quels. */
  patch: ConfigPatch;
  /** Jours d'horaires fournis — les autres jours restent. */
  schedule?: Partial<WeekSchedule>;
  /** Emplacements photo : URL à poser, null à retirer. */
  photos?: Record<string, string | null>;
  /** Textes des pages : page → champ → valeur (null retire le champ, qui reprend son défaut). */
  pages?: Record<string, Record<string, unknown>>;
  /** Blocs de réglages : champs fournis seulement. */
  blocks?: Partial<Record<"modes" | "payments" | "slots" | "reservation", Record<string, unknown>>>;
  /** Drapeau démo (colonne à part : il ne passe pas par ConfigPatch). */
  demo?: boolean;
};

/** Les clés que site_modifier comprend — pour le message d'une clé inconnue. */
export const SITE_SETTING_KEYS = [...Object.keys(SIMPLE_FIELDS), "horaires", "photos", "pages", ...Object.keys(MERGED_BLOCKS), "demo"];

function parseBlockField(kind: "bool" | "int" | "services", v: unknown, label: string): unknown {
  if (kind === "bool") return boolField(v, label);
  if (kind === "int") return numberField(v, label, { min: 0, max: 10_000, int: true });
  if (!Array.isArray(v)) return invalid(`« ${label} » attend une liste [{ "name": "Soir", "start": "18:30", "end": "22:30" }].`);
  const out = [];
  for (const s of v) {
    if (!isObject(s) || typeof s.name !== "string" || typeof s.start !== "string" || typeof s.end !== "string" || !HHMM.test(s.start) || !HHMM.test(s.end)) {
      return invalid(`« ${label} » : chaque service est { "name": "Soir", "start": "18:30", "end": "22:30" }.`);
    }
    out.push({ name: s.name.trim().slice(0, 40), start: s.start, end: s.end });
  }
  return out;
}

/**
 * Les arguments de site_modifier → ce qu'il faut écrire. Une clé inconnue est
 * une erreur : un modèle qui croit avoir changé un réglage doit l'apprendre.
 */
export function parseSiteSettings(raw: Raw): ({ ok: true } & SiteSettingsInput) | Invalid {
  const out: SiteSettingsInput = { patch: {} };
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    const simple = SIMPLE_FIELDS[key];
    if (simple) {
      const parsed = simple.parse(value, key);
      if (isInvalid(parsed)) return parsed;
      (out.patch as Record<string, unknown>)[simple.key] = parsed;
      continue;
    }
    if (key === "horaires") {
      const schedule = parseSchedule(value);
      if (isInvalid(schedule)) return schedule;
      out.schedule = schedule;
      continue;
    }
    if (key === "photos") {
      if (!isObject(value)) return invalid(`« photos » attend un objet { emplacement: URL } — emplacements : ${PHOTO_SLOTS.join(", ")}.`);
      const photos: Record<string, string | null> = {};
      for (const [slot, url] of Object.entries(value)) {
        if (!isPhotoSlot(slot)) return invalid(`Emplacement photo inconnu « ${slot} » — emplacements : ${PHOTO_SLOTS.join(", ")}.`);
        const parsed = imageField(url, `photos.${slot}`);
        if (isInvalid(parsed)) return parsed;
        photos[slot] = parsed;
      }
      out.photos = photos;
      continue;
    }
    if (key === "pages") {
      if (!isObject(value)) return invalid("« pages » attend un objet { page: { champ: valeur } } — lis site_lire pour les pages et leurs champs.");
      const pages: Record<string, Record<string, unknown>> = {};
      for (const [page, fields] of Object.entries(value)) {
        if (!/^[a-z][a-zA-Z0-9]*$/.test(page)) return invalid(`Nom de page invalide « ${page} ».`);
        if (!isObject(fields)) return invalid(`« pages.${page} » attend un objet { champ: valeur }.`);
        pages[page] = fields;
      }
      out.pages = pages;
      continue;
    }
    const block = MERGED_BLOCKS[key as keyof typeof MERGED_BLOCKS];
    if (block) {
      if (!isObject(value)) return invalid(`« ${key} » attend un objet — champs : ${Object.keys(block.fields).join(", ")}.`);
      const fields: Record<string, unknown> = {};
      for (const [field, v] of Object.entries(value)) {
        const kind = (block.fields as Record<string, "bool" | "int" | "services">)[field];
        if (!kind) return invalid(`Champ inconnu « ${key}.${field} » — champs : ${Object.keys(block.fields).join(", ")}.`);
        const parsed = parseBlockField(kind, v, `${key}.${field}`);
        if (isInvalid(parsed)) return parsed;
        fields[field] = parsed;
      }
      out.blocks = { ...out.blocks, [block.key]: fields };
      continue;
    }
    if (key === "demo") {
      const parsed = boolField(value, key);
      if (isInvalid(parsed)) return parsed;
      out.demo = parsed;
      continue;
    }
    return invalid(`Réglage inconnu « ${key} ». Réglages possibles : ${SITE_SETTING_KEYS.join(", ")}.`);
  }
  return { ok: true, ...out };
}

/** Fusion d'une page : null retire le champ (il reprend son texte par défaut). */
export function mergePages(
  current: Record<string, Record<string, unknown>>,
  incoming: Record<string, Record<string, unknown>>,
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = { ...current };
  for (const [page, fields] of Object.entries(incoming)) {
    const merged: Record<string, unknown> = { ...(isObject(current[page]) ? current[page] : {}) };
    for (const [field, value] of Object.entries(fields)) {
      if (value === null) delete merged[field];
      else merged[field] = value;
    }
    out[page] = merged;
  }
  return out;
}

/* ------------------------------------------------------------ Carte */

export const BADGE_TONES: BadgeTone[] = ["neutral", "tomato", "basil", "amber"];
export const VAT_CATEGORIES = ["immediat", "conditionne", "alcool", "autre"] as const;

/** Un article tel que site-store l'écrit : les conventions (menu-conventions.ts) passent ensuite. */
export type MenuItemFields = {
  name?: string;
  type?: MenuType;
  ingredients?: string;
  price?: number;
  was?: number | null;
  sizes?: MenuSize[];
  badges?: MenuBadge[];
  dispo?: boolean;
  vat_category?: (typeof VAT_CATEGORIES)[number];
  applies_to?: { types: MenuType[]; item_ids: string[] } | null;
  special_from?: string | null;
  special_until?: string | null;
  view3d_enabled?: boolean;
  /** URL d'image à poser (réhébergée si elle vient d'ailleurs) ; null retire la photo. */
  image?: string | null;
  image_focus_x?: number;
  image_focus_y?: number;
};

/**
 * Un article en clés françaises → champs d'écriture. `create` exige le nom,
 * le type et le prix ; en modification, seuls les champs fournis changent.
 */
export function parseMenuItem(raw: unknown, opts: { create: boolean; label?: string }): ({ ok: true; fields: MenuItemFields }) | Invalid {
  const where = opts.label ? `${opts.label} : ` : "";
  if (!isObject(raw)) return invalid(`${where}un article est un objet { "nom": …, "type": …, "prix": … }.`);
  const f: MenuItemFields = {};
  const known = new Set(["nom", "type", "ingredients", "prix", "prix_barre", "tailles", "badges", "disponible", "tva", "supplement_pour", "moment_du", "moment_au", "vue_3d", "image", "cadrage_x", "cadrage_y", "id"]);
  for (const key of Object.keys(raw)) if (!known.has(key)) return invalid(`${where}champ inconnu « ${key} ».`);

  if (raw.nom !== undefined) {
    const t = textField(raw.nom, "nom", 80);
    if (isInvalid(t)) return invalid(where + t.error);
    if (!t) return invalid(`${where}le nom ne peut pas être vide.`);
    f.name = t;
  }
  if (raw.type !== undefined) {
    if (typeof raw.type !== "string" || !MENU_TYPE_VALUES.includes(raw.type)) {
      return invalid(`${where}type inconnu « ${String(raw.type)} » — types : ${MENU_TYPE_VALUES.join(", ")} (side = accompagnements).`);
    }
    f.type = raw.type as MenuType;
  }
  if (raw.ingredients !== undefined) {
    const t = textField(raw.ingredients, "ingredients", 500);
    if (isInvalid(t)) return invalid(where + t.error);
    f.ingredients = t;
  }
  if (raw.prix !== undefined) {
    const n = numberField(raw.prix, "prix", { min: 0, max: 1000 });
    if (isInvalid(n)) return invalid(where + n.error);
    f.price = Math.round(n * 100) / 100;
  }
  if (raw.prix_barre !== undefined) {
    if (raw.prix_barre === null) f.was = null;
    else {
      const n = numberField(raw.prix_barre, "prix_barre", { min: 0, max: 1000 });
      if (isInvalid(n)) return invalid(where + n.error);
      f.was = Math.round(n * 100) / 100;
    }
  }
  if (raw.tailles !== undefined) {
    if (!Array.isArray(raw.tailles)) return invalid(`${where}« tailles » attend une liste [{ "libelle": "33 cm", "prix": 12.5 }].`);
    const sizes: MenuSize[] = [];
    for (const s of raw.tailles) {
      if (!isObject(s) || typeof s.libelle !== "string" || !s.libelle.trim()) return invalid(`${where}chaque taille est { "libelle": "33 cm", "prix": 12.5 }.`);
      const n = numberField(s.prix, "prix de la taille", { min: 0, max: 1000 });
      if (isInvalid(n)) return invalid(where + n.error);
      sizes.push({ label: s.libelle.trim().slice(0, 40), price: Math.round(n * 100) / 100 });
    }
    f.sizes = sizes;
  }
  if (raw.badges !== undefined) {
    if (!Array.isArray(raw.badges)) return invalid(`${where}« badges » attend une liste [{ "libelle": "Végé", "ton": "basil" }].`);
    const badges: MenuBadge[] = [];
    for (const b of raw.badges) {
      if (!isObject(b) || typeof b.libelle !== "string" || !b.libelle.trim()) return invalid(`${where}chaque badge est { "libelle": "Végé", "ton": "basil" }.`);
      const tone = b.ton === undefined ? undefined : (b.ton as BadgeTone);
      if (tone !== undefined && !BADGE_TONES.includes(tone)) return invalid(`${where}ton de badge inconnu « ${String(b.ton)} » — tons : ${BADGE_TONES.join(", ")}.`);
      badges.push({ label: b.libelle.trim().slice(0, 24), ...(tone ? { tone } : {}) });
    }
    f.badges = badges;
  }
  if (raw.disponible !== undefined) {
    const b = boolField(raw.disponible, "disponible");
    if (isInvalid(b)) return invalid(where + b.error);
    f.dispo = b;
  }
  if (raw.tva !== undefined) {
    if (!VAT_CATEGORIES.includes(raw.tva as (typeof VAT_CATEGORIES)[number])) return invalid(`${where}« tva » inconnue — valeurs : ${VAT_CATEGORIES.join(", ")}.`);
    f.vat_category = raw.tva as (typeof VAT_CATEGORIES)[number];
  }
  if (raw.supplement_pour !== undefined) {
    const s = raw.supplement_pour;
    if (s === null) f.applies_to = null;
    else {
      if (!isObject(s)) return invalid(`${where}« supplement_pour » attend { "types": ["pizza"], "articles": [] }.`);
      const types = Array.isArray(s.types) ? s.types.filter((t): t is MenuType => typeof t === "string" && MENU_TYPE_VALUES.includes(t)) : [];
      const ids = Array.isArray(s.articles) ? s.articles.filter((t): t is string => typeof t === "string" && !!t) : [];
      f.applies_to = { types, item_ids: ids };
    }
  }
  for (const [key, field] of [["moment_du", "special_from"], ["moment_au", "special_until"]] as const) {
    const v = raw[key];
    if (v === undefined) continue;
    if (v !== null && (typeof v !== "string" || !DATE_KEY.test(v))) return invalid(`${where}« ${key} » attend une date AAAA-MM-JJ, ou null.`);
    f[field] = v as string | null;
  }
  if (raw.vue_3d !== undefined) {
    const b = boolField(raw.vue_3d, "vue_3d");
    if (isInvalid(b)) return invalid(where + b.error);
    f.view3d_enabled = b;
  }
  if (raw.image !== undefined) {
    const img = imageField(raw.image, "image");
    if (isInvalid(img)) return invalid(where + img.error);
    f.image = img;
  }
  for (const [key, field] of [["cadrage_x", "image_focus_x"], ["cadrage_y", "image_focus_y"]] as const) {
    if (raw[key] === undefined) continue;
    const n = numberField(raw[key], key, { min: 0, max: 100 });
    if (isInvalid(n)) return invalid(where + n.error);
    f[field] = Math.round(n);
  }

  if (opts.create) {
    if (!f.name) return invalid(`${where}« nom » est obligatoire.`);
    if (!f.type) return invalid(`${where}« type » est obligatoire — ${MENU_TYPE_VALUES.join(", ")}.`);
    if (f.price === undefined && !f.sizes?.length) return invalid(`${where}« prix » est obligatoire (ou des « tailles »).`);
  }
  return { ok: true, fields: f };
}

/* ------------------------------------------------------------ Équipe */

export type TeamMemberFields = { name: string; role: string; bio: string; photo_url: string | null };

export function parseTeamMember(raw: unknown, label: string): ({ ok: true; member: TeamMemberFields }) | Invalid {
  if (!isObject(raw)) return invalid(`${label} : attendu { "nom": …, "role": …, "bio": …, "photo": … }.`);
  const name = textField(raw.nom, "nom", 80);
  if (isInvalid(name)) return invalid(`${label} : ${name.error}`);
  if (!name) return invalid(`${label} : le nom est obligatoire.`);
  const role = raw.role === undefined ? "" : textField(raw.role, "role", 80);
  if (isInvalid(role)) return invalid(`${label} : ${role.error}`);
  const bio = raw.bio === undefined ? "" : textField(raw.bio, "bio", 600);
  if (isInvalid(bio)) return invalid(`${label} : ${bio.error}`);
  const photo = raw.photo === undefined ? null : imageField(raw.photo, "photo");
  if (isInvalid(photo)) return invalid(`${label} : ${photo.error}`);
  return { ok: true, member: { name, role, bio, photo_url: photo } };
}
