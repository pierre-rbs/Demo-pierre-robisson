import "server-only";
/**
 * Forneria — écritures de la section Emploi.
 *
 * Les offres suivent la posture du forum (client de l'appelant → RLS et
 * gardes) ; les candidatures, elles, arrivent SANS compte : elles ne passent
 * que par createApplication, en service role, après les vérifications de
 * l'action (honeypot, captcha, quotas, PDF). Le CV vit dans le bucket privé
 * sous forum/cv/, un préfixe qu'aucune policy ne donne à lire : seule la
 * route de téléchargement, qui vérifie que le demandeur est le recruteur,
 * en signe l'URL.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/types/supabase";
import { sanitizeForumHtml } from "./forum-html";
import { mapForumDbError, onlyForneriaImages, type Db, type ForumFail, type ForumResult } from "./forum-store";
import {
  JOB_CONTRACTS,
  JOB_ROLES,
  OFFER_VALID_DAYS,
  SALARY_PERIODS,
  cityFromAddress,
  jobSlug,
  parsePostalCode,
} from "./forum-jobs-content";
import { sendEmail, jobApplicationAckEmail, jobApplicationEmail } from "./integrations/email";
import { platformBaseUrl, publicBaseUrl } from "./public-url";
import { queueJobIndexing } from "./forum-jobs-indexing";

type Tables = Database["public"]["Tables"];
export type JobOfferRow = Tables["forum_job_offer"]["Row"];
type JobOfferInsert = Tables["forum_job_offer"]["Insert"];

export const PRIVATE_BUCKET = "pizzeria-private";
export const CV_FOLDER = "forum/cv";
export const CV_MAX_BYTES = 5 * 1024 * 1024;

const fail = (error: string, code?: string): ForumFail => ({ ok: false, error, code });

export type OfferInput = {
  title: string;
  role: string;
  contract: string;
  workTime: string;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryPeriod: string;
  salaryGross: boolean;
  pizzeriaName: string;
  pizzeriaWebsite: string;
  logoUrl: string | null;
  addressLine: string;
  city: string;
  postalCode: string;
  descriptionHtml: string;
  startsAt: string | null;
  contactMode: string;
  contactPhone: string;
  contactEmail: string;
};

const ROLE_VALUES = new Set<string>(JOB_ROLES.map((r) => r.value));
const CONTRACT_VALUES = new Set<string>(JOB_CONTRACTS.map((c) => c.value));
const PERIOD_VALUES = new Set<string>(SALARY_PERIODS.map((p) => p.value));
const CONTACT_MODES = new Set(["form", "phone", "email", "both"]);

function toRow(input: OfferInput): { row: Omit<JobOfferInsert, "id" | "member_id" | "slug"> } | { error: string } {
  const title = input.title.trim().replace(/\s+/g, " ");
  if (title.length < 8 || title.length > 120) return { error: "L'intitulé fait entre 8 et 120 caractères." };
  if (!ROLE_VALUES.has(input.role)) return { error: "Choisis le poste." };
  if (!CONTRACT_VALUES.has(input.contract)) return { error: "Choisis le type de contrat." };
  if (!PERIOD_VALUES.has(input.salaryPeriod)) return { error: "Période de salaire inconnue." };
  if (!CONTACT_MODES.has(input.contactMode)) return { error: "Mode de contact inconnu." };
  const pizzeriaName = input.pizzeriaName.trim();
  if (pizzeriaName.length < 2) return { error: "Le nom de la pizzeria est obligatoire." };
  const postalCode = input.postalCode.trim();
  if (!/^[0-9]{5}$/.test(postalCode)) return { error: "Le code postal fait cinq chiffres." };
  const city = input.city.trim();
  if (!city) return { error: "La ville est obligatoire : Google n'affiche pas une offre sans lieu." };
  const website = input.pizzeriaWebsite.trim();
  if (website && !/^https?:\/\/\S+$/i.test(website)) return { error: "L'adresse du site doit commencer par http:// ou https://." };
  const min = input.salaryMin != null && Number.isFinite(input.salaryMin) && input.salaryMin > 0 ? Math.round(input.salaryMin * 100) / 100 : null;
  const max = input.salaryMax != null && Number.isFinite(input.salaryMax) && input.salaryMax > 0 ? Math.round(input.salaryMax * 100) / 100 : null;
  if (min != null && max != null && min > max) return { error: "Le salaire minimum dépasse le maximum." };
  const contactEmail = input.contactEmail.trim();
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return { error: "L'email de contact n'est pas valide." };
  const contactPhone = input.contactPhone.trim();
  if ((input.contactMode === "phone" || input.contactMode === "both") && !contactPhone) {
    return { error: "Indique un téléphone, ou choisis « par le formulaire »." };
  }
  if (input.contactMode === "email" && !contactEmail) return { error: "Indique un email de contact, ou choisis « par le formulaire »." };
  const clean = sanitizeForumHtml(input.descriptionHtml);
  if ("error" in clean) return { error: clean.error };
  if (clean.text.length < 80) return { error: "Décris le poste en quelques lignes (80 caractères au moins) : c'est ce que le candidat lit." };
  let startsAt: string | null = null;
  if (input.startsAt) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startsAt)) return { error: "Date de début invalide." };
    startsAt = input.startsAt;
  }
  return {
    row: {
      title,
      role: input.role,
      contract: input.contract,
      work_time: input.workTime.trim().slice(0, 80),
      salary_min: min,
      salary_max: max,
      salary_period: input.salaryPeriod,
      salary_gross: input.salaryGross,
      pizzeria_name: pizzeriaName.slice(0, 120),
      pizzeria_website: website || null,
      logo_url: input.logoUrl || null,
      address_line: input.addressLine.trim().slice(0, 160) || null,
      city: city.slice(0, 120),
      postal_code: postalCode,
      description_html: onlyForneriaImages(clean.html),
      description_text: clean.text,
      starts_at: startsAt,
      contact_mode: input.contactMode,
      contact_phone: contactPhone.slice(0, 30) || null,
      contact_email: contactEmail.slice(0, 160) || null,
    },
  };
}

export function revalidateJobs(opts: { slug?: string | null; department?: string | null } = {}) {
  revalidatePath("/forum");
  revalidatePath("/forum/emploi");
  revalidatePath("/forum/emploi/mes-annonces");
  revalidatePath("/sitemap.xml");
  revalidatePath("/dashboard/forum");
  if (opts.slug) revalidatePath(`/forum/emploi/${opts.slug}`);
  // Le département n'est connu qu'à travers le slug de département (TS) :
  // on invalide le motif entier, 101 pages au plus.
  revalidatePath("/forum/emploi/departement/[dep]", "page");
}

export async function createOffer(db: Db, memberId: string, input: OfferInput): Promise<ForumResult<{ id: string; slug: string }>> {
  const parsed = toRow(input);
  if ("error" in parsed) return fail(parsed.error);
  const id = crypto.randomUUID();
  const slug = jobSlug({ role: parsed.row.role, city: parsed.row.city, postalCode: parsed.row.postal_code, id });
  const { error } = await db.from("forum_job_offer").insert({ ...parsed.row, id, slug, member_id: memberId });
  if (error) return mapForumDbError(error);
  revalidateJobs({ slug });
  queueJobIndexing(slug, "URL_UPDATED");
  return { ok: true, id, slug };
}

export async function updateOffer(db: Db, offerId: string, input: OfferInput): Promise<ForumResult<{ slug: string }>> {
  const parsed = toRow(input);
  if ("error" in parsed) return fail(parsed.error);
  const { data, error } = await db.from("forum_job_offer").update(parsed.row).eq("id", offerId).select("slug");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Non autorisé.", "forbidden");
  revalidateJobs({ slug: data[0].slug });
  queueJobIndexing(data[0].slug, "URL_UPDATED");
  return { ok: true, slug: data[0].slug };
}

export async function setOfferStatus(db: Db, offerId: string, status: "open" | "filled"): Promise<ForumResult> {
  const patch: Tables["forum_job_offer"]["Update"] = { status };
  if (status === "open") patch.valid_through = new Date(Date.now() + OFFER_VALID_DAYS * 86400e3).toISOString();
  const { data, error } = await db.from("forum_job_offer").update(patch).eq("id", offerId).select("slug");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Non autorisé.", "forbidden");
  revalidateJobs({ slug: data[0].slug });
  // Pourvue : Google relit la page et voit le balisage JobPosting disparaître.
  queueJobIndexing(data[0].slug, "URL_UPDATED");
  return { ok: true };
}

/** Prolonge de 30 jours (et rouvre une offre expirée). */
export async function renewOffer(db: Db, offerId: string): Promise<ForumResult> {
  return setOfferStatus(db, offerId, "open");
}

