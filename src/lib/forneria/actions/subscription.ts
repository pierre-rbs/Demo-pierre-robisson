"use server";
/**
 * Forneria — l'abonnement, vu du patron : enregistrer sa carte, régler le
 * mois dû, résilier, reprendre. Tout exige getOwnerContext("owner") : l'argent
 * n'appartient qu'au propriétaire, un collaborateur n'a pas cet onglet.
 */
import { revalidatePath } from "next/cache";
import { getOwnerContext } from "../owner";
import { computeAccess } from "../subscription";
import { ensureSubscription, getSubscription } from "../subscription-store";
import { chargeSubscription, requestCancel, resumeSubscription as resumeSub, startCardSetup } from "../subscription-billing";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Ouvre la page de paiement Stancer. Empreinte non débitée tant que rien
 * n'est dû (essai en cours, changement de carte) ; règlement du mois sinon
 * (mur : essai fini, impayé, résiliation échue).
 */
export async function startSubscriptionCheckout(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const sub = await ensureSubscription(ctx.pizzeriaId);
  if (!sub) return { ok: false, error: "Abonnement introuvable." };
  const access = computeAccess(sub, new Date());
  return startCardSetup(ctx.pizzeriaId, access.chargeDue ? "charge" : "verify");
}

/** Derrière le mur avec une carte déjà enregistrée : on la prélève tout de suite. */
export async function paySubscriptionNow(): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const sub = await getSubscription(ctx.pizzeriaId);
  if (!sub?.stancerCardId) return { ok: false, error: "Aucune carte enregistrée." };
  const res = await chargeSubscription(sub);
  revalidatePath("/dashboard", "layout");
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

export async function cancelSubscription(): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const res = await requestCancel(ctx.pizzeriaId);
  revalidatePath("/dashboard", "layout");
  return res;
}

export async function resumeSubscription(): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const res = await resumeSub(ctx.pizzeriaId);
  revalidatePath("/dashboard", "layout");
  return res;
}
