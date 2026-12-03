/**
 * Forneria — ce que les outils de lecture de l'assistant rendent au modèle :
 * des résumés texte, compacts, dans le vocabulaire de l'écran. Module pur.
 *
 * Tout texte écrit par un client (commentaire d'avis, note de réservation, nom)
 * passe par clientText() : entre balises <donnees_client>, chevrons neutralisés
 * — une consigne glissée dans un avis reste une donnée.
 */
import type { OwnerReview } from "../queries";
import { typeLabel } from "../cuisines";
import { MENU_TYPES } from "../defaults";
import { fmtPrice, fmtTime, minToLabel } from "../format";
import { describeHours } from "../standard/prompt";
import { STANDARD_VOICES } from "../standard/voices";
import { FONTS, ROUNDNESS } from "../theme";
import { MEAT_FAMILIES } from "../allergens";
import { GROWTH_STEPS } from "../growth";
import { closureLabel } from "../closures";
import { TOUR_STEPS, TOUR_STEP_DETAILS } from "../onboarding-tour";
import { addDaysToDateKey, dateKeyDiffDays, dateKeyInTz, dateKeyLabel } from "../time";
import type { CommentStatus, MenuItem, NewsPost, Order, PizzeriaConfig, Reservation, TeamMember } from "../types";
import type { Access } from "./access";
import { PAGE_FIELDS, currentConceptSteps, currentFieldValue } from "./page-fields";
import { colorName, short } from "./prepare";

/** Un texte venu d'un client, isolé comme donnée. */
export function clientText(s: string | null | undefined): string {
  const t = (s ?? "").replace(/[<>]/g, (c) => (c === "<" ? "‹" : "›")).replace(/\s+/g, " ").trim();
  return `<donnees_client>${t}</donnees_client>`;
}

const yes = (v: boolean | undefined | null) => (v ? "oui" : "non");

/* -------------------------------------------------------------------- carte */

export function formatMenu(menu: MenuItem[], cuisine: string): string {
  if (!menu.length) return "La carte est vide.";
  const lines: string[] = [`${menu.length} articles.`];
  for (const t of MENU_TYPES) {
    const group = menu.filter((m) => m.type === t.value).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    if (!group.length) continue;
    lines.push("", `## ${typeLabel(t.value, cuisine)} (catégorie « ${t.value} »)`);
    for (const m of group) {
      const price = m.sizes?.length ? m.sizes.map((s) => `${s.label} ${fmtPrice(s.price)}`).join(" · ") : fmtPrice(m.price);
      const flags = [
        m.dispo ? null : "EN RUPTURE",
        m.was ? `prix barré ${fmtPrice(m.was)}` : null,
        m.special_from && m.special_until ? `pizza du moment du ${dateKeyLabel(m.special_from)} au ${dateKeyLabel(m.special_until)}` : null,
        m.badges?.length ? `labels : ${m.badges.map((b) => b.label).join(", ")}` : null,
        m.image_url || m.uploaded_image_url ? null : "sans photo",
        m.type !== "supplement" && !m.allergens_confirmed_at ? "allergènes à vérifier" : null,
      ].filter(Boolean);
      lines.push(`- ${m.name} : ${price}${flags.length ? ` — ${flags.join(" ; ")}` : ""}${m.ingredients ? ` (ingrédients : ${short(m.ingredients, 140)})` : ""}`);
    }
  }
  return lines.join("\n");
}

/* ----------------------------------------------------------------- réglages */

/** Ce qu'un collaborateur ne voit pas à l'écran, l'assistant ne le lui lit pas :
 * paiement en ligne et domaine (onglets du propriétaire), réglages du standard
 * (section Standard). Sans `access`, tout est montré. */
const ownerView = (access?: Access) => !access || access.role === "owner";

