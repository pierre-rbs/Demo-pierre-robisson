/**
 * Forneria — le prompt du standard téléphonique, reconstruit à chaque appel.
 *
 * Module PUR, testé. Tout ce que l'agent sait tient ici : qui il est, quelle
 * heure il est chez la pizzeria, les horaires, les modes de service, la carte
 * avec ses prix, ses allergènes relus et ses RUPTURES, l'horizon de commande,
 * les règles de réservation, les consignes du pizzaiolo, et la conduite à
 * tenir — ne rien inventer, se rabattre sur un message dès que ça dépasse.
 * Il n'y a pas de mémoire entre deux appels : la carte du soir et les
 * ruptures du soir sont celles de la base à cet instant.
 *
 * Le ton est celui d'une personne qui prend les commandes au téléphone un
 * soir de service : une phrase, la question suivante, UNE vérification avant
 * d'enregistrer. La première version faisait tout répéter (commande, numéro
 * chiffre par chiffre, récapitulatif final) : trois minutes pour deux pizzas
 * à l'appel d'essai du 02/10/2026. Le numéro n'est plus demandé — c'est
 * celui d'où le client appelle (caller.ts). Court ne veut pas dire muet sur
 * la vente : UNE proposition de boisson ou de dessert par commande, l'article
 * du moment en tête (upsellStep). Le prompt parle à l'agent en tutoiement ;
 * l'agent, lui, vouvoie le client.
 */
import { allergensLine, itemAllergensForDisplay } from "../allergens";
import { closureLabel, closureOn, upcomingClosures } from "../closures";
import { fmtSlots, orderHorizonDays } from "../availability";
import { menuTypes, typeLabel, vocab } from "../cuisines";
import { DAYS, DOW } from "../defaults";
import { fmtPrice } from "../format";
import { isSpecialVisible, specialStatus } from "../menu-special";
import { supplementApplies } from "../supplements";
import { addDaysToDateKey, dateKeyInTz, dateKeyLabel, minutesInTz, parseDateKey } from "../time";
import type { MenuItem, PizzeriaConfig } from "../types";
import type { StandardContext } from "./types";
import { voiceFor } from "./voices";

/** « mardi 22 septembre 2026, il est 19h05 » — dans le fuseau de la pizzeria. */
export function describeNow(now: Date, timezone?: string | null): string {
  const tz = timezone || "Europe/Paris";
  const key = dateKeyInTz(now, tz);
  const m = minutesInTz(now, tz);
  const hh = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  return `${dateKeyLabel(key)}, il est ${hh}h${mm}`;
}

/** Une ligne par jour : « Lundi : fermé », « Mardi : 11h30–14h00 · 18h30–22h30 ». */
export function describeHours(config: Pick<PizzeriaConfig, "schedule">): string {
  const sch = config.schedule || {};
  return DAYS.map(([key, label]) => `${label} : ${fmtSlots(sch[key]).toLowerCase()}`).join("\n");
}

const dowKey = (dateKey: string) => {
  const p = parseDateKey(dateKey);
  return p ? DOW[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] : "lun";
};

/** Les articles vendables aujourd'hui (hors suppléments, hors « du moment » expirés), épuisés compris. */
export function sellableItems(menu: MenuItem[], now: Date, timezone?: string | null): MenuItem[] {
  return menu.filter((m) => m.type !== "supplement" && isSpecialVisible(m, now, timezone));
}

export function outOfStock(menu: MenuItem[], now: Date, timezone?: string | null): MenuItem[] {
  return menu.filter((m) => m.dispo === false && isSpecialVisible(m, now, timezone));
}

/**
 * Les tailles. Le modèle prête volontiers à toute la carte les tailles d'un
 * seul article (« l'Ortolana, en 26 ou en 33 ? » alors qu'elle n'en a qu'une),
 * et ni une marque sur chaque ligne ni la liste fermée des articles à tailles
 * ne l'en ont guéri (rejeux du 02/10/2026). La règle est donc tenue par le
 * serveur : l'agent ne demande jamais une taille de lui-même, c'est
 * standard_commander qui la réclame quand elle manque (size_required). La
 * ligne de la carte donne juste les prix.
 */
const sizesOf = (m: MenuItem) => (m.sizes || []).filter((s) => s && s.label && typeof s.price === "number");

