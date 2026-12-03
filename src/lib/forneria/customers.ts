import type { OrderItem, OrderMode, OrderStatus } from "@/lib/forneria/types";

/**
 * Helpers purs du suivi clients : identité (téléphone normalisé, fallback email),
 * agrégation des commandes en fiches clients, export CSV et séries pour les stats.
 * Aucun import serveur — utilisables côté client comme côté serveur, testés vitest.
 */

/** Commande réduite aux colonnes utiles au carnet clients et aux stats. */
export type InsightOrder = {
  id: string;
  public_ref: string;
  client_name: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  items: OrderItem[];
  total: number;
  mode: OrderMode;
  status: OrderStatus;
  /** Canal de la commande ("ligne", "tel"…) — sert aux stats d'upsell. */
  source?: string;
  marketing_consent: boolean | null;
  created_at: string;
};

export type ReservationContact = {
  name: string;
  phone: string | null;
  email?: string | null;
  created_at: string;
};

export type CustomerAgg = {
  key: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  /** Dernier consentement exprimé (null = jamais demandé, commandes d'avant la case). */
  marketingConsent: boolean | null;
  orderCount: number;
  totalSpent: number;
  avgBasket: number;
  lastOrderAt: string | null;
  reservationCount: number;
  favoriteItem: string | null;
  /** Historique des commandes non annulées, la plus récente d'abord. */
  orders: { ref: string; date: string; total: number; label: string }[];
};

/**
 * "06 12.34-56 78", "+33 6 12 34 56 78", "0033612345678" → "0612345678".
 * Tout ce qui n'est pas un numéro français à 10 chiffres → null.
 */
/** Le même numéro au format E.164 (« +33612345678 »), pour Twilio et ElevenLabs ; null si ce n'est pas un numéro français. */
export function phoneToE164FR(raw: string | null | undefined): string | null {
  const fr = normalizePhoneFR(raw);
  return fr ? `+33${fr.slice(1)}` : null;
}

/** Un numéro français E.164 est-il un mobile (06/07) — le seul qui reçoit un SMS ? */
export function isFrenchMobile(e164: string | null | undefined): boolean {
  return !!e164 && /^\+33[67]\d{8}$/.test(e164);
}

export function normalizePhoneFR(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.replace(/[^\d+]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (s.startsWith("+")) {
    if (!s.startsWith("+33")) return null;
    s = `0${s.slice(3)}`;
  }
  return /^0\d{9}$/.test(s) ? s : null;
}

/** "Giulia Rossi" → { firstName: "Giulia", lastName: "Rossi" } — 1er token = prénom. */
export function splitClientName(name: string | null | undefined): { firstName: string; lastName: string } {
  const tokens = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return { firstName: "", lastName: "" };
  return { firstName: tokens[0], lastName: tokens.slice(1).join(" ") };
}

/**
 * Clé d'identité d'un client : téléphone normalisé en priorité (obligatoire à la
 * commande), sinon les chiffres bruts (numéro étranger : stable même si non FR),
 * sinon l'email. Rien d'exploitable → null (exclu du carnet).
 */
export function customerKey(phone?: string | null, email?: string | null): string | null {
  const norm = normalizePhoneFR(phone);
  if (norm) return `p:${norm}`;
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length >= 6) return `p:${digits}`;
  const mail = (email || "").trim().toLowerCase();
  if (mail.includes("@")) return `e:${mail}`;
  return null;
}

/** Libellé court d'une commande pour l'historique : "2× Margherita, 1× Tiramisu". */
function orderLabel(items: OrderItem[]): string {
  return items.map((it) => `${it.qty}× ${it.name}${it.size ? ` (${it.size})` : ""}`).join(", ");
}

const ts = (iso: string) => new Date(iso).getTime() || 0;

/**
 * Agrège les commandes (et réservations) en fiches clients, fusionnées par
 * `customerKey`. Les commandes annulées ne comptent ni dans les montants ni dans
 * l'historique, mais leurs coordonnées et leur consentement restent valables.
 * Les réservations enrichissent (compteur, email/nom manquants) sans dépenser.
 * Résultat trié par total dépensé décroissant.
 */