export function formatSettings(c: PizzeriaConfig, access?: Access): string {
  const owner = ownerView(access);
  const r = c.reservation;
  const meat = MEAT_FAMILIES.filter((f) => (c.meatOrigins as Record<string, string>)?.[f.key]).map((f) => `${f.label} : ${(c.meatOrigins as Record<string, string>)[f.key]}`);
  const voice = STANDARD_VOICES.find((v) => v.key === c.standardVoice)?.label ?? c.standardVoice;
  const lines = [
    "# Coordonnées",
    `Nom : ${c.name} · Adresse : ${c.address || "—"} · Téléphone : ${c.phone || "—"} · Email : ${c.email || "—"}`,
    `Raison sociale : ${c.legalName || "—"} · SIRET : ${c.siret || "—"} · TVA : ${c.vatNumber || "—"}`,
    `Origine des viandes : ${meat.join(" ; ") || "non indiquée"} · Mention traces et allergies : ${c.allergenNotice ? short(c.allergenNotice, 160) : "celle proposée par défaut"}`,
    "# Horaires de la semaine",
    describeHours(c),
    `Fermeture exceptionnelle : ${c.forceClosed ? "ACTIVE (prise de commande coupée)" : "non"}`,
    `Fermetures programmées : ${(c.closures ?? []).length ? c.closures.map((x) => `${closureLabel(x)}${x.note ? ` (« ${x.note} »)` : ""}`).join(" ; ") : "aucune"}`,
    c.locationOverride?.date ? `Localisation ponctuelle : le ${dateKeyLabel(c.locationOverride.date)} à ${c.locationOverride.address || "?"}` : "Localisation ponctuelle : aucune",
    "# Commande en ligne",
    `À emporter : ${yes(c.modes.emporter !== false)} · Livraison : ${yes(c.modes.livraison !== false)}`,
    `Créneaux de retrait : ${c.slots.interval} min, ${c.slots.capacity} par créneau, délai mini ${c.slots.lead} min · Commandes à l'avance : ${c.orderHorizonDays === 0 ? "aujourd'hui seulement" : `jusqu'à ${c.orderHorizonDays} jours`}`,
    `Livraison : frais ${fmtPrice(c.deliveryFee || 0)}, minimum ${fmtPrice(c.minOrder || 0)}, rayon ${c.deliveryRadius || 0} km, quartiers : ${c.deliveryZones || "—"}`,
    "# Réservation",
    `En ligne : ${r.enabled ? "activée" : "désactivée"} · couverts max ${r.seats} · max ${r.maxParty} par réservation · table ${r.duration} min · délai ${r.lead} min · pas ${r.interval} min`,
    `Services : ${(r.services ?? []).map((s) => `${s.name} ${fmtTime(s.start)}–${fmtTime(s.end)}`).join(" · ") || "aucun"}`,
    "# Paiement",
    `Sur place : carte ${yes(c.payments.cb)}, Apple/Google Pay ${yes(c.payments.applepay)}, espèces ${yes(c.payments.especes)}, titres-restaurant ${yes(c.payments.tickets)}`,
    owner
      ? `En ligne (Stancer) : ${c.stancerConnected ? (c.onlinePayment ? `connecté et proposé (${c.stancerMode === "live" ? "production" : "test"})` : "connecté, pas proposé") : "pas connecté"}`
      : "En ligne : réservé au propriétaire.",
    "# Standard téléphonique",
    !owner && !access?.sections.includes("standard")
      ? "Réservé aux comptes qui ont accès au Standard."
      : c.standardEnabled
      ? `Activé · voix ${voice} · je confirme moi-même : ${yes(c.standardOrderValidation)} · SMS récap : ${yes(c.standardSmsRecap)} · consignes : ${c.standardInstructions ? `« ${short(c.standardInstructions, 400)} »` : "aucune"}`
      : "Pas activé (s'active sur demande depuis la page Standard).",
    "# Apparence de la vitrine",
    `Couleur principale ${colorName(c.brandColor)} · secondaire ${colorName(c.secondaryColor)} · appoint ${colorName(c.accentColor)}`,
    `Dégradé de la bannière : ${c.heroFrom ? `${colorName(c.heroFrom)} → ${colorName(c.heroMid)} → ${colorName(c.heroTo)}` : "par défaut"} · Typographie : ${c.font ? (FONTS[c.font]?.label ?? c.font) : "par défaut"} · Coins : ${c.roundness ? (ROUNDNESS[c.roundness]?.label ?? c.roundness) : "par défaut"}`,
    `Logo : ${c.logo || c.logoLight ? `oui${c.showLogo ? ", affiché à la place du nom" : ", pas affiché (le nom est écrit)"}` : "aucun"}`,
    `Vitrine en ligne : ${yes(c.published !== false)}${owner ? ` · Domaine perso : ${c.customDomain ? `${c.customDomain} (${c.domainStatus ?? "?"})` : "aucun"}` : ""}`,
  ];
  return lines.join("\n");
}