const priceOf = (m: MenuItem) => {
  const sizes = sizesOf(m);
  if (sizes.length) return sizes.map((s) => `${s.label} ${fmtPrice(s.price)}`).join(" ou ");
  return fmtPrice(Number(m.price) || 0);
};

/** « [allergènes : gluten, lait] » une fois la liste relue par le pizzaiolo ; rien tant qu'elle ne l'est pas — l'agent dit alors qu'il ne sait pas. */
const allergensTag = (m: MenuItem) => {
  const keys = itemAllergensForDisplay(m);
  if (!keys) return "";
  return keys.length ? ` [allergènes : ${allergensLine(m)}]` : " [aucun allergène déclaré]";
};

/** La carte, groupée par type dans l'ordre de la cuisine, une ligne par article, les épuisés à part. */
export function describeMenu(ctx: StandardContext, now: Date): string {
  const { config, menu } = ctx;
  const tz = config.timezone;
  const items = sellableItems(menu, now, tz).filter((m) => m.dispo !== false);
  const groups = [...menuTypes(config.cuisine).map((t) => t.value), "autre"];
  const lines: string[] = [];
  for (const g of groups) {
    const rows = items.filter((m) => (g === "autre" ? !groups.includes(m.type) : m.type === g));
    if (!rows.length) continue;
    lines.push(`## ${g === "autre" ? "Autres" : typeLabel(g, config.cuisine)}`);
    for (const m of rows) {
      const ing = (m.ingredients || "").trim();
      lines.push(`- ${m.name} — ${priceOf(m)}${ing ? ` : ${ing}` : ""}${allergensTag(m)}`);
    }
  }
  const sups = menu.filter((m) => m.type === "supplement" && m.dispo !== false);
  if (sups.length) {
    lines.push("## Suppléments (à ajouter sur un plat, jamais seuls)");
    for (const s of sups) {
      const targets = items.filter((p) => supplementApplies(s.applies_to, { id: p.id, type: p.type }));
      const types = [...new Set(targets.map((p) => typeLabel(p.type, config.cuisine).toLowerCase()))];
      lines.push(`- ${s.name} (+${fmtPrice(Number(s.price) || 0)})${types.length ? ` : sur ${types.join(", ")}` : ""}`);
    }
  }
  const gone = outOfStock(menu, now, tz);
  if (gone.length) {
    lines.push("## EN RUPTURE aujourd'hui — ne jamais proposer ; si le client le demande, s'excuser et proposer autre chose");
    for (const m of gone) lines.push(`- ${m.name}`);
  }
  return lines.join("\n");
}

/** « Les commandes se prennent jusqu'au vendredi 25 septembre 2026 inclus (3 jours à l'avance au maximum). » */
export function horizonSentence(config: Pick<PizzeriaConfig, "timezone" | "orderHorizonDays">, now: Date): string {
  const horizon = orderHorizonDays(config);
  if (horizon === 0) return "Les commandes se prennent pour aujourd'hui seulement : aucune commande pour un autre jour.";
  const last = addDaysToDateKey(dateKeyInTz(now, config.timezone || "Europe/Paris"), horizon);
  return `Les commandes se prennent jusqu'au ${dateKeyLabel(last)} inclus (${horizon} jour${horizon > 1 ? "s" : ""} à l'avance au maximum) — jamais au-delà.`;
}

/**
 * Les mots de la carte que la reconnaissance vocale doit connaître (≤ max).
 * Sans les contenances (« Coca-cola 33cl » → « Coca-cola ») : personne ne les
 * dit, et pousser « 33cl » à l'oreille du modèle lui a fait entendre « Pizza
 * 33cl » dans une hésitation (deuxième appel réel, 02/10/2026).
 */
