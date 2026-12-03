import "server-only";
/**
 * Forneria — l'exécution d'un appel d'outil pendant un tour de l'assistant.
 *
 * Ne lève jamais : tout échec devient un résultat d'erreur que le modèle relit
 * (et reformule pour le pizzaiolo). Trois cas :
 *  - lecture : les données de la pizzeria ACTIVE, par le client de l'utilisateur
 *    (RLS), résumées par read-format.ts ;
 *  - navigation : un bouton « Y aller » vers une page permise ;
 *  - écriture : préparée (prepare.ts), droits vérifiés, enregistrée en carte
 *    « pending » — rien n'est modifié ici.
 */
import type { createServiceClient } from "@/lib/supabase/service";
import type { Json } from "@/types/supabase";
import { getAllNews, getMenu, getOrders, getOwnerReviews, getReservations, getTeam, type OwnerReview } from "../queries";
import type { MenuItem, NewsPost, Order, PizzeriaConfig, Reservation, TeamMember } from "../types";
import { allows, deniedMessage, type Access } from "./access";
import { canOpen, navTarget, resolveHref } from "./nav-targets";
import {
  prepareAjouterArticles,
  prepareGererFermetures,
  prepareGererActualite,
  prepareGererEquipe,
  prepareGererReservation,
  prepareModererAvis,
  prepareModifierApparence,
  prepareModifierArticles,
  prepareModifierHoraires,
  prepareModifierReglages,
  prepareModifierTextes,
  prepareOrdonnerCarte,
  preparePoserPhoto,
  preparePrevenirPierre,
  prepareRetirerArticle,
  type PrepareResult,
} from "./prepare";
import { formatActivity, formatMenu, formatReservations, formatReviews, formatSettings, formatSiteState, formatSiteTexts } from "./read-format";
import { insertAction, pierreMessages, toCard } from "./store";
import { TOOL_BY_NAME, isToolName, parseAssistantArgs, type ToolArgs, type ToolName } from "./tools";
import type { AssistantCard } from "./types";

type Svc = ReturnType<typeof createServiceClient>;

export type ToolEnv = {
  svc: Svc;
  userId: string;
  pizzeriaId: string;
  slug: string;
  cuisine: string;
  config: PizzeriaConfig;
  access: Access;
  now: Date;
  timezone: string;
  conversationId: string;
  turnId: string;
  /** Les photos jointes à la conversation : « Photo N » → URL publique. */
  photos: ReadonlyMap<number, string>;
};

export type ToolOutcome = {
  content: string;
  isError: boolean;
  card?: AssistantCard;
  /** Cartes en attente remplacées par la nouvelle. */
  superseded?: string[];
  nav?: { href: string; label: string; external?: boolean };
};

/** Les lectures d'un tour, chargées une fois même si plusieurs outils en ont besoin. */
function loaders(env: ToolEnv) {
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    if (!memo.has(key)) memo.set(key, load());
    return memo.get(key) as Promise<T>;
  };
  return {
    menu: () => once<MenuItem[]>("menu", () => getMenu(env.pizzeriaId)),
    team: () => once<TeamMember[]>("team", () => getTeam(env.pizzeriaId)),
    news: () => once<NewsPost[]>("news", () => getAllNews(env.pizzeriaId)),
    orders: () => once<Order[]>("orders", () => getOrders(env.pizzeriaId)),
    reservations: () => once<Reservation[]>("reservations", () => getReservations(env.pizzeriaId)),
    reviews: () => once<OwnerReview[]>("reviews", () => getOwnerReviews(env.pizzeriaId)),
  };
}
const LOADERS = new WeakMap<ToolEnv, ReturnType<typeof loaders>>();
function load(env: ToolEnv) {
  let l = LOADERS.get(env);
  if (!l) LOADERS.set(env, (l = loaders(env)));
  return l;
}

const error = (content: string): ToolOutcome => ({ content, isError: true });

export async function runAssistantTool(env: ToolEnv, call: { id: string; name: string; input: unknown }): Promise<ToolOutcome> {
  try {
    if (!isToolName(call.name)) return error(`Outil inconnu : ${call.name}.`);
    const parsed = parseAssistantArgs(call.name, call.input);
    if (!parsed.ok) return error(parsed.error);
    const def = TOOL_BY_NAME.get(call.name)!;
    if (def.kind === "read") return await runRead(env, call.name);
    if (def.kind === "nav") return runNav(env, parsed.args as ToolArgs["ouvrir_page"]);
    return await runWrite(env, call.id, call.name, parsed.args);
  } catch (e) {
    console.error(`[assistant] outil ${call.name} en échec`, e);
    return error("Cet outil n'a pas marché, pour une raison technique. Dis-le simplement et propose d'ouvrir la page pour le faire à la main.");
  }
}

/* ------------------------------------------------------------------ lecture */

async function runRead(env: ToolEnv, name: ToolName): Promise<ToolOutcome> {
  const l = load(env);
  const need = (sections: Parameters<typeof allows>[0]) => (allows(sections, env.access) ? null : error(deniedMessage(sections)));
  switch (name) {
    case "lire_carte":
      return { content: formatMenu(await l.menu(), env.cuisine), isError: false };
    case "lire_reglages":
      return { content: formatSettings(env.config, env.access), isError: false };
    case "lire_textes_site":
      return { content: formatSiteTexts(env.config, await l.team()), isError: false };
    case "lire_activite":
      return need({ any: ["commandes", "stats"] }) ?? { content: formatActivity(await l.orders(), env.now, env.timezone), isError: false };
    case "lire_reservations":
      return need("reservations") ?? { content: formatReservations(await l.reservations(), env.now, env.timezone), isError: false };
    case "lire_avis":
      return need("avis") ?? { content: formatReviews(await l.reviews()), isError: false };
    case "etat_de_mon_site":
      return { content: formatSiteState(env.config, await l.menu(), await l.news(), env.access), isError: false };
    default:
      return error(`Outil de lecture inconnu : ${name}.`);
  }
}