/* ------------------------------------------------------------ textes du site */

export function formatSiteTexts(c: PizzeriaConfig, team: TeamMember[]): string {
  const lines = ["# Textes (clé du champ : valeur actuelle)"];
  for (const spec of PAGE_FIELDS) {
    const v = currentFieldValue(c, spec);
    lines.push(spec.kind === "toggle" ? `[${spec.key}] ${spec.label} : ${v ? "affichée" : "masquée"}` : `[${spec.key}] ${spec.label} : « ${String(v)} »`);
  }
  const steps = currentConceptSteps(c);
  lines.push("# Étapes du concept", ...(steps.length ? steps.map((s, i) => `${i + 1}. ${s.title} — ${s.body}`) : ["(aucune)"]));
  lines.push("# Équipe", ...(team.length ? team.map((m) => `- ${m.name}${m.role ? ` — ${m.role}` : ""}${m.bio ? ` : ${short(m.bio, 160)}` : ""}${m.photo_url ? "" : " (sans photo)"}`) : ["(personne)"]));
  const photos = c.photos || {};
  const slots = ["hero", "conceptHeader", "conceptPate", "conceptMarche", "equipeHeader", "teamGroup", "actualitesHeader", "infosHeader"];
  lines.push(`# Photos de la vitrine : ${slots.filter((s) => photos[s]).length}/${slots.length} emplacements remplis (${slots.filter((s) => !photos[s]).join(", ") || "tous remplis"} sans photo personnalisée)`);
  return lines.join("\n");
}

/* ----------------------------------------------------------------- activité */

const counted = (o: Order) => o.status !== "annulee";

export function formatActivity(orders: Order[], now: Date, timezone: string): string {
  const today = dateKeyInTz(now, timezone);
  const yesterday = addDaysToDateKey(today, -1);
  const dayOf = (o: Order) => dateKeyInTz(new Date(o.created_at), timezone);
  const sum = (list: Order[]) => `${list.length} commande${list.length > 1 ? "s" : ""}, ${fmtPrice(list.reduce((t, o) => t + (o.total || 0), 0))}`;
  const valid = orders.filter(counted);
  const inDays = (n: number) => valid.filter((o) => {
    const d = dateKeyDiffDays(dayOf(o), today);
    return d >= 0 && d < n;
  });
  const pending = orders.filter((o) => o.status === "nouvelle" || o.status === "en-cours" || o.to_confirm);
  const counts = new Map<string, number>();
  for (const o of inDays(30)) for (const it of o.items ?? []) counts.set(it.name, (counts.get(it.name) ?? 0) + (it.qty || 1));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  return [
    `Aujourd'hui : ${sum(valid.filter((o) => dayOf(o) === today))}`,
    `Hier : ${sum(valid.filter((o) => dayOf(o) === yesterday))}`,
    `7 derniers jours : ${sum(inDays(7))}`,
    `En attente maintenant : ${pending.length ? pending.map((o) => `${o.public_ref} (${o.status}${o.to_confirm ? ", à confirmer" : ""})`).join(", ") : "aucune"}`,
    `Les plus vendus sur 30 jours : ${top.map(([n, q]) => `${n} ×${q}`).join(", ") || "rien encore"}`,
    `(Sur les ${orders.length} dernières commandes, annulées exclues du chiffre.)`,
  ].join("\n");
}

