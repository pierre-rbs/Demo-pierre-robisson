/**
 * Forneria — les règles d'une prise de commande, PURES et partagées.
 *
 * Trois portes mènent à une commande « nouvelle » : la vitrine (le client
 * remplit un panier), le standard téléphonique (un modèle transcrit ce que
 * l'appelant a dit) et, demain, l'ajout au comptoir. Chacune arrive avec ses
 * lignes plus ou moins sûres — des ids depuis la vitrine, des NOMS depuis le
 * téléphone — mais toutes doivent aboutir au même snapshot de commande, aux
 * mêmes prix relus en base, et au même refus quand la carte, le mode, le
 * créneau ou le minimum ne suivent pas. Ici vit cette seule implémentation ;
 * intake/place-order.ts la branche sur la base.
 *
 * Les messages d'erreur se lisent à voix haute (le standard les répète au
 * client) ET s'affichent sur la vitrine : ils sont neutres, sans tu ni vous.
 */
import { orderHorizonDays, validatePickupSlot, type BookedLookup, type SlotErrorCode } from "../availability";
import { normalizePhoneFR } from "../customers";
import { minToLabel } from "../format";
import { isSpecialVisible } from "../menu-special";
import { supplementApplies } from "../supplements";
import { addDaysToDateKey, dateKeyInTz, dateKeyLabel } from "../time";
import type { OrderItem, OrderMode, PizzeriaConfig, SupplementTargets } from "../types";

/** Ce qu'on relit de `menu_item` pour prendre une commande. */
export type IntakeMenuRow = {
  id: string;
  name: string;
  type: string;
  price: number | string;
  sizes?: unknown;
  applies_to?: unknown;
  dispo: boolean;
  special_from?: string | null;
  special_until?: string | null;
};

/** Une ligne demandée : par `id` (vitrine) ou par `name` (téléphone) ; les suppléments suivent la même logique. */
export type IntakeLine = { id?: string; name?: string; qty: number; size?: string; supplements?: string[]; note?: string; upsell?: boolean };

export type IntakeInput = {
  lines: IntakeLine[];
  mode: OrderMode;
  slot: { dateKey: string; mins: number } | null;
  firstName: string;
  lastName?: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
};

export type IntakeErrorCode =
  | "empty_cart"
  | "invalid_qty"
  | "unknown_item"
  | "unavailable_item"
  | "supplement_alone"
  | "special_ended"
  | "size_required"
  | "unknown_size"
  | "unknown_supplement"
  | "supplement_not_applicable"
  | "mode_disabled"
  | "min_order"
  | "missing_contact"
  | "invalid_email"
  | "invalid_phone"
  | "missing_address"
  | "slot_required"
  | SlotErrorCode;

export type IntakeError = { code: IntakeErrorCode; message: string; itemName?: string; detail?: string; suggestions?: string[] };

export type ResolvedLines = { items: OrderItem[]; subtotal: number; pizzaCount: number };

export type IntakeRulesConfig = Pick<PizzeriaConfig, "schedule" | "slots" | "timezone" | "forceClosed" | "modes" | "minOrder" | "deliveryFee" | "orderHorizonDays"> &
  Partial<Pick<PizzeriaConfig, "closures">>;

export type IntakeRulesOptions = {
  /** Le créneau est obligatoire (standard) ; la vitrine tolère « dès que possible ». */
  requireSlot: boolean;
  /** `fr` : un numéro français à 10 chiffres, normalisé ; `lenient` : non vide. */
  phoneRule: "lenient" | "fr";
  requireEmail: boolean;
};

const EMAIL_RE = /^\S+@\S+\.\S+$/;

/* ----------------------------------------------------------- noms de la carte */

const STOP = new Set(["la", "le", "les", "l", "un", "une", "des", "du", "de", "d", "et", "avec", "pizza", "pizzas"]);