export function aggregateCustomers(orders: InsightOrder[], reservations: ReservationContact[] = []): CustomerAgg[] {
  type Acc = {
    key: string;
    // Coordonnées et consentement : on garde la valeur la plus récente non vide.
    firstName: string;
    lastName: string;
    nameAt: number;
    phone: string | null;
    email: string | null;
    emailAt: number;
    consent: boolean | null;
    consentAt: number;
    orderCount: number;
    totalSpent: number;
    lastOrderAt: string | null;
    reservationCount: number;
    itemTally: Map<string, number>;
    orders: { ref: string; date: string; total: number; label: string }[];
  };
  const map = new Map<string, Acc>();
  const get = (key: string): Acc => {
    let acc = map.get(key);
    if (!acc) {
      acc = {
        key,
        firstName: "",
        lastName: "",
        nameAt: -1,
        phone: null,
        email: null,
        emailAt: -1,
        consent: null,
        consentAt: -1,
        orderCount: 0,
        totalSpent: 0,
        lastOrderAt: null,
        reservationCount: 0,
        itemTally: new Map(),
        orders: [],
      };
      map.set(key, acc);
    }
    return acc;
  };

  for (const o of orders) {
    const key = customerKey(o.phone, o.email);
    if (!key) continue;
    const acc = get(key);
    const at = ts(o.created_at);

    if (at > acc.nameAt) {
      const legacy = splitClientName(o.client_name);
      acc.firstName = (o.first_name || legacy.firstName).trim();
      acc.lastName = (o.last_name || legacy.lastName).trim();
      acc.nameAt = at;
    }
    const norm = normalizePhoneFR(o.phone);
    if (norm) acc.phone = norm;
    else if (o.phone && !acc.phone) acc.phone = o.phone.trim();
    if (o.email && at > acc.emailAt) {
      acc.email = o.email.trim().toLowerCase();
      acc.emailAt = at;
    }
    if (o.marketing_consent !== null && at > acc.consentAt) {
      acc.consent = o.marketing_consent;
      acc.consentAt = at;
    }

    if (o.status === "annulee") continue;
    acc.orderCount += 1;
    acc.totalSpent += o.total;
    if (!acc.lastOrderAt || at > ts(acc.lastOrderAt)) acc.lastOrderAt = o.created_at;
    for (const it of o.items) acc.itemTally.set(it.name, (acc.itemTally.get(it.name) || 0) + it.qty);
    acc.orders.push({ ref: o.public_ref, date: o.created_at, total: o.total, label: orderLabel(o.items) });
  }

  for (const r of reservations) {
    const key = customerKey(r.phone, r.email);
    if (!key) continue;
    const acc = get(key);
    const at = ts(r.created_at);
    acc.reservationCount += 1;
    if (at > acc.nameAt) {
      const split = splitClientName(r.name);
      // Une résa ne remplace un nom de commande que si la fiche n'en a pas encore.
      if (!acc.firstName && !acc.lastName) {
        acc.firstName = split.firstName;
        acc.lastName = split.lastName;
      }
      acc.nameAt = at;
    }
    if (!acc.phone && normalizePhoneFR(r.phone)) acc.phone = normalizePhoneFR(r.phone);
    if (!acc.phone && r.phone) acc.phone = r.phone.trim();
    if (r.email && !acc.email) acc.email = r.email.trim().toLowerCase();
  }

  const out: CustomerAgg[] = [];
  for (const acc of map.values()) {
    let favoriteItem: string | null = null;
    let best = 0;
    for (const [name, qty] of acc.itemTally) {
      if (qty > best) {
        best = qty;
        favoriteItem = name;
      }
    }
    acc.orders.sort((a, b) => ts(b.date) - ts(a.date));
    out.push({
      key: acc.key,
      firstName: acc.firstName,
      lastName: acc.lastName,
      phone: acc.phone,
      email: acc.email,
      marketingConsent: acc.consent,
      orderCount: acc.orderCount,
      totalSpent: acc.totalSpent,
      avgBasket: acc.orderCount ? acc.totalSpent / acc.orderCount : 0,
      lastOrderAt: acc.lastOrderAt,
      reservationCount: acc.reservationCount,
      favoriteItem,
      orders: acc.orders,
    });
  }
  out.sort((a, b) => b.totalSpent - a.totalSpent);
  return out;
}

const csvCell = (v: string): string => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csvAmount = (n: number): string => n.toFixed(2).replace(".", ",");
const csvDate = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

/**
 * CSV Excel FR : BOM UTF-8, séparateur « ; », montants à virgule.
 * `consentement_marketing` distingue oui / non / inconnu (commandes d'avant la case) :
 * inconnu n'est PAS un refus — au destinataire d'appliquer sa politique.
 */
export function toCustomersCsv(rows: CustomerAgg[]): string {
  const header = "prenom;nom;telephone;email;nb_commandes;total_depense;panier_moyen;derniere_commande;pizza_preferee;consentement_marketing";
  const lines = rows.map((r) =>
    [
      csvCell(r.firstName),
      csvCell(r.lastName),
      csvCell(r.phone || ""),
      csvCell(r.email || ""),
      String(r.orderCount),
      csvAmount(r.totalSpent),
      csvAmount(r.avgBasket),
      csvDate(r.lastOrderAt),
      csvCell(r.favoriteItem || ""),
      r.marketingConsent === true ? "oui" : r.marketingConsent === false ? "non" : "inconnu",
    ].join(";"),
  );
  return "\ufeff" + [header, ...lines].join("\n");
}

// ---------------------------------------------------------------------------
// Séries temporelles pour la page Statistiques.

