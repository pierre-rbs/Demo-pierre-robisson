/**
 * Forneria — la préparation des cartes de l'assistant. Module pur.
 *
 * Un outil d'écriture ne modifie rien : à partir de ses arguments (déjà
 * vérifiés par tools.ts) et de l'état actuel (la carte, la config…), il
 * calcule ici :
 *  - `payload` : exactement ce que la validation appliquera (execute.ts) ;
 *  - `before` : l'état relu maintenant, comparé à l'état du moment au clic —
 *    si quelqu'un a changé la même chose entre-temps, on n'écrase pas ;
 *  - `preview` : la carte que le pizzaiolo lit, « avant → après » ;
 *  - `need` : la section exigée (getOwnerContext), `targetKey` (une nouvelle
 *    carte sur la même cible remplace l'ancienne) et le lien « Voir ».
 *
 * Les règles du serveur sont reprises ici pour refuser AVANT la carte ce que
 * l'action refuserait après le clic (tailles et prix barré, dates de la pizza
 * du moment, vue 3D des seuls plats dessinables : pizzas, burgers, salades…).
 */
import type { ConfigPatch } from "../actions/config";
import type { MenuItemInput } from "../actions/menu";
import type { OwnerReview } from "../queries";
import { getSchedule } from "../availability";
import { typeLabel } from "../cuisines";
import { DAYS } from "../defaults";
import { fmtPrice, fmtTime, minToLabel } from "../format";
import { matchMenuName, normalizeLabel } from "../intake/rules";
import { sectionsForConfigPatch, type Section } from "../sections";
import { parseHourLabel, resolveDayWord } from "../standard/tools";
import { STANDARD_VOICES } from "../standard/voices";
import { ACCENT_COLORS, FONTS, PRIMARY_COLORS, ROUNDNESS, SECONDARY_COLORS } from "../theme";
import { MEAT_FAMILIES } from "../allergens";
import { view3dDish } from "../view-3d";
import { addDaysToDateKey, dateKeyDiffDays, dateKeyInTz, dateKeyLabel, minutesInTz, parseDateKey } from "../time";
import { MAX_CLOSURE_DAYS, closureDays, closureLabel, currentClosures, parseClosures } from "../closures";
import type { Closure, CommentStatus, DaySchedule, MenuItem, MenuType, NewsPost, Order, PizzeriaConfig, Reservation, TeamMember } from "../types";
import { stableStringify } from "../config-patch";
import { PAGE_FIELD_BY_KEY, currentConceptSteps, currentFieldValue } from "./page-fields";
import type { AppearanceArgs, ArticleChange, SettingsArgs, TextsArgs, ToolArgs } from "./tools";
import type { CardLine, CardPreview } from "./types";

/** Ce qu'une action exige (même forme que owner.ts#Requirement). */
export type Need = Section | "owner" | readonly Section[] | { any: readonly Section[] };

export type WriteKind =
  | "ajouter_articles"
  | "gerer_fermetures"
  | "gerer_actualite"
  | "gerer_equipe"
  | "gerer_reservation"
  | "moderer_avis"
  | "modifier_apparence"
  | "modifier_articles"
  | "modifier_horaires"
  | "modifier_reglages"
  | "modifier_textes_site"
  | "ordonner_carte"
  | "poser_photo"
  | "prevenir_pierre"
  | "retirer_article";

export type Payloads = {
  modifier_articles: { items: { id: string; name: string; patch: Partial<MenuItemInput>; dispoOnly: boolean }[] };
  ajouter_articles: { items: MenuItemInput[] };
  retirer_article: { id: string; name: string };
  ordonner_carte: { type: MenuType; orderedIds: string[] };
  modifier_horaires: { days: Record<string, DaySchedule> };
  gerer_fermetures: { patch: { forceClosed?: boolean; closures?: Closure[] } };
  modifier_reglages: { patch: ConfigPatch };
  modifier_apparence: { patch: ConfigPatch };
  modifier_textes_site: { root: { tagline?: string; intro?: string }; pages: Record<string, Record<string, unknown>> };
  gerer_equipe: { op: "add"; member: { name: string; role: string; bio: string } } | { op: "update"; id: string; patch: { name?: string; role?: string; bio?: string } } | { op: "remove"; id: string; name: string };
  gerer_actualite: { op: "create"; title: string; body: string; published: boolean } | { op: "publish"; id: string; published: boolean } | { op: "delete"; id: string };
  gerer_reservation: { op: "add"; name: string; phone: string; party: number; date: string; mins: number; notes: string; force: boolean } | { op: "cancel"; id: string };
  moderer_avis: { items: { id: string; status: CommentStatus }[] };
  poser_photo: { target: "menu"; id: string; name: string; url: string } | { target: "slot"; slot: string; url: string } | { target: "logo"; light: boolean; url: string } | { target: "team"; id: string; name: string; url: string };
  prevenir_pierre: { message: string };
};

export type Prepared<K extends WriteKind = WriteKind> = {
  kind: K;
  targetKey: string;
  need: Need;
  payload: Payloads[K];
  /** L'état relu à la préparation (sérialisable) ; null quand il n'y a rien à comparer. */
  before: unknown;
  preview: CardPreview;
  href: string | null;
};

export type PrepareResult<K extends WriteKind = WriteKind> = { ok: true; prepared: Prepared<K> } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const ok = <K extends WriteKind>(prepared: Prepared<K>): PrepareResult<K> => ({ ok: true, prepared });

/* ------------------------------------------------------------ mise en forme */