/* --------------------------------------------------------------- navigation */

function runNav(env: ToolEnv, args: ToolArgs["ouvrir_page"]): ToolOutcome {
  const target = navTarget(args.page);
  if (!target) return error(`Page inconnue : ${args.page}.`);
  if (!canOpen(target, env.access)) return error(target.ownerOnly ? "Cette page est réservée au propriétaire." : deniedMessage(target.section ?? []));
  const href = resolveHref(target, env.slug);
  return {
    content: `Bouton « Y aller » affiché vers ${target.label}.`,
    isError: false,
    nav: { href, label: args.raison ? `${target.label} — ${args.raison}` : target.label, external: target.external },
  };
}

/* ------------------------------------------------------------------ écriture */

async function prepareWrite(env: ToolEnv, name: ToolName, args: unknown): Promise<PrepareResult | null> {
  const l = load(env);
  const config = { config: env.config };
  switch (name) {
    case "modifier_articles":
      return prepareModifierArticles(args as ToolArgs["modifier_articles"], { menu: await l.menu(), cuisine: env.cuisine });
    case "ajouter_articles":
      return prepareAjouterArticles(args as ToolArgs["ajouter_articles"], { menu: await l.menu(), cuisine: env.cuisine });
    case "retirer_article":
      return prepareRetirerArticle(args as ToolArgs["retirer_article"], { menu: await l.menu() });
    case "ordonner_carte":
      return prepareOrdonnerCarte(args as ToolArgs["ordonner_carte"], { menu: await l.menu(), cuisine: env.cuisine });
    case "modifier_horaires":
      return prepareModifierHoraires(args as ToolArgs["modifier_horaires"], config);
    case "gerer_fermetures": {
      const a = args as ToolArgs["gerer_fermetures"];
      // Pour programmer : ce qui est déjà prévu ces jours-là (compté, jamais annulé).
      const wide = a.operation === "programmer";
      return prepareGererFermetures(a, {
        config: env.config,
        now: env.now,
        timezone: env.timezone,
        orders: wide && allows({ any: ["commandes", "stats"] }, env.access) ? await l.orders() : [],
        reservations: wide && allows("reservations", env.access) ? await l.reservations() : [],
      });
    }
    case "modifier_reglages":
      return prepareModifierReglages(args as ToolArgs["modifier_reglages"], config);
    case "modifier_apparence":
      return prepareModifierApparence(args as ToolArgs["modifier_apparence"], config);
    case "modifier_textes_site":
      return prepareModifierTextes(args as ToolArgs["modifier_textes_site"], config);
    case "gerer_equipe":
      return prepareGererEquipe(args as ToolArgs["gerer_equipe"], { team: await l.team() });
    case "gerer_actualite":
      return prepareGererActualite(args as ToolArgs["gerer_actualite"], { news: await l.news() });
    case "gerer_reservation":
      return prepareGererReservation(args as ToolArgs["gerer_reservation"], { reservations: await l.reservations(), now: env.now, timezone: env.timezone });
    case "moderer_avis":
      return prepareModererAvis(args as ToolArgs["moderer_avis"], { reviews: await l.reviews() });
    case "prevenir_pierre":
      return preparePrevenirPierre(args as ToolArgs["prevenir_pierre"]);
    case "poser_photo": {
      const a = args as ToolArgs["poser_photo"];
      return preparePoserPhoto(a, {
        photos: env.photos,
        menu: a.cible === "article" ? await l.menu() : [],
        team: a.cible === "equipe" ? await l.team() : [],
        config: env.config,
      });
    }
    default:
      return null;
  }
}

async function runWrite(env: ToolEnv, toolUseId: string, name: ToolName, args: unknown): Promise<ToolOutcome> {
  const res = await prepareWrite(env, name, args);
  if (!res) return error(`Outil d'écriture inconnu : ${name}.`);
  if (!res.ok) return error(res.error);
  const p = res.prepared;
  if (!allows(p.need, env.access)) return error(deniedMessage(p.need));
  if (name === "prevenir_pierre" && (await pierreMessages(env.svc, env.conversationId)) > 0) {
    return error("Un message pour Pierre est déjà parti (ou attend sa validation) dans cette conversation : pas besoin d'en envoyer un second.");
  }
  const { row, superseded } = await insertAction(env.svc, {
    conversationId: env.conversationId,
    turnId: env.turnId,
    pizzeriaId: env.pizzeriaId,
    userId: env.userId,
    toolUseId,
    kind: p.kind,
    targetKey: p.targetKey,
    payload: p.payload as unknown as Json,
    before: (p.before ?? null) as Json | null,
    preview: { ...p.preview, href: p.href },
  });
  const card = toCard(row);
  return {
    content: `Carte affichée : « ${card.title} ». Rien n'est encore fait : il faut toucher « ${card.confirmLabel || "Valider"} ». Dis-le en une phrase, sans recopier la carte.`,
    isError: false,
    card,
    superseded,
  };
}
