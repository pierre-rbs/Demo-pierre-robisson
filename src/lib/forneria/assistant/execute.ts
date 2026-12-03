import "server-only";
/**
 * Forneria — ce qui se passe au clic sur « Valider » : la carte préparée est
 * appliquée par les server actions EXISTANTES (mêmes gardes getOwnerContext,
 * même RLS, mêmes revalidations que l'écran), jamais par un chemin à part.
 *
 * Avant d'écrire, on relit l'état : si ce que la carte comptait changer a bougé
 * depuis la proposition (l'écran, un collègue, une autre carte), on n'écrase
 * rien et on le dit.
 */
import { createMenuItem, deleteMenuItem, reorderMenuItems, toggleMenuItem, updateMenuItem } from "../actions/menu";
import { updatePizzeriaConfig } from "../actions/config";
import { createTeamMember, deleteTeamMember, updateTeamMember } from "../actions/team";
import { createNewsPost, deleteNewsPost, setNewsPublished } from "../actions/news";
import { addReservation, setReservationStatus } from "../actions/reservations";
import { setCommentStatus } from "../actions/reviews";
import { uploadMenuItemPhoto } from "../actions/ai-image";
import { getSchedule } from "../availability";
import { stableStringify } from "../config-patch";
import { parseClosures } from "../closures";
import { getPage } from "../format";
import { platformNoteEmail, sendEmail } from "../integrations/email";
import { platformInbox } from "../platform-admin";
import { platformBaseUrl } from "../public-url";
import { getAllNews, getMenu, getOwnerReviews, getReservations, getTeam } from "../queries";
import type { PizzeriaConfig } from "../types";
import { PAGE_FIELDS, currentConceptSteps, currentFieldValue } from "./page-fields";
import { menuFieldValue, type Payloads, type WriteKind } from "./prepare";
import type { ActionRow } from "./store";

export type ExecEnv = {
  pizzeriaId: string;
  pizzeriaName: string;
  /** La config relue au moment du clic. */
  config: PizzeriaConfig;
  userName: string;
  userEmail: string | null;
  conversationId: string;
};

export type ExecResult = { ok: boolean; message: string };

const same = (a: unknown, b: unknown) => stableStringify(a ?? null) === stableStringify(b ?? null);
const CHANGED = "a changé depuis ma proposition : je n'écrase rien. Redemande-moi, je repartirai de la version actuelle.";
const done = (message = "C'est fait.") => ({ ok: true, message });
const failed = (message: string) => ({ ok: false, message });

/** Plusieurs gestes d'un coup : compte-rendu honnête si l'un d'eux échoue. */
function summary(total: number, errors: string[], what: string): ExecResult {
  if (!errors.length) return done();
  const okCount = total - errors.length;
  if (!okCount) return failed(`Rien n'a pu être fait : ${errors.join(" ; ")}`);
  return { ok: true, message: `${okCount} ${what} sur ${total} : c'est fait. Pas pour ${errors.join(" ; ")}` };
}

