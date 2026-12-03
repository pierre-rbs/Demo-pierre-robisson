"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { sectionsForConfigPatch } from "../sections";
import { markTourStep } from "../onboarding-tour-server";
import { revalidateTestimonials } from "../testimonials";
import { configPatchToRow, type ConfigPatch } from "../config-row";

export type { ConfigPatch } from "../config-row";

export async function updatePizzeriaConfig(patch: ConfigPatch) {
  // Action la plus transverse du back-office : elle sert aux Réglages, à Mes
  // pages ET au bouton de fermeture exceptionnelle du bandeau. Le droit exigé
  // se déduit donc des CLÉS du patch, pas de l'écran d'où vient l'appel — un
  // salarié qui ne tient que les pages ne doit pas pouvoir glisser un réglage
  // dans le même envoi.
  const ctx = await getOwnerContext(sectionsForConfigPatch(patch));
  if (!ctx) return { ok: false as const, error: "Non autorisé." };
  const built = configPatchToRow(patch);
  if (!built.ok) return { ok: false as const, error: built.error };
  const row = built.row;
  if (!Object.keys(row).length) return { ok: true as const };
  const supabase = await createClient();
  const { error } = await supabase.from("pizzeria").update(row).eq("id", ctx.pizzeriaId);
  if (error) return { ok: false as const, error: error.message };

  // Tuto « Bien démarrer » : l'action est partagée entre écrans (et l'assistant),
  // et les autosaves n'envoient plus que les clés modifiées — c'est donc la
  // SECTION des clés qui dit ce qui a été personnalisé. Le switch « Fermeture
  // except. » du header (forceClosed → commandes) et le standard ne cochent rien.
  const touched = sectionsForConfigPatch(patch);
  if (touched.includes("pages")) await markTourStep(ctx, "pages_saved");
  if (touched.includes("reglages")) await markTourStep(ctx, "settings_saved");

  revalidatePath("/dashboard", "layout");
  revalidatePath(`/${ctx.slug}`, "layout");
  // Le témoignage de la landing emprunte au site son nom, sa ville et son logo :
  // renommer la vitrine doit se voir sur les pages de vente, pas dans une heure.
  // Sans condition sur « ce site porte-t-il un témoignage ? » : la question se
  // posait en base, et une réponse vide (ou muette) ne purgeait rien tout en
  // ayant l'air de marcher. Cinq invalidations sur une sauvegarde d'identité de
  // vitrine ne coûtent rien ; un témoignage figé pendant une heure, si.
  if ("name" in row || "address" in row || "logo_url" in row) revalidateTestimonials();
  return { ok: true as const };
}