/** Lundi de la semaine du jour donné (heure locale, à minuit). */
function mondayOf(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

const countedForRevenue = (o: Pick<InsightOrder, "status">) => o.status !== "annulee";

/**
 * CA des `n` dernières semaines (lundi→dimanche), la plus ancienne d'abord,
 * semaine courante incluse. `label` = lundi au format « 12/05 ».
 */
export function weeklyRevenue(orders: Pick<InsightOrder, "total" | "status" | "created_at">[], n: number, now: Date = new Date()): { label: string; total: number }[] {
  const weeks: { start: Date; label: string; total: number }[] = [];
  const current = mondayOf(now);
  for (let i = n - 1; i >= 0; i--) {
    const start = new Date(current);
    start.setDate(start.getDate() - i * 7);
    weeks.push({ start, label: `${String(start.getDate()).padStart(2, "0")}/${String(start.getMonth() + 1).padStart(2, "0")}`, total: 0 });
  }
  for (const o of orders) {
    if (!countedForRevenue(o)) continue;
    const t = mondayOf(new Date(o.created_at)).getTime();
    const w = weeks.find((x) => x.start.getTime() === t);
    if (w) w.total += o.total;
  }
  return weeks.map(({ label, total }) => ({ label, total }));
}

/**
 * CA des `n` derniers mois, le plus ancien d'abord, mois courant inclus.
 * `label` = mois court français (« mai », « juin »).
 */
export function monthlyRevenue(orders: Pick<InsightOrder, "total" | "status" | "created_at">[], n: number, now: Date = new Date()): { label: string; total: number }[] {
  const fmt = new Intl.DateTimeFormat("fr-FR", { month: "short" });
  const months: { y: number; m: number; label: string; total: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ y: d.getFullYear(), m: d.getMonth(), label: fmt.format(d).replace(".", ""), total: 0 });
  }
  for (const o of orders) {
    if (!countedForRevenue(o)) continue;
    const d = new Date(o.created_at);
    const mth = months.find((x) => x.y === d.getFullYear() && x.m === d.getMonth());
    if (mth) mth.total += o.total;
  }
  return months.map(({ label, total }) => ({ label, total }));
}

// Weekday/heure calculés dans le fuseau de la pizzeria : le serveur (Vercel)
// tourne en UTC, une commande de 19h à Paris y est datée 17h ou 18h.
const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
function weekdayInTz(iso: string, timeZone: string): number {
  const wd = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(new Date(iso));
  return WEEKDAY_INDEX[wd] ?? 0;
}
function hourInTz(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).formatToParts(new Date(iso));
  return Number(parts.find((p) => p.type === "hour")?.value ?? 0);
}

const WD_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const WD_FULL = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** Nombre de commandes (non annulées) par jour de semaine, lundi d'abord. */
export function orderCountByWeekday(orders: Pick<InsightOrder, "status" | "created_at">[], timeZone = "Europe/Paris"): { label: string; count: number }[] {
  const counts = new Array<number>(7).fill(0);
  for (const o of orders) {
    if (!countedForRevenue(o)) continue;
    counts[weekdayInTz(o.created_at, timeZone)] += 1;
  }
  return WD_SHORT.map((label, i) => ({ label, count: counts[i] }));
}

/**
 * Moment de pointe des commandes : le jour de semaine le plus chargé, puis
 * l'heure la plus chargée DE CE JOUR (« le vendredi, surtout 19h–20h »).
 * null tant qu'il n'y a aucune commande.
 */
export function peakOrderMoment(orders: Pick<InsightOrder, "status" | "created_at">[], timeZone = "Europe/Paris"): { dayLabel: string; hour: number; count: number } | null {
  const counted = orders.filter(countedForRevenue);
  if (!counted.length) return null;
  const dayCounts = new Array<number>(7).fill(0);
  for (const o of counted) dayCounts[weekdayInTz(o.created_at, timeZone)] += 1;
  const dayIdx = dayCounts.indexOf(Math.max(...dayCounts));
  const hourCounts = new Array<number>(24).fill(0);
  for (const o of counted) {
    if (weekdayInTz(o.created_at, timeZone) !== dayIdx) continue;
    hourCounts[hourInTz(o.created_at, timeZone)] += 1;
  }
  const hour = hourCounts.indexOf(Math.max(...hourCounts));
  return { dayLabel: WD_FULL[dayIdx], hour, count: dayCounts[dayIdx] };
}

/**
 * CA moyen par jour de semaine : total du jour ÷ nb de dates DISTINCTES avec au
 * moins une commande ce jour-là (une pizzeria fermée le lundi n'est pas pénalisée).
 * Retourne 7 entrées, lundi d'abord.
 */
export function revenueByWeekday(orders: Pick<InsightOrder, "total" | "status" | "created_at">[], timeZone = "Europe/Paris"): { label: string; avg: number; total: number; days: number }[] {
  const labels = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
  // fr-CA = YYYY-MM-DD : clé de date stable dans le fuseau de la pizzeria.
  const dateFmt = new Intl.DateTimeFormat("fr-CA", { timeZone });
  const totals = new Array<number>(7).fill(0);
  const dates: Set<string>[] = labels.map(() => new Set());
  for (const o of orders) {
    if (!countedForRevenue(o)) continue;
    const wd = weekdayInTz(o.created_at, timeZone);
    totals[wd] += o.total;
    dates[wd].add(dateFmt.format(new Date(o.created_at)));
  }
  return labels.map((label, i) => ({
    label,
    total: totals[i],
    days: dates[i].size,
    avg: dates[i].size ? totals[i] / dates[i].size : 0,
  }));
}
