import "server-only";
/**
 * Forneria — la SYNCHRO des DM Instagram : lire ce que les pizzerias répondent.
 *
 * L'API Meta ne permet pas d'écrire en premier à quelqu'un (« only after an
 * Instagram user has sent your Instagram professional account a message can
 * your app send a message ») — c'est pourquoi les messages de la séquence
 * partent du navigateur, par la routine. Mais elle permet de LIRE les
 * conversations du compte professionnel, et c'est tout ce qu'on lui demande :
 * savoir qu'une pizzeria a répondu, dans les cinq minutes, sans que personne
 * n'ait à surveiller la boîte de réception.
 *
 * Toutes les cinq minutes, une seule requête : les conversations Instagram de
 * la Page, avec leurs derniers messages. Pour chaque conversation qui a bougé
 * depuis le passage précédent, on retrouve la fiche du vivier (par l'IGSID
 * appris, sinon par le handle), puis message par message :
 *   - un message DE la pizzeria → recordDmInbound (idempotent sur l'id Meta),
 *     et un email à Pierre sur ses deux adresses ;
 *   - un message DU compte Forneria qui correspond mot pour mot à un brouillon
 *     en attente → c'est l'écho du message que la routine vient de coller : on
 *     le marque envoyé, sans rien demander à personne ;
 *   - un autre message du compte Forneria dans une conversation ouverte → la
 *     réponse de Pierre, consignée.
 *
 * Il faut, côté Meta, la permission `instagram_manage_messages` (et
 * `pages_manage_metadata`) sur le jeton de Page — voir meta-login.ts — et,
 * dans les réglages du compte Instagram, « Outils connectés → Autoriser
 * l'accès aux messages ». Sans ça, Meta répond (#10) et la synchro le dit,
 * sans échouer bruyamment à chaque passage.
 *
 * Et il faut l'ACCÈS AVANCÉ sur cette permission (App Review) : en accès
 * standard, Meta ne rend que les conversations des personnes ayant un rôle sur
 * l'app — jamais celles des pizzerias. Tant que la revue n'est pas passée, la
 * liste revient vide et le rapport le dit ; la skill lit alors la boîte de
 * réception à chaque passage de la routine, et consigne par
 * prospection_dm_reponse (même email, une fois par jour au lieu de cinq
 * minutes).
 *
 * Le repli temps réel (webhooks `messages` / `messaging_seen`) n'est pas
 * branché : cinq minutes suffisent pour « répondre dans l'heure ».
 */
import { createServiceClient } from "@/lib/supabase/service";
import { findLeadForConversation } from "./crm";
import { dayLabel, instagramHandle, normalizeDmBody } from "./crm-dm";
import type { ProspectLeadRow } from "./crm-leads";
import { platformNoteEmail, sendEmail } from "./integrations/email";
import { getPlatformMetaTokens } from "./platform-meta";
import { markDmSent, pendingDmDrafts, recordDmInbound, recordDmOutbound } from "./prospection-store";

const GRAPH = "https://graph.facebook.com/v23.0";
/** On relit un quart d'heure en arrière : l'idempotence sur l'id Meta absorbe le recouvrement. */
const OVERLAP_MS = 15 * 60_000;

/**
 * Qui prévenir d'une réponse. Une seule adresse : Pierre avait demandé ses
 * deux (22/09), mais pierre@forneria.fr est redirigée vers son Gmail, et
 * chaque email y arrivait en double (08/10). L'env var permet d'en changer
 * sans toucher au code.
 */
export function dmNotifyRecipients(): string[] {
  const raw = process.env.PROSPECTION_DM_NOTIFY_EMAILS || "";
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : ["pierre@forneria.fr"];
}

/**
 * L'email « réponse reçue » attend une heure : la tâche des réponses passe
 * toutes les heures, et quand elle répond (« Réponse envoyée ») ou passe la
 * main (« À toi »), son email dit déjà tout — celui-ci est alors retiré de la
 * file (cancelDmReplyNotice). Il ne part que si personne ne s'en est occupé :
 * c'est le filet, plus le doublon. Le cron emails tourne tous les quarts
 * d'heure : il part entre 65 et 80 minutes après la réponse.
 */
export const DM_REPLY_NOTICE_DELAY_MS = 65 * 60_000;

const replyNoticeSubject = (lead: ProspectLeadRow, first: boolean) => {
  const handle = instagramHandle(lead.instagramUrl);
  return `${first ? "Réponse" : "Nouveau message"} Instagram : ${lead.name}${handle ? ` (@${handle})` : ""}`;
};

/** Retire de la file l'email « réponse reçue » d'une maison, s'il n'est pas encore parti. */
export async function cancelDmReplyNotice(lead: ProspectLeadRow): Promise<number> {
  const svc = createServiceClient();
  const subjects = [true, false].map((first) => platformNoteEmail({ subject: replyNoticeSubject(lead, first), lines: [] }).subject);
  const { data } = await svc.from("email_outbox").delete().eq("status", "pending").in("subject", subjects).select("id");
  return data?.length ?? 0;
}

const parisTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long", timeStyle: "short" });

/** L'email « il y a une réponse », sur chaque adresse, par la file email_outbox. */
export async function notifyDmReply(input: {
  lead: ProspectLeadRow;
  body: string;
  at: string;
  first: boolean;
  /** La tâche des réponses ne répond pas, et dit pourquoi : c'est à Pierre. */
  toPierre?: string;
}): Promise<number> {
  const { lead } = input;
  const handle = instagramHandle(lead.instagramUrl);
  const where = lead.city ? `, ${lead.city}` : "";
  const name = `${lead.name}${handle ? ` (@${handle})` : ""}`;
  const subject = input.toPierre ? `À toi de répondre sur Instagram : ${name}` : replyNoticeSubject(lead, input.first);
  const lines = [
    `${lead.name}${where} a écrit par DM Instagram${input.first ? ", première réponse de la séquence" : ""}.`,
    `« ${input.body} »`,
    input.toPierre
      ? `Reçu le ${parisTime(input.at)}. La tâche des réponses ne répond pas : ${input.toPierre}. À toi, dans l'heure — un pizzaiolo qui répond à 15 h est disponible à 15 h, plus à 18 h 30.`
      : `Reçu le ${parisTime(input.at)}, et personne ne lui a répondu depuis : la tâche des réponses n'est pas passée (Mac éteint ?) ou s'est arrêtée. À toi.`,
    lead.dmSentAt ? `DM envoyé le ${lead.dmSentAt.slice(0, 10)}${lead.dmVariant ? ` (variante ${lead.dmVariant})` : ""}.` : "",
    handle ? `Répondre : https://www.instagram.com/${handle}/ (bouton Message).` : "",
    `La carte, avec le fil complet : ${process.env.NEXT_PUBLIC_SITE_URL || "https://forneria.fr"}/dashboard/prospection`,
  ].filter(Boolean);
  // « À toi » part tout de suite ; « reçu » attend que la tâche ait eu sa chance.
  return sendToPierre(platformNoteEmail({ subject, lines }), input.toPierre ? undefined : new Date(Date.now() + DM_REPLY_NOTICE_DELAY_MS).toISOString());
}

/**
 * La tâche des réponses a écrit à une pizzeria : Pierre lit ce qu'elle a dit
 * en son nom, et ce qui lui revient — le site promis, pour le jour annoncé.
 */
export async function notifyDmAutoReply(input: {
  lead: ProspectLeadRow;
  inbound: string;
  reply: string;
  at: string;
  promised: string | null;
}): Promise<number> {
  const { lead } = input;
  const handle = instagramHandle(lead.instagramUrl);
  const subject = `Réponse envoyée sur Instagram : ${lead.name}${handle ? ` (@${handle})` : ""}`;
  const lines = [
    `${lead.name}${lead.city ? `, ${lead.city}` : ""}, avait écrit :`,
    `« ${input.inbound} »`,
    `La tâche des réponses lui a répondu le ${parisTime(input.at)} :`,
    `« ${input.reply} »`,
    input.promised
      ? `À toi : monter son site sur sa carte et lui envoyer le lien par DM ${dayLabel(input.promised)}, comme promis. Le rappel est posé sur la carte, demain à 10 h.`
      : "Pas de site promis (un non, ou la porte laissée ouverte) : relis, et classe la carte.",
    handle ? `Le fil : https://www.instagram.com/${handle}/ (bouton Message).` : "",
    `La carte : ${process.env.NEXT_PUBLIC_SITE_URL || "https://forneria.fr"}/dashboard/prospection`,
  ].filter(Boolean);
  return sendToPierre(platformNoteEmail({ subject, lines }));
}

async function sendToPierre(content: ReturnType<typeof platformNoteEmail>, notBefore?: string): Promise<number> {
  let sent = 0;
  for (const to of dmNotifyRecipients()) {
    const r = await sendEmail({ to, ...content, notBefore });
    if (r.ok) sent += 1;
  }
  return sent;
}

/* ------------------------------------------------------------ La synchro */

type Participant = { id?: string; username?: string };
type GraphMessage = { id: string; created_time: string; from?: Participant; message?: string };
type GraphConversation = {
  id: string;
  updated_time?: string;
  participants?: { data?: Participant[] };
  messages?: { data?: GraphMessage[] };
};

export type DmSyncReport = {
  ok: boolean;
  reason?: string;
  conversations: number;
  matched: number;
  inbound: number;
  outbound: number;
  echoes: number;
  notified: number;
};

const empty = (patch: Partial<DmSyncReport> = {}): DmSyncReport => ({
  ok: false,
  conversations: 0,
  matched: 0,
  inbound: 0,
  outbound: 0,
  echoes: 0,
  notified: 0,
  ...patch,
});