/** Minuscules, sans accents ni ponctuation — la base de toute comparaison de libellés. */
export function normalizeLabel(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const tokensOf = (s: string) => normalizeLabel(s).split(" ").filter((t) => t && !STOP.has(t));

/**
 * Retrouve un article par ce qu'un client en dit : « la margherita », « pizza
 * Reine ». Exact (sans accents ni articles) d'abord ; sinon la meilleure
 * couverture de mots quand elle est nette ; sinon jusqu'à trois suggestions
 * pour que l'agent — ou le client — précise.
 */
export function matchMenuName<T extends { name: string }>(name: string, candidates: readonly T[]): { item?: T; suggestions: string[] } {
  const q = normalizeLabel(name);
  if (!q) return { suggestions: [] };
  const exact = candidates.find((c) => normalizeLabel(c.name) === q);
  if (exact) return { item: exact, suggestions: [] };
  const qt = tokensOf(name);
  if (!qt.length) return { suggestions: [] };
  const scored = candidates
    .map((c) => {
      const ct = tokensOf(c.name);
      const common = ct.filter((t) => qt.includes(t)).length;
      return { c, score: ct.length ? common / Math.max(qt.length, ct.length) : 0 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length && scored[0].score >= 0.75 && (scored.length === 1 || scored[1].score < scored[0].score)) {
    return { item: scored[0].c, suggestions: [] };
  }
  return { suggestions: scored.slice(0, 3).map((x) => x.c.name) };
}

type Size = { label: string; price: number };

function sizesOf(row: IntakeMenuRow): Size[] {
  return ((row.sizes as Size[] | null) || []).filter((s) => s && typeof s.label === "string" && typeof s.price === "number");
}

/** « 33 », « grande », « 33 cm » : la taille dont le libellé partage un mot avec la demande. */
function matchSize(wanted: string, sizes: Size[]): Size | undefined {
  const q = normalizeLabel(wanted);
  if (!q) return undefined;
  const exact = sizes.find((s) => normalizeLabel(s.label) === q);
  if (exact) return exact;
  const qt = q.split(" ");
  return sizes.find((s) => {
    const st = normalizeLabel(s.label).split(" ");
    return qt.some((t) => st.includes(t)) || st.some((t) => qt.includes(t));
  });
}

/* ------------------------------------------------------------- les lignes */

/**
 * Relit chaque ligne sur la carte et fige le snapshot (nom, taille, prix
 * unitaire suppléments inclus). `byName` = les lignes viennent du téléphone :
 * on retrouve l'article par son nom, et une taille est exigée dès que
 * l'article en a plusieurs. Par id (vitrine), une taille absente vaut le prix
 * de base, comme avant.
 */
export function resolveLines(
  lines: IntakeLine[],
  menu: readonly IntakeMenuRow[],
  opts: { byName: boolean; now: Date; timezone?: string | null },
): ({ ok: true } & ResolvedLines) | { ok: false; error: IntakeError } {
  if (!lines?.length) return { ok: false, error: err("empty_cart") };
  const products = menu.filter((m) => m.type !== "supplement");
  const allSupplements = menu.filter((m) => m.type === "supplement");
  const byId = new Map(menu.map((m) => [m.id, m]));
  const items: OrderItem[] = [];
  let subtotal = 0;
  let pizzaCount = 0;

  for (const line of lines) {
    const label = line.name || line.id || "?";
    if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > 50) return { ok: false, error: err("invalid_qty", { itemName: label }) };

    let m: IntakeMenuRow | undefined;
    if (opts.byName) {
      const found = matchMenuName(line.name || "", products);
      if (!found.item) {
        if (matchMenuName(line.name || "", allSupplements).item) return { ok: false, error: err("supplement_alone", { itemName: label }) };
        return { ok: false, error: err("unknown_item", { itemName: label, suggestions: found.suggestions }) };
      }
      m = found.item;
    } else {
      m = line.id ? byId.get(line.id) : undefined;
      if (!m) {
        const found = line.name ? matchMenuName(line.name, products) : { suggestions: [] };
        return { ok: false, error: err("unknown_item", { itemName: label, suggestions: found.suggestions }) };
      }
    }
    if (m.type === "supplement") return { ok: false, error: err("supplement_alone", { itemName: m.name }) };
    if (m.dispo === false) return { ok: false, error: err("unavailable_item", { itemName: m.name }) };
    if (!isSpecialVisible(m, opts.now, opts.timezone)) return { ok: false, error: err("special_ended", { itemName: m.name }) };

    const sizes = sizesOf(m);
    let size: Size | undefined;
    if (line.size) {
      size = matchSize(line.size, sizes);
      if (!size && sizes.length) return { ok: false, error: err("unknown_size", { itemName: m.name, suggestions: sizes.map((s) => s.label) }) };
    } else if (opts.byName && sizes.length > 1) {
      return { ok: false, error: err("size_required", { itemName: m.name, suggestions: sizes.map((s) => s.label) }) };
    } else if (opts.byName && sizes.length === 1) {
      size = sizes[0];
    }

    const supplements: NonNullable<OrderItem["supplements"]> = [];
    for (const wanted of line.supplements ?? []) {
      const product = { id: m.id, type: m.type };
      let sup: IntakeMenuRow;
      if (opts.byName) {
        const applicable = allSupplements.filter((s) => s.dispo !== false && supplementApplies(s.applies_to as SupplementTargets | null, product));
        const found = matchMenuName(wanted, applicable);
        if (!found.item) {
          const anywhere = matchMenuName(wanted, allSupplements).item;
          if (anywhere) return { ok: false, error: err("supplement_not_applicable", { itemName: m.name, detail: anywhere.name }) };
          return { ok: false, error: err("unknown_supplement", { itemName: m.name, detail: wanted, suggestions: found.suggestions }) };
        }
        sup = found.item;
      } else {
        const candidate = byId.get(wanted);
        if (!candidate || candidate.type !== "supplement" || candidate.dispo !== true || !supplementApplies(candidate.applies_to as SupplementTargets | null, product)) {
          return { ok: false, error: err("supplement_not_applicable", { itemName: m.name, detail: candidate?.name || "Un supplément" }) };
        }
        sup = candidate;
      }
      supplements.push({ id: sup.id, name: sup.name, price: Number(sup.price) });
    }

    const unit = (size?.price ?? Number(m.price)) + supplements.reduce((s, x) => s + x.price, 0);
    subtotal += unit * line.qty;
    if (m.type === "pizza") pizzaCount += line.qty;
    items.push({
      id: m.id,
      name: m.name,
      qty: line.qty,
      size: size?.label,
      unit_price: unit,
      supplements: supplements.length ? supplements : undefined,
      note: line.note?.trim() || undefined,
      upsell: line.upsell === true || undefined,
    });
  }
  return { ok: true, items, subtotal: Math.round(subtotal * 100) / 100, pizzaCount };
}

/* ------------------------------------------------------------- les règles */

/**
 * Mode de service, minimum de livraison, coordonnées, créneau : tout ce qui ne
 * dépend pas d'une ligne. Rend le total (frais compris) et les coordonnées
 * normalisées à écrire en base.
 */
export function checkOrderRules(
  config: IntakeRulesConfig,
  input: Pick<IntakeInput, "mode" | "slot" | "firstName" | "phone" | "email" | "address">,
  resolved: ResolvedLines,
  booked: BookedLookup,
  now: Date,
  opts: IntakeRulesOptions,
): { ok: true; total: number; fees: number; phone: string; email: string | null } | { ok: false; error: IntakeError } {
  const modes = config.modes || { emporter: true, place: true, livraison: true };
  const enabled = input.mode === "emporter" ? modes.emporter !== false : input.mode === "livraison" ? modes.livraison !== false : modes.place !== false;
  if (!enabled) return { ok: false, error: err("mode_disabled", { detail: input.mode }) };

  if (input.mode === "livraison") {
    if (!input.address?.trim()) return { ok: false, error: err("missing_address") };
    const min = Number(config.minOrder) || 0;
    if (min > 0 && resolved.subtotal < min) return { ok: false, error: err("min_order", { detail: String(min) }) };
  }

  if (!input.firstName?.trim() || !input.phone?.trim()) return { ok: false, error: err("missing_contact") };
  let phone = input.phone.trim();
  if (opts.phoneRule === "fr") {
    const fr = normalizePhoneFR(phone);
    if (!fr) return { ok: false, error: err("invalid_phone") };
    phone = fr;
  }
  const email = (input.email || "").trim().toLowerCase() || null;
  if (opts.requireEmail && !email) return { ok: false, error: err("invalid_email") };
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: err("invalid_email") };

  if (!input.slot) {
    if (opts.requireSlot) return { ok: false, error: err("slot_required") };
  } else {
    const v = validatePickupSlot(config, input.slot, resolved.pizzaCount || 1, booked, now);
    if (!v.ok) return { ok: false, error: err(v.code, { config, now }) };
  }

  const fees = input.mode === "livraison" ? Number(config.deliveryFee) || 0 : 0;
  return { ok: true, total: Math.round((resolved.subtotal + fees) * 100) / 100, fees, phone, email };
}

/* ----------------------------------------------------------- les messages */

type MessageContext = { itemName?: string; detail?: string; suggestions?: string[]; config?: IntakeRulesConfig; now?: Date };

function err(code: IntakeErrorCode, ctx: MessageContext = {}): IntakeError {
  return { code, message: intakeMessage(code, ctx), itemName: ctx.itemName, detail: ctx.detail, suggestions: ctx.suggestions?.length ? ctx.suggestions : undefined };
}

const quote = (s?: string) => `« ${s || "cet article"} »`;
const list = (xs?: string[]) => (xs || []).join(", ");

/** La phrase d'un refus — neutre, courte, lisible à voix haute comme à l'écran. */
export function intakeMessage(code: IntakeErrorCode, ctx: MessageContext = {}): string {
  const s = ctx.suggestions?.length ? ` Peut-être : ${list(ctx.suggestions)} ?` : "";
  switch (code) {
    case "empty_cart":
      return "La commande est vide.";
    case "invalid_qty":
      return `Quantité invalide pour ${quote(ctx.itemName)}.`;
    case "unknown_item":
      return `${quote(ctx.itemName)} n'est pas à la carte.${s}`;
    case "unavailable_item":
      return `${quote(ctx.itemName)} est épuisé aujourd'hui.`;
    case "supplement_alone":
      return `${quote(ctx.itemName)} est un supplément : il s'ajoute à un plat, il ne se commande pas seul.`;
    case "special_ended":
      return `${quote(ctx.itemName)} n'est plus proposé.`;
    case "size_required":
      return `Il faut choisir une taille pour ${quote(ctx.itemName)} : ${list(ctx.suggestions)}.`;
    case "unknown_size":
      return `Cette taille n'existe pas pour ${quote(ctx.itemName)} — au choix : ${list(ctx.suggestions)}.`;
    case "unknown_supplement":
      return `Le supplément ${quote(ctx.detail)} n'existe pas.${s}`;
    case "supplement_not_applicable":
      return `Le supplément ${quote(ctx.detail)} ne se met pas sur ${quote(ctx.itemName)}.`;
    case "mode_disabled":
      return ctx.detail === "livraison" ? "La livraison n'est pas proposée." : ctx.detail === "emporter" ? "La vente à emporter n'est pas proposée." : "Ce mode de commande n'est pas proposé.";
    case "min_order":
      return `En livraison, la commande minimum est de ${ctx.detail} €.`;
    case "missing_contact":
      return "Il manque le prénom ou le numéro de téléphone.";
    case "invalid_email":
      return "L'adresse email est invalide.";
    case "invalid_phone":
      return "Le numéro de téléphone est invalide : il faut un numéro français à 10 chiffres.";
    case "missing_address":
      return "Il faut une adresse pour la livraison.";
    case "slot_required":
      return "Il faut choisir un créneau de retrait.";
    case "invalid_date":
      return "La date ou l'heure demandée est invalide.";
    case "past_day":
      return "Ce jour est passé.";
    case "beyond_horizon": {
      const cfg = ctx.config;
      if (!cfg) return "Cette date est trop lointaine pour une commande.";
      const last = addDaysToDateKey(dateKeyInTz(ctx.now ?? new Date(), cfg.timezone || "Europe/Paris"), orderHorizonDays(cfg));
      return `Les commandes sont prises jusqu'au ${dateKeyLabel(last)} au plus tard.`;
    }
    case "force_closed":
      return "C'est fermé exceptionnellement aujourd'hui.";
    case "closed_day":
      return "C'est fermé ce jour-là.";
    case "outside_hours":
      return "Cette heure est en dehors des horaires d'ouverture.";
    case "off_grid": {
      const interval = ctx.config?.slots?.interval || 15;
      return `Les créneaux sont toutes les ${interval} minutes — par exemple ${minToLabel(19 * 60)} ou ${minToLabel(19 * 60 + interval)}.`;
    }
    case "too_soon": {
      const lead = ctx.config?.slots?.lead || 20;
      return `Ce créneau est trop proche : il faut au moins ${lead} minutes de préparation.`;
    }
    case "full":
      return "Ce créneau est complet.";
  }
}