export async function setOfferHidden(offerId: string, hidden: boolean): Promise<ForumResult> {
  const service = createServiceClient();
  const { data, error } = await service
    .from("forum_job_offer")
    .update({ status: hidden ? "hidden" : "open" })
    .eq("id", offerId)
    .select("slug")
    .maybeSingle();
  if (error) return mapForumDbError(error);
  if (!data) return fail("Offre introuvable.");
  revalidateJobs({ slug: data.slug });
  // Masquée = 404 : Google la retire ; rétablie = à relire.
  queueJobIndexing(data.slug, hidden ? "URL_DELETED" : "URL_UPDATED");
  return { ok: true };
}

/* ------------------------------------------------------------- Candidatures (service role) */

export type ApplicationInput = {
  offerId: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  cv: { buffer: Buffer; filename: string } | null;
  ipHash: string | null;
  emailHash: string;
};

export async function createApplication(input: ApplicationInput): Promise<ForumResult<{ id: string }>> {
  const service = createServiceClient();
  const { data: offer } = await service.from("forum_job_offer").select("*").eq("id", input.offerId).maybeSingle();
  if (!offer || offer.status !== "open" || offer.valid_through < new Date().toISOString()) {
    return fail("Cette offre n'est plus ouverte aux candidatures.");
  }
  if (offer.contact_mode !== "form" && offer.contact_mode !== "both") {
    return fail("Cette pizzeria préfère être contactée directement (voir l'offre).");
  }

  const id = crypto.randomUUID();
  const { error } = await service.from("forum_job_application").insert({
    id,
    offer_id: offer.id,
    candidate_name: input.name,
    candidate_email: input.email,
    candidate_phone: input.phone || null,
    message: input.message,
    ip_hash: input.ipHash,
    email_hash: input.emailHash,
  });
  if (error?.code === "23505") return fail("Tu as déjà postulé à cette offre : la pizzeria a ta candidature.");
  if (error) return mapForumDbError(error);

  let cvPath: string | null = null;
  if (input.cv) {
    cvPath = `${CV_FOLDER}/${offer.id}/${id}.pdf`;
    const up = await service.storage.from(PRIVATE_BUCKET).upload(cvPath, input.cv.buffer, {
      contentType: "application/pdf",
      upsert: false,
    });
    if (up.error) cvPath = null;
    else await service.from("forum_job_application").update({ cv_path: cvPath }).eq("id", id);
  }

  // Le recruteur : l'email du compte derrière le membre.
  const { data: member } = await service.from("forum_member").select("user_id").eq("id", offer.member_id).maybeSingle();
  const { data: profile } = member?.user_id
    ? await service.from("profiles").select("email").eq("id", member.user_id).maybeSingle()
    : { data: null };
  const base = platformBaseUrl();
  if (profile?.email) {
    await sendEmail({
      to: profile.email,
      replyTo: input.email,
      attachments: cvPath
        ? [{ path: cvPath, filename: `CV-${input.name.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 60)}.pdf`, contentType: "application/pdf" }]
        : [],
      ...jobApplicationEmail({
        offerTitle: offer.title,
        candidateName: input.name,
        candidateEmail: input.email,
        candidatePhone: input.phone || null,
        message: input.message,
        hasCv: !!cvPath,
        manageUrl: `${base}/forum/emploi/mes-annonces`,
      }),
    });
  }
  await sendEmail({
    to: input.email,
    ...jobApplicationAckEmail({ offerTitle: offer.title, pizzeriaName: offer.pizzeria_name, offerUrl: `${base}/forum/emploi/${offer.slug}` }),
  });
  revalidateJobs({ slug: offer.slug });
  return { ok: true, id };
}

