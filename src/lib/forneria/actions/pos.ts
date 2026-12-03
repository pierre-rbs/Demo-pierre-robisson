"use server";
/**
 * Forneria — réglages caisse / cuisine (back-office).
 * Couche 1 : impression auto du bon cuisine. Trois façons d'imprimer, une même
 * file (print-jobs.ts) : une Star réseau (CloudPRNT) ou une Epson réseau
 * (Server Direct Print), qui sondent avec une clé d'accès, ou le PC du comptoir
 * qui imprime depuis son navigateur, sans clé.
 */
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getOwnerContext } from "../owner";
import { rule, type TicketDoc } from "../integrations/ticket-doc";
import type { Json } from "@/types/supabase";

type Result = { ok: true } | { ok: false; error: string };

/** Génère (ou régénère) la clé d'accès imprimante. Renvoie la nouvelle clé. */
export async function generatePosKey(): Promise<{ ok: true; key: string } | { ok: false; error: string }> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };

  const key = randomBytes(24).toString("hex");
  const supabase = await createClient();
  const { error } = await supabase
    .from("pizzeria_secrets")
    .upsert({ pizzeria_id: ctx.pizzeriaId, pos_api_key: key }, { onConflict: "pizzeria_id" });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/dashboard/reglages");
  return { ok: true, key };
}

/** Révoque la clé d'accès imprimante et coupe l'impression auto. */
export async function revokePosKey(): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error: secErr } = await supabase
    .from("pizzeria_secrets")
    .update({ pos_api_key: null })
    .eq("pizzeria_id", ctx.pizzeriaId);
  if (secErr) return { ok: false, error: secErr.message };
  const { error } = await supabase.from("pizzeria").update({ pos_print: false }).eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/reglages");
  return { ok: true };
}

/**
 * Active/désactive l'impression des bons. Pas de clé exigée : le poste
 * navigateur imprime sans elle — seules les imprimantes réseau en ont besoin.
 * Couper l'impression coupe aussi le mode ticket papier, qui n'a plus de sens.
 */
export async function setPrintEnabled(enabled: boolean): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("pizzeria")
    .update({ pos_print: enabled, ...(enabled ? {} : { kitchen_paper_mode: false }) })
    .eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

/**
 * Mode ticket papier : le bon imprimé vaut acceptation, la commande passe
 * directement en préparation et sort seule de l'écran après son heure de
 * retrait (kitchen-paper.ts). N'a de sens qu'avec l'impression active.
 */
export async function setPaperMode(enabled: boolean): Promise<Result> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  if (enabled) {
    const { data } = await supabase.from("pizzeria").select("pos_print").eq("id", ctx.pizzeriaId).maybeSingle();
    if (!data?.pos_print) return { ok: false, error: "Active d'abord l'impression des bons." };
  }
  const { error } = await supabase.from("pizzeria").update({ kitchen_paper_mode: enabled }).eq("id", ctx.pizzeriaId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

/** Un bon de test dans la file : il sort sur l'imprimante reliée, quelle qu'elle soit. Rend son id, que le guide suit. */
export async function printTestTicket(): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const svc = createServiceClient();
  const { data: pz } = await svc.from("pizzeria").select("name, timezone, pos_print").eq("id", ctx.pizzeriaId).maybeSingle();
  if (!pz?.pos_print) return { ok: false, error: "Active d'abord l'impression des bons." };
  const stamp = new Intl.DateTimeFormat("fr-FR", { timeZone: pz.timezone || "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date());
  // Un vrai bon en miniature : l'essai montre les tailles et la coupe, pas
  // seulement que le papier sort.
  const doc: TicketDoc = [
    rule("="),
    { text: pz.name.toUpperCase(), bold: true, center: true },
    rule("="),
    { text: "TEST", size: "huge", center: true },
    { text: "Imprimante reliee a Forneria", center: true },
    { text: stamp.replace(" ", " a "), center: true },
    rule(),
    { text: "2x Margherita (L)", size: "tall", bold: true },
    { text: "   + Burrata" },
    { text: "   >> BIEN CUITE", bold: true },
    rule("="),
    { text: "" },
    { text: "" },
  ];
  const { data, error } = await svc
    .from("order_event")
    .insert({
      pizzeria_id: ctx.pizzeriaId,
      order_id: null,
      type: "print.test",
      payload: { doc } as unknown as Json,
      print_status: "pending",
      sumup_status: "skipped",
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data.id };
}

export type PrinterStatus = {
  /** Dernier passage de l'imprimante (ISO), null si elle n'est jamais venue. */
  seenAt: string | null;
  via: "navigateur" | "epson" | "star" | null;
  /** Où en est le bon de test suivi : pending, sent, acked (imprimé), failed. */
  testStatus: string | null;
};

/**
 * Ce que le guide de Réglages suit en direct : le dernier passage de
 * l'imprimante et, s'il en suit un, l'état du bon de test.
 */
export async function getPrinterStatus(testId?: string | null): Promise<PrinterStatus | null> {
  const ctx = await getOwnerContext("owner");
  if (!ctx) return null;
  const svc = createServiceClient();
  const [{ data: pz }, test] = await Promise.all([
    svc.from("pizzeria").select("printer_seen_at, printer_seen_via").eq("id", ctx.pizzeriaId).maybeSingle(),
    testId ? svc.from("order_event").select("print_status").eq("id", testId).eq("pizzeria_id", ctx.pizzeriaId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    seenAt: pz?.printer_seen_at ?? null,
    via: (pz?.printer_seen_via as PrinterStatus["via"]) ?? null,
    testStatus: test.data?.print_status ?? null,
  };
}