/** Un passage de synchro. Ne lève jamais : le cron rend le rapport tel quel. */
export async function syncInstagramDms(): Promise<DmSyncReport> {
  const tokens = await getPlatformMetaTokens();
  if (!tokens) return empty({ reason: "Compte Meta non relié : rien à lire." });
  if (!tokens.igUserId) return empty({ reason: "La Page Facebook reliée n'a pas de compte Instagram rattaché." });

  const svc = createServiceClient();
  const { data: meta } = await svc.from("platform_meta").select("dm_synced_at, username").eq("id", 1).maybeSingle();
  const firstRun = !meta?.dm_synced_at;
  const since = firstRun ? 0 : new Date(meta!.dm_synced_at!).getTime() - OVERLAP_MS;
  const startedAt = new Date().toISOString();

  let conversations: GraphConversation[];
  try {
    const res = await fetch(
      `${GRAPH}/${tokens.pageId}/conversations?${new URLSearchParams({
        platform: "instagram",
        fields: "id,updated_time,participants,messages.limit(10){id,created_time,from,message}",
        limit: "50",
        access_token: tokens.pageToken,
      })}`,
    );
    const j = (await res.json().catch(() => null)) as
      | { data?: GraphConversation[]; error?: { message?: string; code?: number } }
      | null;
    if (!res.ok || !j?.data) {
      const code = j?.error?.code;
      const hint =
        code === 10 || code === 200 || code === 190
          ? " Il manque probablement la permission instagram_manage_messages : reconnecte le compte Meta depuis /dashboard/contenu, et vérifie « Outils connectés → Autoriser l'accès aux messages » dans l'app Instagram."
          : "";
      return empty({ reason: `Meta n'a pas rendu les conversations : ${j?.error?.message || `HTTP ${res.status}`}.${hint}` });
    }
    conversations = j.data;
  } catch {
    return empty({ reason: "Meta injoignable." });
  }

  const report = empty({ ok: true, conversations: conversations.length });
  // Sans Accès avancé (App Review) sur instagram_manage_messages, Meta ne rend
  // que les conversations des personnes ayant un rôle sur l'app : une liste
  // vide ne veut pas dire « personne n'a écrit ».
  if (!conversations.length) {
    report.reason =
      "Aucune conversation rendue. Si le compte reçoit des DM, l'app Meta n'a probablement pas l'Accès avancé sur instagram_manage_messages (App Review) : en attendant, la routine lit la boîte de réception à chaque passage.";
  }
  const ourId = tokens.igUserId;
  const ourName = (meta?.username || "").toLowerCase();
  const isOurs = (p?: Participant) => !!p && (p.id === ourId || (!!ourName && (p.username || "").toLowerCase() === ourName));

  for (const conv of conversations) {
    const updated = conv.updated_time ? new Date(conv.updated_time).getTime() : 0;
    if (!firstRun && updated < since) continue;
    const other = (conv.participants?.data ?? []).find((p) => !isOurs(p));
    if (!other) continue;
    const lead = await findLeadForConversation({ igsid: other.id, username: other.username });
    if (!lead) continue;
    report.matched += 1;

    // Au premier passage, l'historique entier remonte : on ne garde que ce qui
    // suit le début de notre séquence, sinon on importerait de vieux échanges.
    const floor = firstRun ? (lead.dmCommentedAt ?? lead.dmSentAt) : null;
    if (firstRun && !floor) continue;

    const messages = [...(conv.messages?.data ?? [])].sort((a, b) => a.created_time.localeCompare(b.created_time));
    let drafts = await pendingDmDrafts(lead.id);
    let repliedAt = lead.dmRepliedAt;
    for (const m of messages) {
      if (floor && m.created_time < floor) continue;
      if (!firstRun && new Date(m.created_time).getTime() < since) continue;
      const body = (m.message ?? "").trim() || "[message sans texte : photo, vocal ou autocollant]";

      if (isOurs(m.from)) {
        const same = normalizeDmBody(body);
        const hit = drafts.find((d) => normalizeDmBody(d.body) === same);
        if (hit) {
          const r = await markDmSent(hit.id, { at: m.created_time });
          if (r.ok && !r.already) report.echoes += 1;
          drafts = drafts.filter((d) => d.id !== hit.id);
          continue;
        }
        if (repliedAt && m.created_time > repliedAt) {
          const r = await recordDmOutbound(lead.id, { body, at: m.created_time, igMessageId: m.id });
          if (r.ok && !r.duplicate) report.outbound += 1;
        }
        continue;
      }

      const r = await recordDmInbound(lead.id, { body, at: m.created_time, igMessageId: m.id, igsid: other.id ?? null });
      if (!r.ok || r.duplicate) continue;
      report.inbound += 1;
      repliedAt = repliedAt ?? m.created_time;
      if (r.lost) continue;
      report.notified += await notifyDmReply({ lead: r.lead, body, at: m.created_time, first: r.first });
    }
  }

  await svc.from("platform_meta").update({ dm_synced_at: startedAt }).eq("id", 1);
  return report;
}