export async function countRecentApplications(emailHash: string, ipHash: string | null): Promise<{ byEmail24h: number; byIp1h: number }> {
  const service = createServiceClient();
  const dayAgo = new Date(Date.now() - 86400e3).toISOString();
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const [e, i] = await Promise.all([
    service.from("forum_job_application").select("id", { count: "exact", head: true }).eq("email_hash", emailHash).gte("created_at", dayAgo),
    ipHash
      ? service.from("forum_job_application").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", hourAgo)
      : Promise.resolve({ count: 0 }),
  ]);
  return { byEmail24h: e.count ?? 0, byIp1h: i.count ?? 0 };
}

export async function setApplicationStatus(db: Db, applicationId: string, status: "new" | "seen" | "contacted" | "declined"): Promise<ForumResult> {
  const { data, error } = await db.from("forum_job_application").update({ status }).eq("id", applicationId).select("id");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Non autorisé.", "forbidden");
  return { ok: true };
}

export async function deleteApplication(db: Db, applicationId: string): Promise<ForumResult> {
  const { data, error } = await db.from("forum_job_application").delete().eq("id", applicationId).select("id, cv_path");
  if (error) return mapForumDbError(error);
  if (!data?.length) return fail("Non autorisé.", "forbidden");
  const cv = data[0].cv_path;
  if (cv) await createServiceClient().storage.from(PRIVATE_BUCKET).remove([cv]);
  return { ok: true };
}

