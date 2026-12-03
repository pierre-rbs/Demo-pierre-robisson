"use server";
/**
 * Forneria — écritures de la section Emploi.
 * Les offres : même gate que le forum (membre non banni, client de session →
 * RLS). La candidature : PAS de compte — c'est l'action qui fait office de
 * rempart (honeypot, Turnstile si configuré, validation, PDF sniffé, quotas
 * par email et par IP) avant d'écrire en service role.
 */
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import * as jobs from "../forum-jobs-store";
import { CV_MAX_BYTES } from "../forum-jobs-store";
import { verifyTurnstile } from "../turnstile";
import { moderateOffer, queueForumAi } from "../forum-ai";
import { getOwnerContext } from "../owner";
import { createMember, ensureUniqueUsername } from "../forum-store";
import { cityFromAddress } from "../forum-jobs-content";
import { createServiceClient } from "@/lib/supabase/service";
import type { Db, ForumMemberRow, ForumResult } from "../forum-store";

type Gate =
  | { ok: true; db: Db; member: ForumMemberRow }
  | { ok: false; error: string; code: "needs_login" | "needs_member" | "banned" };

async function requireMember(): Promise<Gate> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Connecte-toi pour continuer.", code: "needs_login" };
  const db = await createClient();
  const { data: member } = await db.from("forum_member").select("*").eq("user_id", user.id).maybeSingle();
  if (!member) return { ok: false, error: "Choisis d'abord ton pseudo.", code: "needs_member" };
  if (member.is_banned) return { ok: false, error: "Ce compte ne peut plus publier.", code: "banned" };
  return { ok: true, db, member };
}

export async function publishJobOffer(input: jobs.OfferInput): Promise<ForumResult<{ id: string; slug: string }>> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await jobs.createOffer(gate.db, gate.member.id, input);
  if (res.ok) queueForumAi(() => moderateOffer(res.id));
  return res;
}

export async function updateJobOffer(offerId: string, input: jobs.OfferInput): Promise<ForumResult<{ slug: string }>> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const res = await jobs.updateOffer(gate.db, offerId, input);
  if (res.ok) queueForumAi(() => moderateOffer(offerId));
  return res;
}

export async function setJobOfferStatus(offerId: string, status: "open" | "filled"): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return jobs.setOfferStatus(gate.db, offerId, status);
}

export async function renewJobOffer(offerId: string): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return jobs.renewOffer(gate.db, offerId);
}

export async function setJobApplicationStatus(
  applicationId: string,
  status: "new" | "seen" | "contacted" | "declined",
): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return jobs.setApplicationStatus(gate.db, applicationId, status);
}

export async function deleteJobApplication(applicationId: string): Promise<ForumResult> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  return jobs.deleteApplication(gate.db, applicationId);
}

/* ------------------------------------------------------------- Depuis le back-office (section « Recruter ») */

/**
 * Publier depuis le dashboard, sans passer par le forum. Un pizzaiolo qui
 * recrute n'a pas forcément choisi de pseudo : on lui crée sa fiche membre
 * au nom de la pizzeria active (pseudo tiré du slug, nom affiché = enseigne),
 * par le client de SESSION — RLS et gardes s'appliquent comme sur le forum.
 * Le droit, lui, est celui du back-office : la section « recruter ».
 */
export async function publishJobOfferFromDashboard(
  input: jobs.OfferInput,
): Promise<ForumResult<{ id: string; slug: string }>> {
  const ctx = await getOwnerContext("recruter");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const db = await createClient();
  let { data: member } = await db.from("forum_member").select("*").eq("user_id", ctx.userId).maybeSingle();
  if (!member) {
    const { data: pz } = await createServiceClient()
      .from("pizzeria")
      .select("name, slug, address")
      .eq("id", ctx.pizzeriaId)
      .maybeSingle();
    const username = await ensureUniqueUsername(pz?.slug || "pizzeria");
    const created = await createMember(db, ctx.userId, { username, displayName: pz?.name ?? "" });
    if (!created.ok) return created;
    member = created.member;
    if (pz) {
      await db
        .from("forum_member")
        .update({ pizzeria_name: pz.name.slice(0, 120), city: (cityFromAddress(pz.address) ?? "").slice(0, 80) })
        .eq("id", member.id);
    }
  }
  if (member.is_banned) return { ok: false, error: "Ce compte ne peut plus publier." };
  const res = await jobs.createOffer(db, member.id, input);
  if (res.ok) queueForumAi(() => moderateOffer(res.id));
  return res;
}

/** Les candidatures « nouvelles » de mes offres passent en « vue » : la
 *  pastille du menu Recruter s'éteint quand on a ouvert la page. */
export async function markJobApplicationsSeen(): Promise<ForumResult<{ count: number }>> {
  const gate = await requireMember();
  if (!gate.ok) return gate;
  const { data: offers } = await gate.db.from("forum_job_offer").select("id").eq("member_id", gate.member.id);
  const ids = (offers ?? []).map((o) => o.id);
  if (!ids.length) return { ok: true, count: 0 };
  const { data, error } = await gate.db
    .from("forum_job_application")
    .update({ status: "seen" })
    .in("offer_id", ids)
    .eq("status", "new")
    .select("id");
  if (error) return { ok: false, error: error.message };
  return { ok: true, count: data?.length ?? 0 };
}

/* ------------------------------------------------------------- Candidature sans compte */

const hash = (value: string) =>
  createHash("sha256")
    .update(`${process.env.FORUM_HASH_SALT || "forneria"}|${value}`)
    .digest("hex");

const str = (form: FormData, key: string, max: number) => {
  const v = form.get(key);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
};

export async function applyToJobOffer(form: FormData): Promise<ForumResult> {
  // Honeypot : un robot remplit tout. On lui dit merci et on ne fait rien.
  if (str(form, "website", 200)) return { ok: true };

  const offerId = str(form, "offerId", 60);
  const name = str(form, "name", 120);
  const email = str(form, "email", 160).toLowerCase();
  const phone = str(form, "phone", 30);
  const message = str(form, "message", 4000);
  if (!/^[0-9a-f-]{36}$/i.test(offerId)) return { ok: false, error: "Offre inconnue." };
  if (name.length < 2) return { ok: false, error: "Ton nom, pour que la pizzeria sache à qui elle parle." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Un email valide, c'est là que la pizzeria te répondra." };

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const captcha = str(form, "cf-turnstile-response", 4000) || null;
  if (!(await verifyTurnstile(captcha, ip))) {
    return { ok: false, error: "La vérification anti-spam a échoué. Recharge la page et réessaie." };
  }

  let cv: { buffer: Buffer; filename: string } | null = null;
  const file = form.get("cv");
  if (file instanceof File && file.size > 0) {
    if (file.size > CV_MAX_BYTES) return { ok: false, error: "Le CV dépasse 5 Mo." };
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, error: "Le CV doit être un PDF." };
    cv = { buffer, filename: file.name || "cv.pdf" };
  }

  const emailHash = hash(email);
  const ipHash = ip ? hash(ip) : null;
  const recent = await jobs.countRecentApplications(emailHash, ipHash);
  if (recent.byEmail24h >= 5 || recent.byIp1h >= 10) {
    return { ok: false, error: "Trop de candidatures d'un coup. Réessaie un peu plus tard." };
  }

  const res = await jobs.createApplication({ offerId, name, email, phone, message, cv, ipHash, emailHash });
  return res.ok ? { ok: true } : res;
}