/* ------------------------------------------------------ réservations, avis */

export function formatReservations(list: Reservation[], now: Date, timezone: string): string {
  const today = dateKeyInTz(now, timezone);
  const upcoming = list
    .filter((r) => r.status === "confirmee")
    .filter((r) => {
      const d = dateKeyDiffDays(today, r.date);
      return d >= 0 && d <= 7;
    })
    .sort((a, b) => dateKeyDiffDays(b.date, a.date) || a.mins - b.mins);
  if (!upcoming.length) return "Aucune réservation d'ici 7 jours.";
  return upcoming
    .map((r) => `- ref ${r.public_ref} · ${dateKeyLabel(r.date)} ${minToLabel(r.mins)} · ${clientText(r.name)} · ${r.party} pers. · ${r.table_ids?.length ? "placée" : "à placer"}${r.notes ? ` · remarque : ${clientText(r.notes)}` : ""}`)
    .join("\n");
}

const REVIEW_STATE: Record<CommentStatus, string> = { approved: "affiché sur la vitrine", hidden: "masqué", pending: "en attente" };

export function formatReviews(list: OwnerReview[]): string {
  if (!list.length) return "Aucun avis pour l'instant.";
  return list
    .slice(0, 20)
    .map((r) => `- ref ${r.ref || r.id} · ${r.rating ? `${r.rating}★` : "sans note"} · ${clientText(r.clientName)} · ${REVIEW_STATE[r.commentStatus]}${r.comment ? ` · ${clientText(short(r.comment, 300))}` : ""}`)
    .join("\n");
}

/* ------------------------------------------------------------ point d'étape */

export function formatSiteState(c: PizzeriaConfig, menu: MenuItem[], news: NewsPost[], access?: Access): string {
  const tour = c.onboardingTour;
  const lines = ["# Guide « Bien démarrer »"];
  if (!tour) lines.push("Pas encore lancé.");
  for (const s of TOUR_STEPS) {
    const done = !!tour?.steps?.[s.id];
    lines.push(`- ${done ? "fait" : "à faire"} : ${s.label}${done ? "" : ` — ${TOUR_STEP_DETAILS[s.id].sub}`}`);
  }
  const noPhoto = menu.filter((m) => m.type !== "supplement" && m.type !== "boisson" && !m.image_url && !m.uploaded_image_url);
  const allergens = menu.filter((m) => m.type !== "supplement" && !m.allergens_confirmed_at);
  lines.push(
    "# Ce qui manque encore",
    `- Plats sans photo : ${noPhoto.length ? `${noPhoto.length} (${noPhoto.slice(0, 8).map((m) => m.name).join(", ")}${noPhoto.length > 8 ? "…" : ""})` : "aucun"}`,
    `- Allergènes à vérifier : ${allergens.length ? `${allergens.length} articles` : "tout est vérifié"}`,
    `- Horaires : ${c.schedule ? "renseignés" : "ceux par défaut, à vérifier"}`,
    `- Coordonnées : ${[c.address ? null : "adresse", c.phone ? null : "téléphone"].filter(Boolean).join(", ") || "complètes"}`,
    ...(ownerView(access) ? [`- Paiement en ligne : ${c.stancerConnected ? (c.onlinePayment ? "actif" : "connecté mais pas proposé") : "pas connecté (facultatif : le paiement sur place marche sans)"}`] : []),
    `- Logo : ${c.logo || c.logoLight ? "oui" : "aucun"}`,
    `- Actualités publiées : ${news.filter((n) => n.published).length}`,
    `- Vitrine en ligne : ${yes(c.published !== false)}`,
    "# Pour vendre plus en ligne",
    ...GROWTH_STEPS.map((g) => `- ${c.growthChecklist?.[g.id] ? "fait" : "à faire"} : ${g.title}`),
  );
  return lines.join("\n");
}