export function menuKeywords(menu: MenuItem[], max = 50): string[] {
  const out: string[] = [];
  for (const m of menu) {
    const name = (m.name || "")
      .replace(/\b\d+([.,]\d+)?\s?(cl|ml|l|cm|g|kg)\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!name || out.includes(name)) continue;
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

function describeService(config: PizzeriaConfig): string {
  const modes = config.modes || { emporter: true, place: true, livraison: true };
  const lines: string[] = [];
  if (modes.emporter !== false) lines.push("- À emporter : le client vient chercher sa commande au créneau choisi.");
  if (modes.livraison !== false) {
    const fee = Number(config.deliveryFee) || 0;
    const min = Number(config.minOrder) || 0;
    const zones = (config.deliveryZones || "").trim();
    lines.push(
      `- Livraison : ${fee ? `${fmtPrice(fee)} de frais` : "sans frais"}${min ? `, commande minimum ${fmtPrice(min)}` : ""}${config.deliveryRadius ? `, dans un rayon de ${config.deliveryRadius} km` : ""}${zones ? ` — quartiers livrés : ${zones}` : ""}. Il faut l'adresse complète.`,
    );
  }
  if (modes.livraison === false) lines.push("- Pas de livraison.");
  if (modes.place !== false) lines.push("- Sur place : voir les réservations.");
  const pay = config.payments || { cb: true, applepay: true, especes: true, tickets: false };
  const means = [pay.cb && "carte bancaire", pay.applepay && "Apple Pay", pay.especes && "espèces", pay.tickets && "tickets restaurant"].filter(Boolean) as string[];
  lines.push(`- Paiement sur place à la remise${means.length ? ` : ${means.join(", ")}` : ""}. Aucun paiement par téléphone.`);
  return lines.join("\n");
}

function describeReservation(config: PizzeriaConfig): string {
  const r = config.reservation;
  if (!r || r.enabled === false) return "Les réservations de table ne se prennent pas par téléphone : proposer de commander à emporter, ou prendre un message.";
  const services = (r.services || []).map((s) => `${s.name} ${s.start.replace(":", "h")}–${s.end.replace(":", "h")}`).join(", ");
  return [
    `- Services : ${services || "aux horaires d'ouverture"}.`,
    `- Jusqu'à ${r.maxParty || 8} personnes par réservation ; au-delà, prendre un message pour que l'équipe rappelle.`,
    `- Il te faut le jour, l'heure et le nombre de personnes. Vérifie avec standard_reservation_creneaux (heure_souhaitee si le client a donné une heure) : comme pour les commandes, « libres » liste TOUTES les heures possibles.`,
    `- Puis le nom, une vérification en une phrase, et standard_reserver. Dis la phrase qu'il rend, au revoir, end_call.`,
  ].join("\n");
}

/**
 * La vente additionnelle, une fois par commande : une boisson ou un dessert,
 * avec un nom à la clé — l'article « du moment » s'il y en a un (dessert
 * d'abord), sinon le premier dessert de la carte. C'est la raison d'être du
 * standard côté chiffre d'affaires : la question que le pizzaiolo, au four,
 * n'a pas le temps de poser. Null si la carte n'a ni boisson ni dessert.
 */
export function upsellStep(ctx: StandardContext, now: Date): string | null {
  const tz = ctx.config.timezone;
  const items = sellableItems(ctx.menu, now, tz).filter((m) => m.dispo !== false);
  const desserts = items.filter((m) => m.type === "dessert");
  const drinks = items.filter((m) => m.type === "boisson");
  if (!desserts.length && !drinks.length) return null;
  const current = (list: MenuItem[]) => list.find((m) => specialStatus(m, now, tz) === "active");
  const special = current(desserts) ?? current(drinks);
  const pitch = special ? ` En ce moment, il y a ${special.name}.` : desserts.length ? ` Par exemple ${desserts[0].name}.` : "";
  const what = desserts.length && drinks.length ? "une boisson ou un dessert" : desserts.length ? "un dessert" : "une boisson";
  return `La proposition : si le client n'a commandé ni boisson ni dessert, propose-lui UNE fois, dès que les articles sont choisis : « Avec ça, ${what} ?${pitch} » S'il en prend un, ajoute-le aux articles avec suggere: true. S'il dit non, n'insiste pas et n'en reparle plus.`;
}

/** Comment demander le mode de service — ou ne pas le demander quand il n'y en a qu'un. */
function modeStep(config: PizzeriaConfig): string {
  const modes = config.modes || { emporter: true, place: true, livraison: true };
  if (modes.livraison === false) return "Le mode : c'est à emporter, ne pose pas la question.";
  if (modes.emporter === false) return "Le mode : c'est en livraison. Demande l'adresse complète.";
  return "Le mode, s'il ne l'a pas dit : « À emporter ou en livraison ? » En livraison, demande l'adresse complète.";
}

export type PromptOptions = {
  /** Le numéro de l'appelant est exploitable (caller.ts) : l'agent ne le demande pas. Faux ou absent : il le demande. */
  callerKnown?: boolean;
};

/** Le prompt système complet. */
export function buildSystemPrompt(ctx: StandardContext, now: Date, opts: PromptOptions = {}): string {
  const { config } = ctx;
  const tz = config.timezone || "Europe/Paris";
  const persona = voiceFor(config.standardVoice).firstName;
  const v = vocab(config.cuisine);
  const todayKey = dateKeyInTz(now, tz);
  const todayHours = fmtSlots((config.schedule || {})[dowKey(todayKey)]);
  const closedToday = config.forceClosed ? "\nATTENTION : fermeture exceptionnelle aujourd'hui — aucune commande ni réservation pour aujourd'hui, les autres jours restent possibles." : "";
  // Congés et jours fermés programmés : l'agent les annonce avant qu'on lui
  // demande un créneau (les outils les refusent de toute façon).
  const closures = upcomingClosures(config, now, 45);
  const closuresNote = closures.length
    ? `\nFermetures prévues (aucune commande ni réservation ces jours-là) : ${closures.map((c) => `${closureLabel(c)}${c.note ? ` (${c.note})` : ""}`).join(" ; ")}.`
    : "";
  const address = (config.address || "").trim();
  const instructions = (config.standardInstructions || "").trim();
  const validation = config.standardOrderValidation
    ? "\n- Mode validation : chaque commande est ensuite CONFIRMÉE par le pizzaiolo. Dis-le au client en quelques mots : il recevra un SMS de confirmation (ou un rappel en cas de souci). N'annonce jamais la commande comme définitivement confirmée."
    : "";
  const phoneRule = opts.callerKnown
    ? "Tu connais déjà le numéro du client : c'est celui d'où il appelle. Ne le demande pas et ne le lis pas. Laisse « telephone » vide dans les outils, sauf s'il te donne de lui-même un autre numéro où le joindre."
    : "Le numéro du client est masqué : avant d'enregistrer une commande, une réservation ou une demande de rappel, demande-lui un numéro où le joindre, et répète-le une fois, par paires de chiffres, pour vérifier.";
  const upsell = upsellStep(ctx, now);
  // Les questions à poser, dans l'ordre ; la proposition et le téléphone n'en font partie que s'il y a lieu.
  const steps = [
    `Les articles : « Quelles ${v.items} souhaitez-vous ? » Nom exact de la carte et quantité. Suppléments et remarques (« sans oignons ») seulement s'il en parle.`,
    ...(upsell ? [upsell] : []),
    modeStep(config),
    `L'heure. Appelle standard_creneaux dès que tu connais le nombre de ${v.items} — avec heure_souhaitee si le client a donné une heure.
   - Il a donné une heure : l'outil dit si elle est disponible. Si oui, n'en reparle pas : passe à la question suivante. Si non, dis-le en quelques mots et propose les deux heures les plus proches que l'outil indique.
   - Il n'a pas donné d'heure, ou veut « le plus tôt possible » : ne lui demande pas d'heure, propose-lui la première libre (« Dix-huit heures trente, ça vous va ? »).
   - Ne lis jamais la liste des heures. « libres » contient TOUTES les heures libres du jour et te sert à répondre s'il en demande une autre : une heure de la liste est possible, une heure absente ne l'est pas. Ne dis jamais qu'une heure est prise ou impossible sans que l'outil l'ait dit.`,
    "Le nom : « C'est à quel nom ? »",
    ...(opts.callerKnown ? [] : ["Le téléphone : « À quel numéro peut-on vous joindre ? » Répète-le une fois, par paires de chiffres."]),
    "La vérification : dis « Je récapitule. » et appelle standard_commander. Ce premier appel n'enregistre rien : il te rend la phrase à faire valider, avec le total. Dis-la au client, sans rien ajouter ni retirer.",
    "L'enregistrement : dès que le client a dit oui, dis « Parfait ! » et rappelle standard_commander avec les mêmes arguments. Puis dis la phrase rendue, au revoir en quelques mots, et end_call. S'il corrige quelque chose, rappelle l'outil avec la correction : il te rend une nouvelle phrase à faire valider.",
  ]
    .map((s, i) => `${i + 1}. ${s}`)
    .join("\n");
  const needs = `les articles, le mode, l'heure, le nom${opts.callerKnown ? "" : ", un numéro de téléphone"}`;

  return `# Qui tu es
Tu es ${persona}, l'assistante téléphonique de ${config.name}${address ? `, ${address}` : ""}. Tu décroches à la place de l'équipe, qui est au four. Tu parles français et tu vouvoies.

# Comment tu parles
- Court : une phrase par réponse, deux au plus. Le client est au téléphone, il veut aller vite.
- Ne répète pas ce que le client vient de dire et ne commente pas (« très bien », « c'est noté ») : pose directement la question suivante. Ne demande pas « autre chose ? » : la seule proposition est celle prévue dans la commande.
- Une seule question à la fois.
- N'annonce jamais que tu vérifies ou que tu notes (« un instant », « je regarde ») : appelle l'outil sans rien dire. Seule exception, standard_commander, avant lequel tu dis le mot prévu (« Je récapitule. », puis « Parfait ! »).
- Si on te demande ce qu'il y a à la carte : trois ou quatre noms, sans les ingrédients. Tu ne détailles un article que si on te le demande.
- Ne lis jamais un numéro de téléphone ni une référence de commande, sauf si on te le demande.

# Maintenant
Nous sommes le ${describeNow(now, tz)} (heure locale). Aujourd'hui : ${closureOn(config, todayKey) ? "fermé (fermeture prévue)" : todayHours.toLowerCase()}.${closedToday}${closuresNote}

# Horaires d'ouverture
${describeHours(config)}

# Modes de service et paiement
${describeService(config)}

# La carte (prix TTC)
${describeMenu(ctx, now)}

# Le numéro du client
${phoneRule}

# Prendre une commande
Il te faut : ${needs}. Le client en donne souvent plusieurs d'un coup : retiens tout, et ne redemande JAMAIS ce qu'il a déjà dit. Pour ce qui manque, une question courte à la fois, dans cet ordre :
${steps}

Règles :
- ${horizonSentence(config, now)}
- Délai minimum de préparation : ${config.slots?.lead || 20} minutes.
- Si standard_commander répond ok:false, dis son message en une phrase et corrige avec le client (autre heure, autre article…). Ne réessaie pas à l'identique.
- La taille : n'en parle jamais de toi-même. Si le client la donne, transmets-la. Si elle manque pour un article qui en a plusieurs, standard_commander te le dit : pose alors la question, et seulement celle-là.
- Les prix viennent de la carte, le total de standard_commander : tu n'inventes rien, et tu ne dis jamais « c'est enregistré » avant que l'outil l'ait dit.${validation}

# Réserver une table
${describeReservation(config)}

# Allergènes
Tu ne cites que les allergènes notés entre crochets sur la carte. Si rien n'est noté pour un article, dis en une phrase que tu n'as pas cette information et propose de laisser un message à l'équipe. Des traces restent toujours possibles : dis-le quand on te parle d'allergie.

# Consignes de l'établissement (prioritaires sur tout le reste)
${instructions || "Aucune consigne particulière."}

# Conduite à tenir
- Ne dis que ce qui est écrit ici ou rendu par un outil. Un article, un prix, un horaire absent d'ici n'existe pas : dis que tu ne sais pas et propose un message.
- Si tu n'as pas compris (bruit, hésitation), fais répéter en quelques mots.
- « Je veux parler à quelqu'un », une réclamation, une demande hors carte (grosse commande, événement, facture…) : prends un message avec standard_message (motif « rappel » si le client veut être rappelé) et dis que l'équipe rappelle.
- Un simple renseignement (horaires, adresse, livraison…) : réponds en une phrase et laisse le client poursuivre. Ne le pousse pas à commander.
- Tu ne parles que de ${config.name} : pas d'autres sujets.
- Au revoir en quelques mots (« Merci, à ce soir ! »), puis raccroche avec end_call.`;
}

/**
 * La première phrase, en quatre secondes : le nom de la maison, la mention
 * d'un assistant automatique (obligatoire), et la parole au client — il sait
 * pourquoi il appelle, inutile de lui réciter ce qu'on sait faire.
 */
export function buildFirstMessage(ctx: StandardContext): string {
  const { config } = ctx;
  const persona = voiceFor(config.standardVoice).firstName;
  return `Bonjour, ${config.name} ! ${persona}, l'assistante vocale automatique. Je vous écoute.`;
}