export async function executeAction(row: ActionRow, env: ExecEnv): Promise<ExecResult> {
  const kind = row.kind as WriteKind;
  const payload = row.payload as unknown;
  const before = (row.before ?? null) as Record<string, unknown> | null;

  switch (kind) {
    case "modifier_articles": {
      const p = payload as Payloads["modifier_articles"];
      const menu = await getMenu(env.pizzeriaId);
      for (const b of (before?.items ?? []) as { id: string; values: Record<string, unknown> }[]) {
        const cur = menu.find((m) => m.id === b.id);
        const name = p.items.find((i) => i.id === b.id)?.name ?? "Cet article";
        if (!cur) return failed(`« ${name} » n'est plus sur la carte.`);
        if (Object.entries(b.values).some(([k, v]) => !same(menuFieldValue(cur, k), v))) return failed(`« ${cur.name} » ${CHANGED}`);
      }
      const errors: string[] = [];
      for (const it of p.items) {
        const res = it.dispoOnly ? await toggleMenuItem(it.id, it.patch.dispo === true) : await updateMenuItem(it.id, it.patch);
        if (!res.ok) errors.push(`${it.name} (${res.error})`);
      }
      return summary(p.items.length, errors, "articles");
    }

    case "ajouter_articles": {
      const p = payload as Payloads["ajouter_articles"];
      const errors: string[] = [];
      for (const input of p.items) {
        const res = await createMenuItem(input);
        if (!res.ok) errors.push(`${input.name} (${res.error})`);
      }
      return summary(p.items.length, errors, "plats ajoutés");
    }

    case "retirer_article": {
      const p = payload as Payloads["retirer_article"];
      const menu = await getMenu(env.pizzeriaId);
      if (!menu.some((m) => m.id === p.id)) return done(`« ${p.name} » n'était déjà plus sur la carte.`);
      const res = await deleteMenuItem(p.id);
      return res.ok ? done(`« ${p.name} » est retiré de la carte.`) : failed(res.error);
    }

    case "ordonner_carte": {
      const p = payload as Payloads["ordonner_carte"];
      const menu = await getMenu(env.pizzeriaId);
      const group = menu.filter((m) => m.type === p.type).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((m) => m.id);
      if (!same(group, (before as { ids: string[] } | null)?.ids)) return failed(`L'ordre de cette catégorie ${CHANGED}`);
      const res = await reorderMenuItems(p.orderedIds);
      return res.ok ? done() : failed(res.error);
    }

    case "modifier_horaires": {
      const p = payload as Payloads["modifier_horaires"];
      const schedule = getSchedule(env.config);
      const prev = (before as { days: Record<string, unknown> } | null)?.days ?? {};
      if (Object.entries(prev).some(([day, v]) => !same(schedule[day], v))) return failed(`Tes horaires ${CHANGED}`);
      const res = await updatePizzeriaConfig({ schedule: { ...schedule, ...p.days } });
      return res.ok ? done() : failed(res.error);
    }

    case "gerer_fermetures": {
      const p = payload as Payloads["gerer_fermetures"];
      const prev = (before ?? {}) as { forceClosed?: boolean; closures?: unknown };
      if ("forceClosed" in prev && !!env.config.forceClosed !== prev.forceClosed) return failed(`La fermeture ${CHANGED}`);
      if ("closures" in prev && !same(parseClosures(env.config.closures), parseClosures(prev.closures))) return failed(`Tes fermetures ${CHANGED}`);
      const res = await updatePizzeriaConfig(p.patch);
      if (!res.ok) return failed(res.error);
      if (p.patch.forceClosed === true) return done("La prise de commande est coupée. Pense à rouvrir.");
      return done();
    }

    case "modifier_reglages":
    case "modifier_apparence": {
      const p = payload as Payloads["modifier_reglages"];
      const values = (before as { values: Record<string, unknown> } | null)?.values ?? {};
      if (Object.entries(values).some(([k, v]) => !same((env.config as Record<string, unknown>)[k], v))) return failed(`Ce réglage ${CHANGED}`);
      const res = await updatePizzeriaConfig(p.patch);
      return res.ok ? done() : failed(res.error);
    }

    case "modifier_textes_site": {
      const p = payload as Payloads["modifier_textes_site"];
      const b = (before ?? { root: {}, pages: {} }) as { root: Record<string, unknown>; pages: Record<string, Record<string, unknown>> };
      const currentOf = (page: string, field: string): unknown => {
        if (page === "concept" && field === "steps") return currentConceptSteps(env.config);
        const spec = PAGE_FIELDS.find((f) => f.page === page && f.field === field);
        return spec ? currentFieldValue(env.config, spec) : undefined;
      };
      for (const [field, v] of Object.entries(b.root)) if (!same(currentOf("root", field), v)) return failed(`Ce texte ${CHANGED}`);
      for (const [page, fields] of Object.entries(b.pages)) {
        for (const [field, v] of Object.entries(fields)) if (!same(currentOf(page, field), v)) return failed(`Ce texte ${CHANGED}`);
      }
      const patch: Parameters<typeof updatePizzeriaConfig>[0] = { ...p.root };
      if (Object.keys(p.pages).length) {
        const pages = { ...(env.config.pages || {}) };
        for (const [page, fields] of Object.entries(p.pages)) pages[page] = { ...getPage(env.config, page), ...fields };
        patch.pages = pages;
      }
      const res = await updatePizzeriaConfig(patch);
      return res.ok ? done() : failed(res.error);
    }

    case "gerer_equipe": {
      const p = payload as Payloads["gerer_equipe"];
      if (p.op === "add") {
        const res = await createTeamMember({ name: p.member.name, role: p.member.role, bio: p.member.bio });
        return res.ok ? done(`${p.member.name} apparaît dans ton équipe.`) : failed(res.error ?? "Impossible d'ajouter ce membre.");
      }
      const team = await getTeam(env.pizzeriaId);
      const cur = team.find((m) => m.id === p.id);
      if (!cur) return failed("Ce membre n'est plus dans l'équipe.");
      if (p.op === "remove") {
        const res = await deleteTeamMember(p.id);
        return res.ok ? done(`${p.name} est retiré de la page Équipe.`) : failed(res.error ?? "Impossible de le retirer.");
      }
      const values = (before as { values: Record<string, unknown> } | null)?.values ?? {};
      if (Object.entries(values).some(([k, v]) => !same((cur as Record<string, unknown>)[k], v))) return failed(`La fiche de ${cur.name} ${CHANGED}`);
      const res = await updateTeamMember(p.id, p.patch);
      return res.ok ? done() : failed(res.error ?? "Impossible de modifier cette fiche.");
    }

    case "gerer_actualite": {
      const p = payload as Payloads["gerer_actualite"];
      if (p.op === "create") {
        const res = await createNewsPost({ title: p.title, body: p.body, published: p.published });
        return res.ok ? done(p.published ? "L'actualité est en ligne." : "L'actualité est enregistrée en brouillon.") : failed(res.error);
      }
      const news = await getAllNews(env.pizzeriaId);
      const cur = news.find((n) => n.id === p.id);
      if (!cur) return failed("Cette actualité n'existe plus.");
      if (p.op === "delete") {
        const res = await deleteNewsPost(p.id);
        return res.ok ? done("L'actualité est supprimée.") : failed(res.error);
      }
      if (cur.published === p.published) return done(p.published ? "Elle était déjà publiée." : "Elle était déjà masquée.");
      const res = await setNewsPublished(p.id, p.published);
      return res.ok ? done() : failed(res.error);
    }

    case "gerer_reservation": {
      const p = payload as Payloads["gerer_reservation"];
      if (p.op === "add") {
        const res = await addReservation({ name: p.name, phone: p.phone, party: p.party, date: p.date, mins: p.mins, notes: p.notes || undefined, force: p.force });
        if (!res.ok) {
          if ("reason" in res && res.reason === "no_table") return failed(`Aucune table libre à cette heure pour ${p.party}. Dis-moi « note-la quand même » et je l'enregistre « à placer ».`);
          return failed(res.error);
        }
        return done(res.placed ? "La réservation est notée, avec sa table." : "La réservation est notée ; elle est « à placer » dans ton carnet.");
      }
      const list = await getReservations(env.pizzeriaId);
      const cur = list.find((r) => r.id === p.id);
      if (!cur) return failed("Cette réservation n'existe plus.");
      if (cur.status === "annulee") return done("Elle était déjà annulée.");
      const res = await setReservationStatus(p.id, "annulee");
      return res.ok ? done("La réservation est annulée. Pense à prévenir le client.") : failed(res.error);
    }

    case "moderer_avis": {
      const p = payload as Payloads["moderer_avis"];
      const reviews = await getOwnerReviews(env.pizzeriaId);
      const prev = (before as { items: { id: string; status: string }[] } | null)?.items ?? [];
      for (const b of prev) {
        const cur = reviews.find((r) => r.id === b.id);
        if (!cur) return failed("Un de ces avis n'existe plus.");
        if (cur.commentStatus !== b.status) return failed(`L'avis de ${cur.clientName} ${CHANGED}`);
      }
      const errors: string[] = [];
      for (const it of p.items) {
        const res = await setCommentStatus(it.id, it.status);
        if (!res.ok) errors.push(res.error);
      }
      return summary(p.items.length, errors, "avis");
    }

    case "prevenir_pierre": {
      const p = payload as Payloads["prevenir_pierre"];
      const content = platformNoteEmail({
        subject: `Assistant — ${env.pizzeriaName} demande de l'aide`,
        lines: [
          `${env.userName || "Un compte"}${env.userEmail ? ` (${env.userEmail})` : ""} écrit depuis l'assistant du tableau de bord :`,
          p.message,
          `La conversation : ${platformBaseUrl()}/dashboard/assistant?c=${env.conversationId}`,
        ],
      });
      const res = await sendEmail({ to: platformInbox(), ...(env.userEmail ? { replyTo: env.userEmail } : {}), ...content });
      return res.ok ? done("Ton message est parti : Pierre te recontacte.") : failed("L'email n'a pas pu partir. Écris directement à pierre@forneria.fr.");
    }

    case "poser_photo": {
      const p = payload as Payloads["poser_photo"];
      const previous = (before as { url?: string | null; image_url?: string | null } | null) ?? {};
      if (p.target === "menu") {
        const menu = await getMenu(env.pizzeriaId);
        const cur = menu.find((m) => m.id === p.id);
        if (!cur) return failed(`« ${p.name} » n'est plus sur la carte.`);
        if (!same(cur.image_url, previous.image_url)) return failed(`La photo de « ${cur.name} » ${CHANGED}`);
        // Le chemin de l'écran : copie publique, originale privée (source des
        // versions IA), guide « Bien démarrer » coché.
        const dataUrl = await fetchAsDataUrl(p.url);
        if (!dataUrl) return failed("Je n'arrive plus à relire cette photo : renvoie-la.");
        const res = await uploadMenuItemPhoto(dataUrl, p.id);
        return res.ok ? done(`La photo de « ${p.name} » est en place.`) : failed(res.error);
      }
      if (p.target === "slot") {
        const photos = env.config.photos || {};
        if (!same(photos[p.slot], previous.url)) return failed(`Cette photo de ta vitrine ${CHANGED}`);
        const res = await updatePizzeriaConfig({ photos: { ...photos, [p.slot]: p.url } });
        return res.ok ? done("La photo est en place sur ta vitrine.") : failed(res.error);
      }
      if (p.target === "logo") {
        const current = p.light ? env.config.logoLight : env.config.logo;
        if (!same(current, previous.url)) return failed(`Ton logo ${CHANGED}`);
        const res = await updatePizzeriaConfig(p.light ? { logoLight: p.url } : { logo: p.url });
        return res.ok ? done("Ton logo est en place.") : failed(res.error);
      }
      const team = await getTeam(env.pizzeriaId);
      const member = team.find((m) => m.id === p.id);
      if (!member) return failed(`${p.name} n'est plus dans l'équipe.`);
      if (!same(member.photo_url, previous.url)) return failed(`La photo de ${member.name} ${CHANGED}`);
      const res = await updateTeamMember(p.id, { photo_url: p.url });
      return res.ok ? done(`La photo de ${p.name} est en place.`) : failed(res.error);
    }

    default:
      return failed("Je ne sais pas appliquer cette carte.");
  }
}

/** Une photo du bucket public, relue en data URL pour le chemin d'upload de la carte. */
async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
    if (!type.startsWith("image/")) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}
