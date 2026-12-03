"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import type { DnsRecord, VercelVerification } from "@/lib/vercel/domains";
import {
  addProjectDomain,
  companionDomain,
  getProjectDomainState,
  recommendedDnsRecords,
  removeProjectDomain,
  VercelConfigError,
  verifyProjectDomain,
} from "@/lib/vercel/domains";
import type { DomainStatus } from "../types";

export type DomainResult = {
  ok: boolean;
  error?: string;
  domain?: string | null;
  status?: DomainStatus;
  /** Enregistrements DNS à créer chez le registrar. */
  dns?: DnsRecord[];
  /** Challenges d'appropriation Vercel (rare). */
  verification?: VercelVerification[];
};

/** Normalise une saisie utilisateur en hostname propre (sans protocole, www libre, minuscules). */
function normalizeDomain(input: string): string {
  let d = input.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, ""); // protocole
  d = d.replace(/\/.*$/, ""); // chemin éventuel
  d = d.replace(/:\d+$/, ""); // port éventuel
  d = d.replace(/\.$/, ""); // point final FQDN
  return d;
}

const DOMAIN_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

function rootDomain(): string | null {
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
  return root ? normalizeDomain(root) : null;
}

function validateDomain(domain: string): string | null {
  if (!DOMAIN_RE.test(domain)) return "Nom de domaine invalide.";
  if (domain.endsWith(".vercel.app")) return "Les domaines *.vercel.app ne peuvent pas être reliés ici.";
  if (domain === "localhost") return "Nom de domaine invalide.";
  const root = rootDomain();
  if (root && (domain === root || domain === `www.${root}`)) {
    return "Ce domaine est réservé à la plateforme Forneria.";
  }
  return null;
}

async function persistDomain(pizzeriaId: string, domain: string | null, status: DomainStatus, slug: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("pizzeria")
    .update({ custom_domain: domain, domain_status: status })
    .eq("id", pizzeriaId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/${slug}`, "layout");
}

/** Relie un domaine perso : valide, l'ajoute à Vercel, l'enregistre en `pending`. */
export async function attachCustomDomain(input: string): Promise<DomainResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const domain = normalizeDomain(input);
  const invalid = validateDomain(domain);
  if (invalid) return { ok: false, error: invalid };

  try {
    const { verification } = await addProjectDomain(domain);
    // Pendant apex↔www : ajouté en redirection 308 vers le domaine canonique (best-effort).
    const companion = companionDomain(domain);
    if (companion) {
      try {
        await addProjectDomain(companion, domain);
      } catch {
        // On ne bloque pas le rattachement principal si le pendant échoue.
      }
    }
    await persistDomain(ctx.pizzeriaId, domain, "pending", ctx.slug);
    return {
      ok: true,
      domain,
      status: "pending",
      dns: recommendedDnsRecords(domain),
      verification,
    };
  } catch (e) {
    if (e instanceof VercelConfigError) {
      return { ok: false, error: "Le rattachement de domaine n'est pas encore configuré sur ce serveur." };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Échec du rattachement." };
  }
}

/** Vérifie l'état DNS/Vercel et bascule en `active` quand tout est bon. */
export async function checkCustomDomain(): Promise<DomainResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const supabase = await createClient();
  const { data } = await supabase
    .from("pizzeria")
    .select("custom_domain")
    .eq("id", ctx.pizzeriaId)
    .maybeSingle();
  const domain = data?.custom_domain;
  if (!domain) return { ok: false, error: "Aucun domaine relié." };

  try {
    await verifyProjectDomain(domain); // best-effort (re)vérification appropriation
    const state = await getProjectDomainState(domain);
    const status: DomainStatus = state.ready ? "active" : "pending";
    await persistDomain(ctx.pizzeriaId, domain, status, ctx.slug);
    return {
      ok: true,
      domain,
      status,
      dns: recommendedDnsRecords(domain),
      verification: state.verification,
    };
  } catch (e) {
    if (e instanceof VercelConfigError) {
      return { ok: false, error: "Le rattachement de domaine n'est pas encore configuré sur ce serveur." };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Vérification impossible." };
  }
}

/** Détache le domaine (Vercel + DB). */
export async function removeCustomDomain(): Promise<DomainResult> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const supabase = await createClient();
  const { data } = await supabase
    .from("pizzeria")
    .select("custom_domain")
    .eq("id", ctx.pizzeriaId)
    .maybeSingle();
  const domain = data?.custom_domain;

  try {
    if (domain) {
      await removeProjectDomain(domain);
      const companion = companionDomain(domain);
      if (companion) await removeProjectDomain(companion);
    }
  } catch {
    // On détache quand même côté DB : ne pas bloquer le pizzaiolo si Vercel répond mal.
  }
  await persistDomain(ctx.pizzeriaId, null, "none", ctx.slug);
  return { ok: true, domain: null, status: "none" };
}