const yesNo = (v: boolean | undefined | null) => (v ? "oui" : "non");
/** Un texte long, raccourci pour la carte. */
export function short(s: string | null | undefined, max = 90): string {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "(vide)";
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
const sizesLabel = (sizes: { label: string; price: number }[] | undefined | null) => (sizes?.length ? sizes.map((s) => `${s.label} ${fmtPrice(s.price)}`).join(" · ") : "prix unique");
const dayLabel = (d: DaySchedule | null | undefined) => (!d || d.closed || !d.slots.length ? "fermé" : d.slots.map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(" · "));
const windowLabel = (from?: string | null, until?: string | null) => (from && until ? `du ${dateKeyLabel(from)} au ${dateKeyLabel(until)}` : "non");
const minutes = (n: number) => `${n} min`;
/** « 2026-9-5 » → « 2026-09-05 ». */
function toIso(dateKey: string): string {
  const p = parseDateKey(dateKey);
  return p ? `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}` : dateKey;
}

function notFound(what: string, name: string, suggestions: string[]): { ok: false; error: string } {
  return fail(suggestions.length ? `Je ne trouve pas « ${name} » ${what}. Tu voulais dire : ${suggestions.join(", ")} ?` : `Je ne trouve pas « ${name} » ${what}.`);
}

/* ------------------------------------------------------------------- carte */

export function prepareModifierArticles(args: ToolArgs["modifier_articles"], state: { menu: MenuItem[]; cuisine?: string }): PrepareResult<"modifier_articles"> {
  const items: Payloads["modifier_articles"]["items"] = [];
  const beforeItems: { id: string; values: Record<string, unknown> }[] = [];
  const lines: CardLine[] = [];
  const seen = new Set<string>();

  for (const ch of args.changements) {
    const found = matchMenuName(ch.article, state.menu);
    if (!found.item) return notFound("sur la carte", ch.article, found.suggestions);
    const it = found.item;
    if (seen.has(it.id)) return fail(`« ${it.name} » apparaît deux fois : regroupe ses changements en un seul.`);
    seen.add(it.id);
    const res = articlePatch(it, ch, state.cuisine);
    if ("error" in res) return fail(res.error);
    if (!Object.keys(res.patch).length) continue;
    items.push({ id: it.id, name: it.name, patch: res.patch, dispoOnly: Object.keys(res.patch).length === 1 && "dispo" in res.patch });
    beforeItems.push({ id: it.id, values: res.before });
    lines.push(...res.lines);
  }
  if (!items.length) return fail("Rien ne change : ces articles ont déjà ces valeurs.");

  const allDispo = items.every((i) => i.dispoOnly);
  const single = items.length === 1 ? items[0] : null;
  const title = single
    ? single.dispoOnly
      ? single.patch.dispo
        ? `Remettre « ${single.name} » en vente`
        : `Mettre « ${single.name} » en rupture`
      : `Modifier « ${single.name} »`
    : `Modifier ${items.length} articles`;
  return ok({
    kind: "modifier_articles",
    targetKey: `menu:${items.map((i) => i.id).sort().join(",")}`,
    need: allDispo ? { any: ["menu", "standard"] } : "menu",
    payload: { items },
    before: { items: beforeItems },
    preview: { title, lines },
    href: "/dashboard/menu",
  });
}

/** La valeur actuelle d'un champ d'article, telle que la préparation l'a relue
 * (défauts compris) : la validation compare au clic avec la même lecture. */
export function menuFieldValue(it: MenuItem, key: string): unknown {
  switch (key) {
    case "sizes":
      return it.sizes ?? [];
    case "badges":
      return it.badges ?? [];
    case "view3d_enabled":
      return it.view3d_enabled ?? true;
    default:
      return (it as Record<string, unknown>)[key] ?? null;
  }
}

function articlePatch(it: MenuItem, ch: ArticleChange, cuisine?: string): { patch: Partial<MenuItemInput>; before: Record<string, unknown>; lines: CardLine[] } | { error: string } {
  const patch: Partial<MenuItemInput> = {};
  const before: Record<string, unknown> = {};
  const lines: CardLine[] = [];
  const hasSizes = !!it.sizes?.length;
  const isSupp = it.type === "supplement";
  const set = <K extends keyof MenuItemInput>(key: K, value: MenuItemInput[K], current: unknown, label: string, fmt: (v: unknown) => string) => {
    if (stableStringify(value) === stableStringify(current ?? null)) return;
    patch[key] = value;
    before[key] = current ?? null;
    lines.push({ label: `${it.name} — ${label}`, before: fmt(current), after: fmt(value) });
  };

  if (ch.nom !== undefined) set("name", ch.nom, menuFieldValue(it, "name"), "nom", (v) => String(v));
  if (ch.ingredients !== undefined) set("ingredients", ch.ingredients, menuFieldValue(it, "ingredients"), "ingrédients", (v) => short(String(v ?? ""), 70));

  const newSizes = ch.tailles;
  if (newSizes !== undefined) {
    if (isSupp && newSizes.length) return { error: `« ${it.name} » est un supplément : il a un prix unique, sans tailles.` };
    if (!newSizes.length && hasSizes && ch.prix === undefined) return { error: `Pour repasser « ${it.name} » en prix unique, donne aussi ce prix.` };
    set("sizes", newSizes, menuFieldValue(it, "sizes"), "tailles", (v) => sizesLabel(v as { label: string; price: number }[]));
  }
  const sizedAfter = newSizes !== undefined ? newSizes.length > 0 : hasSizes;
  if (ch.prix !== undefined && !(newSizes && newSizes.length)) {
    if (sizedAfter) return { error: `« ${it.name} » a des tailles (${sizesLabel(it.sizes)}) : donne la liste des tailles avec leurs nouveaux prix.` };
    set("price", ch.prix, menuFieldValue(it, "price"), "prix", (v) => fmtPrice(Number(v)));
  }
  if (ch.prix_barre !== undefined) {
    if (ch.prix_barre !== null && (sizedAfter || isSupp)) return { error: `Le prix barré ne s'applique qu'à un article à prix unique ; « ${it.name} » ${isSupp ? "est un supplément" : "a des tailles"}.` };
    const price = (patch.price as number | undefined) ?? it.price;
    if (ch.prix_barre !== null && ch.prix_barre <= price) return { error: `Le prix barré (${fmtPrice(ch.prix_barre)}) doit être plus haut que le prix de « ${it.name} » (${fmtPrice(price)}).` };
    set("was", ch.prix_barre, menuFieldValue(it, "was"), "prix barré", (v) => (v == null ? "aucun" : fmtPrice(Number(v))));
  }
  if (ch.disponible !== undefined) set("dispo", ch.disponible, menuFieldValue(it, "dispo"), "disponible", (v) => (v ? "en vente" : "en rupture"));
  if (ch.pizza_du_moment !== undefined) {
    if (isSupp) return { error: `« ${it.name} » est un supplément : il ne peut pas être mis en avant.` };
    const from = ch.pizza_du_moment?.du ?? null;
    const until = ch.pizza_du_moment?.au ?? null;
    if (stableStringify([from, until]) !== stableStringify([menuFieldValue(it, "special_from"), menuFieldValue(it, "special_until")])) {
      patch.special_from = from;
      patch.special_until = until;
      before.special_from = menuFieldValue(it, "special_from");
      before.special_until = menuFieldValue(it, "special_until");
      lines.push({ label: `${it.name} — mis en avant`, before: windowLabel(it.special_from, it.special_until), after: windowLabel(from, until) });
    }
  }
  if (ch.labels !== undefined) set("badges", ch.labels, menuFieldValue(it, "badges"), "labels", (v) => ((v as { label: string }[]).length ? (v as { label: string }[]).map((b) => b.label).join(", ") : "aucun"));
  if (ch.vue_3d !== undefined) {
    if (!view3dDish(it, cuisine)) return { error: `La vue 3D n'existe que pour les pizzas, les burgers et les salades ; « ${it.name} » n'en est pas un.` };
    set("view3d_enabled", ch.vue_3d, menuFieldValue(it, "view3d_enabled"), "vue 3D", (v) => yesNo(v as boolean));
  }
  return { patch, before, lines };
}

export function prepareAjouterArticles(args: ToolArgs["ajouter_articles"], state: { menu: MenuItem[]; cuisine: string }): PrepareResult<"ajouter_articles"> {
  const names = new Set<string>();
  const dupes: string[] = [];
  const items: MenuItemInput[] = [];
  const lines: CardLine[] = [];
  for (const a of args.articles) {
    const key = normalizeLabel(a.nom);
    if (names.has(key)) return fail(`« ${a.nom} » apparaît deux fois dans la liste.`);
    names.add(key);
    if (state.menu.some((m) => normalizeLabel(m.name) === key)) dupes.push(a.nom);
    const sizes = a.tailles ?? [];
    const price = sizes.length ? Math.min(...sizes.map((s) => s.price)) : (a.prix ?? 0);
    items.push({ name: a.nom, type: a.categorie, ingredients: a.ingredients, price, sizes, dispo: a.disponible, badges: [], vat_category: "immediat" });
    lines.push({
      label: `${a.nom} (${typeLabel(a.categorie, state.cuisine).toLowerCase()})`,
      after: `${sizes.length ? sizesLabel(sizes) : fmtPrice(price)}${a.disponible ? "" : " — en rupture"}`,
    });
  }
  const notes = ["Les allergènes seront détectés d'après les ingrédients : pense à les vérifier sur Ma carte. Tu pourras ajouter une photo ensuite."];
  if (dupes.length) notes.unshift(`Il existe déjà ${dupes.map((d) => `« ${d} »`).join(", ")} sur la carte : ce sera un deuxième article.`);
  return ok({
    kind: "ajouter_articles",
    targetKey: `menu:new:${[...names].sort().join(",")}`,
    need: "menu",
    payload: { items },
    before: null,
    preview: { title: items.length === 1 ? `Ajouter « ${items[0].name} »` : `Ajouter ${items.length} plats`, lines, note: notes.join(" ") },
    href: "/dashboard/menu",
  });
}

export function prepareRetirerArticle(args: ToolArgs["retirer_article"], state: { menu: MenuItem[] }): PrepareResult<"retirer_article"> {
  const found = matchMenuName(args.article, state.menu);
  if (!found.item) return notFound("sur la carte", args.article, found.suggestions);
  const it = found.item;
  return ok({
    kind: "retirer_article",
    targetKey: `menu:${it.id}`,
    need: "menu",
    payload: { id: it.id, name: it.name },
    before: { id: it.id, name: it.name },
    preview: {
      title: `Supprimer « ${it.name} »`,
      lines: [{ label: it.name, before: it.sizes?.length ? sizesLabel(it.sizes) : fmtPrice(it.price), after: "supprimé de la carte" }],
      note: "C'est définitif : l'article et sa photo disparaissent. Pour un arrêt temporaire, mieux vaut la rupture.",
      danger: true,
      confirmLabel: "Supprimer",
    },
    href: "/dashboard/menu",
  });
}

export function prepareOrdonnerCarte(args: ToolArgs["ordonner_carte"], state: { menu: MenuItem[]; cuisine: string }): PrepareResult<"ordonner_carte"> {
  const group = state.menu.filter((m) => m.type === args.categorie).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const label = typeLabel(args.categorie, state.cuisine);
  if (group.length < 2) return fail(`La catégorie « ${label} » n'a pas assez d'articles pour changer leur ordre.`);
  const chosen: MenuItem[] = [];
  for (const name of args.ordre) {
    const found = matchMenuName(name, group);
    if (!found.item) return notFound(`dans « ${label} »`, name, found.suggestions);
    if (!chosen.includes(found.item)) chosen.push(found.item);
  }
  const next = [...chosen, ...group.filter((g) => !chosen.includes(g))];
  if (next.every((n, i) => n.id === group[i].id)) return fail(`« ${label} » est déjà dans cet ordre.`);
  const names = (list: MenuItem[]) => list.slice(0, 12).map((m) => m.name).join(" · ") + (list.length > 12 ? " …" : "");
  return ok({
    kind: "ordonner_carte",
    targetKey: `menu:order:${args.categorie}`,
    need: "menu",
    payload: { type: args.categorie, orderedIds: next.map((n) => n.id) },
    before: { ids: group.map((g) => g.id) },
    preview: { title: `Nouvel ordre — ${label}`, lines: [{ label: "Ordre sur la carte", before: names(group), after: names(next) }] },
    href: "/dashboard/menu",
  });
}

/* ---------------------------------------------------------- horaires, fermeture */

export function prepareModifierHoraires(args: ToolArgs["modifier_horaires"], state: { config: PizzeriaConfig }): PrepareResult<"modifier_horaires"> {
  const current = getSchedule(state.config);
  const days: Record<string, DaySchedule> = {};
  const beforeDays: Record<string, DaySchedule | null> = {};
  const lines: CardLine[] = [];
  for (const [key, label] of DAYS) {
    const change = args.jours.find((j) => j.jour === key);
    if (!change) continue;
    const cur = current[key] ?? null;
    // Fermer un jour garde ses créneaux (les rouvrir les retrouve), et l'adresse
    // du jour (food trucks) suit dans tous les cas.
    const next: DaySchedule = {
      closed: change.ferme,
      slots: change.ferme ? (cur?.slots ?? []) : change.creneaux,
      ...(cur?.address ? { address: cur.address } : {}),
    };
    if (dayLabel(next) === dayLabel(cur)) continue;
    days[key] = next;
    beforeDays[key] = cur;
    lines.push({ label, before: dayLabel(cur), after: dayLabel(next) });
  }
  if (!lines.length) return fail("Ces horaires sont déjà en place.");
  return ok({
    kind: "modifier_horaires",
    targetKey: "config:schedule",
    need: "reglages",
    payload: { days },
    before: { days: beforeDays },
    preview: { title: "Changer tes horaires de la semaine", lines, note: "Ils valent pour toutes les semaines, et ta vitrine ouvre et ferme toute seule selon eux." },
    href: "/dashboard/reglages?tab=infos",
  });
}

/**
 * Fermetures : programmées (jours entiers, réouverture automatique) ou
 * immédiate (sans fin). Les commandes et réservations déjà prévues ces jours-là
 * ne sont pas annulées — la carte le dit, avec leur nombre.
 */
export function prepareGererFermetures(
  args: ToolArgs["gerer_fermetures"],
  state: { config: PizzeriaConfig; now: Date; timezone: string; orders: Pick<Order, "slot_date" | "status">[]; reservations: Pick<Reservation, "date" | "status">[] },
): PrepareResult<"gerer_fermetures"> {
  const c = state.config;
  const today = dateKeyInTz(state.now, state.timezone);
  const todayIso = toIso(today);
  const current = currentClosures(c.closures ?? [], today);
  const base = (patch: Payloads["gerer_fermetures"]["patch"], title: string, lines: CardLine[], note: string | null, before: Record<string, unknown>) =>
    ok({
      kind: "gerer_fermetures",
      targetKey: "config:closures",
      need: sectionsForConfigPatch(patch),
      payload: { patch },
      before,
      preview: { title, lines, note },
      href: "/dashboard/reglages?tab=infos",
    });

  if (args.operation === "programmer") {
    const from = args.du!;
    const until = args.au ?? from;
    if (dateKeyDiffDays(todayIso, from) < 0) return fail("Cette date est déjà passée : une fermeture commence aujourd'hui ou plus tard.");
    if (closureDays({ from, until }) > MAX_CLOSURE_DAYS) return fail(`Une fermeture dure ${MAX_CLOSURE_DAYS} jours au plus : au-delà, mieux vaut mettre la vitrine hors ligne.`);
    const overlap = current.find((x) => dateKeyDiffDays(x.from, until) >= 0 && dateKeyDiffDays(from, x.until) >= 0);
    if (overlap) return fail(`Il y a déjà une fermeture ${closureLabel(overlap)} : supprime-la d'abord, ou choisis d'autres dates.`);
    const closure: Closure = { id: `${from}_${until}`, from, until, note: args.message ?? "" };
    const inRange = (dateKey: string | null | undefined) => !!dateKey && dateKeyDiffDays(from, dateKey) >= 0 && dateKeyDiffDays(dateKey, until) >= 0;
    const orders = state.orders.filter((o) => inRange(o.slot_date) && o.status !== "annulee" && o.status !== "remise").length;
    const bookings = state.reservations.filter((r) => r.status === "confirmee" && inRange(r.date)).length;
    const already = [orders ? `${orders} commande${orders > 1 ? "s" : ""}` : null, bookings ? `${bookings} réservation${bookings > 1 ? "s" : ""}` : null].filter(Boolean).join(" et ");
    const notes = [
      from === todayIso ? "Plus aucune commande en ligne aujourd'hui dès que tu valides." : null,
      already ? `Déjà prévu ces jours-là : ${already}. Rien n'est annulé automatiquement : préviens ces clients.` : null,
    ].filter(Boolean);
    return base(
      { closures: parseClosures([...current, closure]) },
      from === until && from === todayIso ? "Fermer aujourd'hui" : "Programmer une fermeture",
      [
        { label: "Fermé", after: closureLabel(closure) },
        { label: "Réouverture automatique", after: dateKeyLabel(addDaysToDateKey(until, 1)) },
        ...(closure.note ? [{ label: "Message sur ta vitrine", after: closure.note }] : []),
      ],
      notes.join(" ") || null,
      { closures: c.closures ?? [] },
    );
  }

  if (args.operation === "supprimer") {
    const target = current.find((x) => dateKeyDiffDays(x.from, args.du!) >= 0 && dateKeyDiffDays(args.du!, x.until) >= 0);
    if (!target) return fail(current.length ? `Aucune fermeture ne couvre ce jour. Fermetures prévues : ${current.map(closureLabel).join(" ; ")}.` : "Aucune fermeture n'est programmée.");
    return base(
      { closures: current.filter((x) => x.id !== target.id) },
      "Enlever une fermeture",
      [{ label: "Fermeture", before: closureLabel(target), after: "enlevée : ouvert selon tes horaires" }],
      null,
      { closures: c.closures ?? [] },
    );
  }

  if (args.operation === "fermer_maintenant") {
    if (c.forceClosed) return fail("La prise de commande est déjà coupée (fermeture exceptionnelle active).");
    return base(
      { forceClosed: true },
      "Couper la prise de commande maintenant",
      [{ label: "Commandes en ligne", before: "ouvertes (selon tes horaires)", after: "coupées tout de suite" }],
      "Sans date de fin : elle reste coupée jusqu'à ce que tu rouvres. Pour ce soir seulement, mieux vaut une fermeture d'aujourd'hui, qui se lève toute seule.",
      { forceClosed: false },
    );
  }

  // rouvrir : la fermeture immédiate, et celle programmée qui couvre aujourd'hui.
  const patch: Payloads["gerer_fermetures"]["patch"] = {};
  const lines: CardLine[] = [];
  const before: Record<string, unknown> = {};
  if (c.forceClosed) {
    patch.forceClosed = false;
    before.forceClosed = true;
    lines.push({ label: "Fermeture exceptionnelle", before: "active", after: "levée" });
  }
  const todayClosure = current.find((x) => dateKeyDiffDays(x.from, todayIso) >= 0 && dateKeyDiffDays(todayIso, x.until) >= 0);
  if (todayClosure) {
    const yesterday = toIso(addDaysToDateKey(today, -1));
    const shortened = dateKeyDiffDays(todayClosure.from, yesterday) >= 0 ? { ...todayClosure, until: yesterday } : null;
    patch.closures = parseClosures([...current.filter((x) => x.id !== todayClosure.id), ...(shortened ? [shortened] : [])]);
    before.closures = c.closures ?? [];
    lines.push({ label: "Fermeture", before: closureLabel(todayClosure), after: shortened ? `arrêtée ce soir (${closureLabel(shortened)})` : "enlevée" });
  }
  if (!lines.length) return fail("Rien à rouvrir : si la vitrine est fermée, c'est à cause des horaires de la semaine.");
  return base(patch, "Rouvrir la prise de commande", lines, null, before);
}

/* ----------------------------------------------------------------- réglages */

type Leaf = { key: keyof ConfigPatch; label: string; before: unknown; after: unknown; fmt: (v: unknown) => string };

function configResult(kind: "modifier_reglages" | "modifier_apparence", leaves: Leaf[], nextValues: Partial<Record<keyof ConfigPatch, unknown>>, state: { config: PizzeriaConfig }, extra: { title: string; note?: string | null; href: string | null; targetKey: string }): PrepareResult<"modifier_reglages" | "modifier_apparence"> {
  const changed = leaves.filter((l) => stableStringify(l.before ?? null) !== stableStringify(l.after ?? null));
  if (!changed.length) return fail("Rien ne change : ces réglages ont déjà ces valeurs.");
  const keys = [...new Set(changed.map((l) => l.key))];
  const patch = Object.fromEntries(keys.map((k) => [k, nextValues[k]])) as ConfigPatch;
  const before = { values: Object.fromEntries(keys.map((k) => [k, (state.config as Record<string, unknown>)[k] ?? null])) };
  return ok({
    kind,
    targetKey: extra.targetKey,
    need: sectionsForConfigPatch(patch),
    payload: { patch },
    before,
    preview: { title: extra.title, lines: changed.map((l) => ({ label: l.label, before: l.fmt(l.before), after: l.fmt(l.after) })), note: extra.note ?? null },
    href: extra.href,
  });
}

const euros = (v: unknown) => fmtPrice(Number(v ?? 0));
const plain = (v: unknown) => short(v == null ? "" : String(v), 70);
const flagFmt = (v: unknown) => yesNo(v as boolean);
const horizonFmt = (v: unknown) => (Number(v) === 0 ? "aujourd'hui seulement" : `jusqu'à ${Number(v)} jour${Number(v) > 1 ? "s" : ""} à l'avance`);
const servicesFmt = (v: unknown) => ((v as { name: string; start: string; end: string }[]) ?? []).map((s) => `${s.name} ${fmtTime(s.start)}–${fmtTime(s.end)}`).join(" · ") || "aucun";

export function prepareModifierReglages(args: SettingsArgs, state: { config: PizzeriaConfig }): PrepareResult<"modifier_reglages"> {
  const c = state.config;
  const leaves: Leaf[] = [];
  const next: Partial<Record<keyof ConfigPatch, unknown>> = {};
  const hrefs: string[] = [];
  const notes: string[] = [];
  const leaf = (key: keyof ConfigPatch, label: string, before: unknown, after: unknown, fmt: (v: unknown) => string) => {
    if (after === undefined) return;
    leaves.push({ key, label, before, after, fmt });
  };

  const o = args.commande_en_ligne;
  if (o) {
    hrefs.push("/dashboard/reglages?tab=service");
    const modes = { ...c.modes, ...(o.a_emporter !== undefined ? { emporter: o.a_emporter } : {}), ...(o.livraison !== undefined ? { livraison: o.livraison } : {}) };
    next.modes = modes;
    leaf("modes", "À emporter", c.modes.emporter !== false, o.a_emporter, flagFmt);
    leaf("modes", "Livraison", c.modes.livraison !== false, o.livraison, flagFmt);
    if (modes.emporter === false && modes.livraison === false && !modes.place) notes.push("Sans à emporter ni livraison, plus personne ne pourra commander en ligne.");
    next.deliveryFee = o.frais_livraison;
    leaf("deliveryFee", "Frais de livraison", c.deliveryFee, o.frais_livraison, euros);
    next.minOrder = o.minimum_commande;
    leaf("minOrder", "Commande min. (livraison)", c.minOrder, o.minimum_commande, euros);
    next.deliveryRadius = o.rayon_km;
    leaf("deliveryRadius", "Rayon de livraison", c.deliveryRadius, o.rayon_km, (v) => `${Number(v ?? 0)} km`);
    next.deliveryZones = o.quartiers_livres;
    leaf("deliveryZones", "Quartiers livrés", c.deliveryZones, o.quartiers_livres, plain);
    const slots = { ...c.slots, ...(o.duree_creneau_min !== undefined ? { interval: o.duree_creneau_min } : {}), ...(o.capacite_par_creneau !== undefined ? { capacity: o.capacite_par_creneau } : {}), ...(o.delai_preparation_min !== undefined ? { lead: o.delai_preparation_min } : {}) };
    next.slots = slots;
    leaf("slots", "Durée d'un créneau", c.slots.interval, o.duree_creneau_min, (v) => minutes(Number(v ?? 0)));
    leaf("slots", "Capacité par créneau", c.slots.capacity, o.capacite_par_creneau, (v) => String(v ?? 0));
    leaf("slots", "Délai mini de préparation", c.slots.lead, o.delai_preparation_min, (v) => minutes(Number(v ?? 0)));
    next.orderHorizonDays = o.jours_a_l_avance;
    leaf("orderHorizonDays", "Commandes à l'avance", c.orderHorizonDays, o.jours_a_l_avance, horizonFmt);
  }

  const r = args.reservations;
  if (r) {
    hrefs.push("/dashboard/reglages?tab=reservation");
    const cur = c.reservation;
    next.reservation = {
      ...cur,
      ...(r.activee !== undefined ? { enabled: r.activee } : {}),
      ...(r.couverts_salle !== undefined ? { seats: r.couverts_salle } : {}),
      ...(r.couverts_max_par_reservation !== undefined ? { maxParty: r.couverts_max_par_reservation } : {}),
      ...(r.duree_table_min !== undefined ? { duration: r.duree_table_min } : {}),
      ...(r.delai_min !== undefined ? { lead: r.delai_min } : {}),
      ...(r.pas_creneaux_min !== undefined ? { interval: r.pas_creneaux_min } : {}),
      ...(r.services !== undefined ? { services: r.services } : {}),
    };
    leaf("reservation", "Réservation en ligne", cur.enabled, r.activee, (v) => (v ? "activée" : "désactivée"));
    leaf("reservation", "Couverts max (salle)", cur.seats, r.couverts_salle, (v) => String(v ?? 0));
    leaf("reservation", "Couverts max par réservation", cur.maxParty, r.couverts_max_par_reservation, (v) => String(v ?? 0));
    leaf("reservation", "Durée d'une table", cur.duration, r.duree_table_min, (v) => minutes(Number(v ?? 0)));
    leaf("reservation", "Délai mini avant une réservation", cur.lead, r.delai_min, (v) => minutes(Number(v ?? 0)));
    leaf("reservation", "Pas entre créneaux", cur.interval, r.pas_creneaux_min, (v) => minutes(Number(v ?? 0)));
    leaf("reservation", "Services", cur.services, r.services, servicesFmt);
  }

  const f = args.infos;
  if (f) {
    hrefs.push("/dashboard/reglages?tab=infos");
    const simple: [keyof ConfigPatch, keyof NonNullable<SettingsArgs["infos"]>, string][] = [
      ["name", "nom", "Nom"],
      ["address", "adresse", "Adresse"],
      ["phone", "telephone", "Téléphone"],
      ["email", "email", "Email"],
      ["legalName", "raison_sociale", "Raison sociale"],
      ["siret", "siret", "SIRET"],
      ["vatNumber", "tva_intracom", "TVA intracommunautaire"],
      ["allergenNotice", "mention_allergenes", "Mention « traces et allergies »"],
    ];
    for (const [key, arg, label] of simple) {
      const v = f[arg] as string | undefined;
      next[key] = v;
      leaf(key, label, (c as Record<string, unknown>)[key] ?? "", v, plain);
    }
    if (f.origines_viandes) {
      const merged: Record<string, string> = { ...(c.meatOrigins as Record<string, string>) };
      for (const [k, v] of Object.entries(f.origines_viandes)) {
        if (v) merged[k] = v;
        else delete merged[k];
      }
      next.meatOrigins = merged;
      for (const fam of MEAT_FAMILIES) {
        if (!(fam.key in f.origines_viandes)) continue;
        leaf("meatOrigins", `Origine — ${fam.label}`, (c.meatOrigins as Record<string, string>)[fam.key] ?? "", f.origines_viandes[fam.key] ?? "", (v) => (v ? String(v) : "non indiquée"));
      }
    }
    if (f.vitrine_en_ligne !== undefined) {
      next.published = f.vitrine_en_ligne;
      leaf("published", "Vitrine en ligne", c.published !== false, f.vitrine_en_ligne, flagFmt);
      if (f.vitrine_en_ligne === false && c.published !== false) notes.push("Ta vitrine ne sera plus visible sur internet tant que tu ne la remets pas en ligne.");
    }
  }

  const p = args.paiements_sur_place;
  if (p) {
    hrefs.push("/dashboard/reglages?tab=paiement");
    const cur = c.payments;
    next.payments = {
      ...cur,
      ...(p.carte_bancaire !== undefined ? { cb: p.carte_bancaire } : {}),
      ...(p.apple_google_pay !== undefined ? { applepay: p.apple_google_pay } : {}),
      ...(p.especes !== undefined ? { especes: p.especes } : {}),
      ...(p.titres_restaurant !== undefined ? { tickets: p.titres_restaurant } : {}),
    };
    leaf("payments", "Carte bancaire sur place", cur.cb, p.carte_bancaire, flagFmt);
    leaf("payments", "Apple Pay / Google Pay sur place", cur.applepay, p.apple_google_pay, flagFmt);
    leaf("payments", "Espèces", cur.especes, p.especes, flagFmt);
    leaf("payments", "Titres-restaurant", cur.tickets, p.titres_restaurant, flagFmt);
  }

  const s = args.standard;
  if (s) {
    hrefs.push("/dashboard/standard?setup=1");
    next.standardInstructions = s.consignes;
    leaf("standardInstructions", "Consignes du standard", c.standardInstructions, s.consignes, (v) => short(String(v ?? ""), 120));
    next.standardOrderValidation = s.je_confirme_moi_meme;
    leaf("standardOrderValidation", "Je confirme moi-même les commandes du standard", c.standardOrderValidation, s.je_confirme_moi_meme, flagFmt);
    next.standardSmsRecap = s.sms_recapitulatif;
    leaf("standardSmsRecap", "SMS de récapitulatif", c.standardSmsRecap, s.sms_recapitulatif, flagFmt);
    next.standardVoice = s.voix;
    leaf("standardVoice", "Voix du standard", c.standardVoice, s.voix, (v) => STANDARD_VOICES.find((x) => x.key === v)?.label ?? String(v ?? ""));
  }

  const keys = [...new Set(leaves.filter((l) => stableStringify(l.before ?? null) !== stableStringify(l.after ?? null)).map((l) => l.key))].sort();
  return configResult("modifier_reglages", leaves, next, state, {
    title: "Changer tes réglages",
    note: notes.join(" ") || null,
    href: hrefs[0] ?? null,
    targetKey: `config:${keys.join(",")}`,
  }) as PrepareResult<"modifier_reglages">;
}

const PALETTE = [...PRIMARY_COLORS, ...SECONDARY_COLORS, ...ACCENT_COLORS];
/** « Basilic (#2F5D3A) », ou le code seul, ou « par défaut ». */
export function colorName(hex: string | null | undefined): string {
  if (!hex) return "par défaut";
  const named = PALETTE.find((c) => c.hex.toUpperCase() === hex.toUpperCase());
  return named ? `${named.label} (${hex.toUpperCase()})` : hex.toUpperCase();
}

export function prepareModifierApparence(args: AppearanceArgs, state: { config: PizzeriaConfig }): PrepareResult<"modifier_apparence"> {
  const c = state.config;
  if (args.afficher_logo === true && !c.logo && !c.logoLight) return fail("Il n'y a pas encore de logo : envoie-le-moi en photo, ou ajoute-le dans Mes pages › Global.");
  const leaves: Leaf[] = [];
  const next: Partial<Record<keyof ConfigPatch, unknown>> = {};
  const color = (key: "brandColor" | "secondaryColor" | "accentColor", label: string, value: string | null | undefined) => {
    if (value === undefined) return;
    next[key] = value;
    leaves.push({ key, label, before: c[key] ?? null, after: value, fmt: (v) => colorName(v as string | null) });
  };
  color("brandColor", "Couleur principale", args.couleur_principale);
  color("secondaryColor", "Couleur secondaire", args.couleur_secondaire);
  color("accentColor", "Couleur d'appoint", args.couleur_appoint);
  if (args.degrade_banniere !== undefined) {
    const g = args.degrade_banniere;
    const parts: ["heroFrom" | "heroMid" | "heroTo", string, string | null][] = [
      ["heroFrom", "Dégradé de la bannière — haut", g?.haut ?? null],
      ["heroMid", "Dégradé de la bannière — milieu", g?.milieu ?? null],
      ["heroTo", "Dégradé de la bannière — bas", g?.bas ?? null],
    ];
    for (const [key, label, value] of parts) {
      next[key] = value;
      leaves.push({ key, label, before: c[key] ?? null, after: value, fmt: (v) => colorName(v as string | null) });
    }
  }
  if (args.typographie !== undefined) {
    next.font = args.typographie;
    leaves.push({ key: "font", label: "Typographie", before: c.font ?? null, after: args.typographie, fmt: (v) => (v ? (FONTS[String(v)]?.label ?? String(v)) : "par défaut") });
  }
  if (args.coins !== undefined) {
    next.roundness = args.coins;
    leaves.push({ key: "roundness", label: "Coins", before: c.roundness ?? null, after: args.coins, fmt: (v) => (v ? (ROUNDNESS[String(v)]?.label ?? String(v)) : "par défaut") });
  }
  if (args.afficher_logo !== undefined) {
    next.showLogo = args.afficher_logo;
    leaves.push({ key: "showLogo", label: "Logo à la place du nom", before: !!c.showLogo, after: args.afficher_logo, fmt: flagFmt });
  }
  const result = configResult("modifier_apparence", leaves, next, state, { title: "Changer l'apparence de ta vitrine", href: "/dashboard/pages", targetKey: "config:appearance" });
  if (result.ok) {
    // Pastilles de couleur sur les lignes de couleur.
    result.prepared.preview.lines = result.prepared.preview.lines.map((l) => {
      const hex = l.after.match(/#[0-9A-F]{6}/)?.[0] ?? null;
      return hex ? { ...l, swatch: hex } : l;
    });
  }
  return result as PrepareResult<"modifier_apparence">;
}

/* ------------------------------------------------------------ textes du site */

export function prepareModifierTextes(args: TextsArgs, state: { config: PizzeriaConfig }): PrepareResult<"modifier_textes_site"> {
  const payload: Payloads["modifier_textes_site"] = { root: {}, pages: {} };
  const before: { root: Record<string, unknown>; pages: Record<string, Record<string, unknown>> } = { root: {}, pages: {} };
  const lines: CardLine[] = [];
  const keys: string[] = [];
  const put = (page: string, field: string, value: unknown, previous: unknown) => {
    if (page === "root") {
      (payload.root as Record<string, unknown>)[field] = value;
      before.root[field] = previous;
    } else {
      (payload.pages[page] ??= {})[field] = value;
      (before.pages[page] ??= {})[field] = previous;
    }
  };

  for (const t of args.textes) {
    const spec = PAGE_FIELD_BY_KEY.get(t.champ);
    if (!spec || spec.kind !== "text") return fail(`Champ inconnu « ${t.champ} ».`);
    if (!t.valeur && !spec.allowEmpty) return fail(`« ${spec.label} » ne peut pas rester vide.`);
    if (t.valeur.length > spec.max) return fail(`« ${spec.label} » : ${spec.max} caractères au plus (${t.valeur.length} proposés). Raccourcis.`);
    const cur = currentFieldValue(state.config, spec);
    if (cur === t.valeur) continue;
    put(spec.page, spec.field, t.valeur, cur);
    keys.push(spec.key);
    lines.push({ label: spec.label, before: short(String(cur), 110), after: short(t.valeur, 160) });
  }
  for (const s of args.sections) {
    const spec = PAGE_FIELD_BY_KEY.get(s.section);
    if (!spec || spec.kind !== "toggle") return fail(`Section inconnue « ${s.section} ».`);
    const cur = currentFieldValue(state.config, spec);
    if (cur === s.afficher) continue;
    put(spec.page, spec.field, s.afficher, cur);
    keys.push(spec.key);
    lines.push({ label: spec.label, before: cur ? "affichée" : "masquée", after: s.afficher ? "affichée" : "masquée" });
  }
  if (args.etapes_concept) {
    const cur = currentConceptSteps(state.config);
    if (stableStringify(cur) !== stableStringify(args.etapes_concept)) {
      put("concept", "steps", args.etapes_concept, cur);
      keys.push("concept.etapes_liste");
      lines.push({ label: "Concept — étapes", before: cur.map((s) => s.title).join(" · ") || "(aucune)", after: args.etapes_concept.map((s) => s.title).join(" · ") });
    }
  }
  if (!lines.length) return fail("Rien ne change : ces textes sont déjà en place.");
  return ok({
    kind: "modifier_textes_site",
    targetKey: `pages:${keys.sort().join(",")}`,
    need: "pages",
    payload,
    before,
    preview: { title: "Changer les textes de ta vitrine", lines },
    href: "/dashboard/pages",
  });
}

/* ----------------------------------------------------------- équipe, actus */

export function prepareGererEquipe(args: ToolArgs["gerer_equipe"], state: { team: TeamMember[] }): PrepareResult<"gerer_equipe"> {
  if (args.operation === "ajouter") {
    const name = args.nom!;
    const exists = state.team.some((m) => normalizeLabel(m.name) === normalizeLabel(name));
    return ok({
      kind: "gerer_equipe",
      targetKey: `team:new:${normalizeLabel(name)}`,
      need: "pages",
      payload: { op: "add", member: { name, role: args.role ?? "", bio: args.presentation ?? "" } },
      before: null,
      preview: {
        title: `Ajouter ${name} à l'équipe`,
        lines: [
          { label: "Nom", after: name },
          { label: "Rôle", after: args.role || "(vide)" },
          ...(args.presentation ? [{ label: "Présentation", after: short(args.presentation, 160) }] : []),
        ],
        note: [exists ? `${name} figure déjà dans l'équipe : ce sera une deuxième fiche.` : null, "Tu pourras ajouter sa photo dans Mes pages › Équipe."].filter(Boolean).join(" "),
      },
      href: "/dashboard/pages",
    });
  }
  const found = matchMenuName(args.membre!, state.team);
  if (!found.item) return notFound("dans l'équipe", args.membre!, found.suggestions);
  const m = found.item;
  if (args.operation === "retirer") {
    return ok({
      kind: "gerer_equipe",
      targetKey: `team:${m.id}`,
      need: "pages",
      payload: { op: "remove", id: m.id, name: m.name },
      before: { id: m.id, name: m.name },
      preview: { title: `Retirer ${m.name} de l'équipe`, lines: [{ label: m.name, before: m.role || "(sans rôle)", after: "retiré de la page Équipe" }], danger: true, confirmLabel: "Retirer" },
      href: "/dashboard/pages",
    });
  }
  const patch: { name?: string; role?: string; bio?: string } = {};
  const lines: CardLine[] = [];
  const beforeValues: Record<string, string> = {};
  if (args.nom !== undefined && args.nom !== m.name) {
    patch.name = args.nom;
    beforeValues.name = m.name;
    lines.push({ label: "Nom", before: m.name, after: args.nom });
  }
  if (args.role !== undefined && args.role !== m.role) {
    patch.role = args.role;
    beforeValues.role = m.role;
    lines.push({ label: "Rôle", before: m.role || "(vide)", after: args.role || "(vide)" });
  }
  if (args.presentation !== undefined && args.presentation !== m.bio) {
    patch.bio = args.presentation;
    beforeValues.bio = m.bio;
    lines.push({ label: "Présentation", before: short(m.bio, 110), after: short(args.presentation, 160) });
  }
  if (!lines.length) return fail(`Rien ne change pour ${m.name}.`);
  return ok({
    kind: "gerer_equipe",
    targetKey: `team:${m.id}`,
    need: "pages",
    payload: { op: "update", id: m.id, patch },
    before: { id: m.id, values: beforeValues },
    preview: { title: `Modifier la fiche de ${m.name}`, lines },
    href: "/dashboard/pages",
  });
}

/** Le titre d'une actualité tel que le pizzaiolo la reconnaît (Instagram : le début du texte). */
export function newsTitle(n: Pick<NewsPost, "title" | "body" | "source">): string {
  return n.title?.trim() || short(n.body, 60);
}

export function prepareGererActualite(args: ToolArgs["gerer_actualite"], state: { news: NewsPost[] }): PrepareResult<"gerer_actualite"> {
  if (args.operation === "publier" || args.operation === "brouillon") {
    const published = args.operation === "publier";
    return ok({
      kind: "gerer_actualite",
      targetKey: `news:new:${normalizeLabel(args.titre!)}`,
      need: "actualites",
      payload: { op: "create", title: args.titre!, body: args.texte!, published },
      before: null,
      preview: {
        title: published ? "Publier une actualité" : "Préparer une actualité (brouillon)",
        lines: [
          { label: "Titre", after: args.titre! },
          { label: "Texte", after: short(args.texte!, 240) },
        ],
        note: published ? "Elle apparaît tout de suite sur ta vitrine." : "Elle reste en brouillon : tu la publieras depuis Actualités.",
      },
      href: "/dashboard/actualites",
    });
  }
  const found = matchMenuName(args.actualite!, state.news.map((n) => ({ ...n, name: newsTitle(n) })));
  if (!found.item) return notFound("dans tes actualités", args.actualite!, found.suggestions);
  const n = found.item;
  if (args.operation === "supprimer") {
    if (n.source !== "manual") return fail("Cette actualité vient d'Instagram : on peut la masquer, pas la supprimer.");
    return ok({
      kind: "gerer_actualite",
      targetKey: `news:${n.id}`,
      need: "actualites",
      payload: { op: "delete", id: n.id },
      before: { id: n.id },
      preview: { title: `Supprimer l'actualité « ${n.name} »`, lines: [{ label: n.name, before: n.published ? "publiée" : "brouillon", after: "supprimée" }], danger: true, confirmLabel: "Supprimer", note: "C'est définitif. Pour la retirer de la vitrine sans la perdre, mieux vaut la masquer." },
      href: "/dashboard/actualites",
    });
  }
  const published = args.operation === "republier";
  if (n.published === published) return fail(published ? `« ${n.name} » est déjà publiée.` : `« ${n.name} » est déjà masquée.`);
  return ok({
    kind: "gerer_actualite",
    targetKey: `news:${n.id}`,
    need: "actualites",
    payload: { op: "publish", id: n.id, published },
    before: { id: n.id, published: n.published },
    preview: { title: published ? `Republier « ${n.name} »` : `Masquer « ${n.name} »`, lines: [{ label: n.name, before: n.published ? "publiée" : "masquée", after: published ? "publiée" : "masquée" }] },
    href: "/dashboard/actualites",
  });
}

/* ------------------------------------------------------ réservations, avis */

export function prepareGererReservation(args: ToolArgs["gerer_reservation"], state: { reservations: Reservation[]; now: Date; timezone: string }): PrepareResult<"gerer_reservation"> {
  if (args.operation === "noter") {
    const date = resolveDayWord(args.jour, state.now, state.timezone);
    if (!date) return fail(`Je ne comprends pas le jour « ${args.jour} » : dis « demain », un jour de la semaine, ou une date AAAA-MM-JJ.`);
    const today = dateKeyInTz(state.now, state.timezone);
    if (dateKeyDiffDays(today, date) < 0) return fail(`Le ${dateKeyLabel(date)} est déjà passé.`);
    const mins = parseHourLabel(args.heure);
    if (mins == null) return fail(`Je ne comprends pas l'heure « ${args.heure} » : dis par exemple « 20h » ou « 20:30 ».`);
    if (date === today && mins < minutesInTz(state.now, state.timezone)) return fail(`${minToLabel(mins)}, c'est déjà passé aujourd'hui.`);
    const phone = args.telephone ?? "";
    return ok({
      kind: "gerer_reservation",
      targetKey: `reservation:new:${date}:${mins}:${normalizeLabel(args.nom!)}`,
      need: "reservations",
      payload: { op: "add", name: args.nom!, phone, party: args.personnes!, date, mins, notes: args.notes ?? "", force: args.forcer },
      before: null,
      preview: {
        title: "Noter une réservation",
        lines: [
          { label: "Client", after: phone ? `${args.nom} · ${phone}` : args.nom! },
          { label: "Quand", after: `${dateKeyLabel(date)} à ${minToLabel(mins)}` },
          { label: "Couverts", after: String(args.personnes) },
          ...(args.notes ? [{ label: "Remarque", after: short(args.notes, 120) }] : []),
        ],
        note: args.forcer ? "Pas de table attribuée : elle sera « à placer » dans ton carnet." : null,
      },
      href: "/dashboard/reservations",
    });
  }
  const r = state.reservations.find((x) => x.id === args.reservation || x.public_ref === args.reservation);
  if (!r) return fail(`Je ne trouve pas la réservation « ${args.reservation} » : relis la liste (lire_reservations).`);
  if (r.status === "annulee") return fail(`La réservation de ${r.name} est déjà annulée.`);
  return ok({
    kind: "gerer_reservation",
    targetKey: `reservation:${r.id}`,
    need: "reservations",
    payload: { op: "cancel", id: r.id },
    before: { id: r.id, status: r.status },
    preview: {
      title: `Annuler la réservation de ${r.name}`,
      lines: [{ label: `${r.name} — ${r.party} pers.`, before: `${dateKeyLabel(r.date)} à ${minToLabel(r.mins)}`, after: "annulée" }],
      note: "Le client n'est pas prévenu automatiquement : pense à l'appeler.",
      danger: true,
      confirmLabel: "Annuler la réservation",
    },
    href: "/dashboard/reservations",
  });
}

const REVIEW_STATUS: Record<"publier" | "masquer" | "en_attente", CommentStatus> = { publier: "approved", masquer: "hidden", en_attente: "pending" };
const REVIEW_LABEL: Record<CommentStatus, string> = { approved: "affiché", hidden: "masqué", pending: "en attente" };

export function prepareModererAvis(args: ToolArgs["moderer_avis"], state: { reviews: OwnerReview[] }): PrepareResult<"moderer_avis"> {
  const items: { id: string; status: CommentStatus }[] = [];
  const beforeItems: { id: string; status: CommentStatus }[] = [];
  const lines: CardLine[] = [];
  for (const a of args.avis) {
    const rv = state.reviews.find((x) => x.id === a.ref || x.ref === a.ref);
    if (!rv) return fail(`Je ne trouve pas l'avis « ${a.ref} » : relis la liste (lire_avis).`);
    const status = REVIEW_STATUS[a.statut];
    if (rv.commentStatus === status || items.some((i) => i.id === rv.id)) continue;
    items.push({ id: rv.id, status });
    beforeItems.push({ id: rv.id, status: rv.commentStatus });
    lines.push({ label: `Avis de ${rv.clientName}${rv.rating ? ` (${rv.rating}★)` : ""}`, before: REVIEW_LABEL[rv.commentStatus], after: REVIEW_LABEL[status] });
  }
  if (!items.length) return fail("Rien ne change : ces avis sont déjà dans cet état.");
  return ok({
    kind: "moderer_avis",
    targetKey: `reviews:${items.map((i) => i.id).sort().join(",")}`,
    need: "avis",
    payload: { items },
    before: { items: beforeItems },
    preview: { title: items.length === 1 ? "Changer l'affichage d'un avis" : `Changer l'affichage de ${items.length} avis`, lines },
    href: "/dashboard/avis",
  });
}

/* --------------------------------------------------------------------- Pierre */

export function preparePrevenirPierre(args: ToolArgs["prevenir_pierre"]): PrepareResult<"prevenir_pierre"> {
  return ok({
    kind: "prevenir_pierre",
    targetKey: "pierre",
    need: [],
    payload: { message: args.message },
    before: null,
    preview: {
      title: "Message pour Pierre",
      lines: [{ label: "Message", after: args.message }],
      note: "Pierre reçoit ton message avec le lien de cette conversation, et te rappelle.",
      confirmLabel: "Envoyer",
    },
    href: null,
  });
}

/* ------------------------------------------------------------------- photos */

/** Les emplacements photo de la vitrine, tels que Mes pages les nomme. */
export const PHOTO_SLOT_LABELS: Record<string, string> = {
  hero: "Accueil — grande photo",
  conceptHeader: "Concept — couverture",
  conceptPate: "Concept — la pâte, le four",
  conceptMarche: "Concept — le marché",
  equipeHeader: "Équipe — couverture",
  teamGroup: "Équipe — photo de groupe",
  actualitesHeader: "Actualités — couverture",
  infosHeader: "Nous trouver — couverture",
};

export function preparePoserPhoto(
  args: ToolArgs["poser_photo"],
  state: { photos: ReadonlyMap<number, string>; menu: MenuItem[]; team: TeamMember[]; config: PizzeriaConfig },
): PrepareResult<"poser_photo"> {
  const url = state.photos.get(args.photo);
  if (!url) return fail(`Je ne trouve pas la Photo ${args.photo} dans cette conversation : renvoie-la avec le bouton photo.`);
  const card = (targetKey: string, need: Need, payload: Payloads["poser_photo"], before: unknown, title: string, label: string, previous: string | null | undefined, href: string) =>
    ok({
      kind: "poser_photo",
      targetKey,
      need,
      payload,
      before,
      preview: { title, lines: [{ label, before: previous ? "photo actuelle" : "aucune photo", after: `Photo ${args.photo}` }], image: { before: previous ?? null, after: url } },
      href,
    });
  switch (args.cible) {
    case "article": {
      const found = matchMenuName(args.article!, state.menu);
      if (!found.item) return notFound("sur la carte", args.article!, found.suggestions);
      const it = found.item;
      const previous = it.uploaded_image_url || it.image_url || null;
      return card(`photo:menu:${it.id}`, "menu", { target: "menu", id: it.id, name: it.name, url }, { image_url: it.image_url ?? null }, `Photo de « ${it.name} »`, it.name, previous, "/dashboard/menu");
    }
    case "emplacement": {
      const slot = args.emplacement!;
      const previous = state.config.photos?.[slot] ?? null;
      return card(`photo:slot:${slot}`, "pages", { target: "slot", slot, url }, { url: previous }, "Photo de ta vitrine", PHOTO_SLOT_LABELS[slot] ?? slot, previous, "/dashboard/pages");
    }
    case "logo":
    case "logo_clair": {
      const light = args.cible === "logo_clair";
      const previous = (light ? state.config.logoLight : state.config.logo) ?? null;
      return card(`photo:logo:${light ? "light" : "dark"}`, "pages", { target: "logo", light, url }, { url: previous }, light ? "Logo pour fond sombre" : "Logo", light ? "Logo sur la bannière (fond sombre)" : "Logo dans la navigation (fond clair)", previous, "/dashboard/pages");
    }
    case "equipe": {
      const found = matchMenuName(args.membre!, state.team);
      if (!found.item) return notFound("dans l'équipe", args.membre!, found.suggestions);
      const m = found.item;
      return card(`photo:team:${m.id}`, "pages", { target: "team", id: m.id, name: m.name, url }, { url: m.photo_url ?? null }, `Photo de ${m.name}`, m.name, m.photo_url, "/dashboard/pages");
    }
  }
}