type PrefillSource = {
  name: string;
  slug: string;
  address: string | null;
  logo_url: string | null;
  phone: string | null;
  custom_domain: string | null;
  domain_status: string | null;
};
const PREFILL_COLUMNS = "name, slug, address, logo_url, phone, custom_domain, domain_status";

export function splitAddress(address: string): { addressLine: string; postalCode: string; city: string } {
  const postalCode = parsePostalCode(address) ?? "";
  if (postalCode) {
    return {
      addressLine: address.replace(/\b\d{5}\b.*$/, "").replace(/,\s*$/, "").trim(),
      postalCode,
      city: cityFromAddress(address) ?? "",
    };
  }
  // Pas de code postal (« 14 rue du Marché, Aix-en-Provence ») : la ville est
  // le dernier segment, la rue ce qui précède. Le code postal reste à saisir.
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) return { addressLine: parts.slice(0, -1).join(", "), postalCode: "", city: parts[parts.length - 1] };
  return { addressLine: address.trim(), postalCode: "", city: "" };
}

function prefillFrom(pz: PrefillSource): Partial<OfferInput> {
  return {
    pizzeriaName: pz.name,
    pizzeriaWebsite: publicBaseUrl(pz),
    logoUrl: pz.logo_url ?? null,
    ...splitAddress(pz.address ?? ""),
    contactPhone: (pz.phone ?? "").trim(),
  };
}

/** Ce qu'on sait déjà de la pizzeria d'un client Forneria : pré-remplissage du dépôt. */
export async function prefillFromPizzeria(userId: string): Promise<Partial<OfferInput> | null> {
  const service = createServiceClient();
  const { data: pz } = await service
    .from("pizzeria")
    .select(PREFILL_COLUMNS)
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return pz ? prefillFrom(pz) : null;
}

/** Même chose pour la pizzeria ACTIVE du back-office (section « Recruter »). */
export async function prefillFromPizzeriaId(pizzeriaId: string): Promise<Partial<OfferInput> | null> {
  const service = createServiceClient();
  const { data: pz } = await service.from("pizzeria").select(PREFILL_COLUMNS).eq("id", pizzeriaId).maybeSingle();
  return pz ? prefillFrom(pz) : null;
}
