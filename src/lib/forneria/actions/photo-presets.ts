"use server";
/**
 * Forneria — catalogue plateforme de photos de pages présélectionnées.
 * Réservé à l'admin plateforme ; la table platform_photo_preset n'a aucune
 * policy d'écriture, tout passe par le service role. Chaque entrée référence
 * un fichier neutre sous platform/presets/<slot>/ : jamais le fichier d'un
 * tenant, sinon la suppression de la pizzeria source casserait le catalogue.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getActivePizzeriaRow } from "../active-pizzeria";
import { isPlatformAdminEmail } from "../platform-admin";
import { publicUrlToStoragePath } from "../integrations/menu-import";
import { PUBLIC_BUCKET } from "../integrations/ai-image-generate";
import { PHOTO_SLOTS, PRESET_FOLDER, isPhotoSlot, presetFolder, type PhotoSlot } from "../photo-slots";
import { normalizeCuisine, type Cuisine } from "../cuisines";

export type PresetActionResult = { ok: true } | { ok: false; error: string };

async function requireAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return !!user && isPlatformAdminEmail(user.email);
}

function revalidatePresets() {
  revalidatePath("/dashboard/pages");
  revalidatePath("/[slug]", "layout");
}

/**
 * Garantit un fichier catalogue neutre pour cette URL et insère l'entrée si
 * elle n'existe pas encore. Retourne true si une ligne a été ajoutée.
 */
async function upsertPreset(service: ReturnType<typeof createServiceClient>, cuisine: Cuisine, slot: PhotoSlot, url: string): Promise<{ ok: true; inserted: boolean } | { ok: false; error: string }> {
  const sourcePath = publicUrlToStoragePath(url);
  if (!sourcePath) return { ok: false, error: "URL hors du bucket public." };

  let finalUrl = url;
  if (!sourcePath.startsWith(`${PRESET_FOLDER}/`)) {
    const targetPath = `${presetFolder(cuisine)}/${slot}/${sourcePath.split("/").pop()}`;
    const { error } = await service.storage.from(PUBLIC_BUCKET).copy(sourcePath, targetPath);
    // Destination déjà présente = copie faite lors d'un import précédent.
    if (error && !/exists/i.test(error.message)) return { ok: false, error: `Copie du fichier impossible : ${error.message}` };
    finalUrl = service.storage.from(PUBLIC_BUCKET).getPublicUrl(targetPath).data.publicUrl;
  }

  const { data: last } = await service
    .from("platform_photo_preset")
    .select("sort_order")
    .eq("cuisine", cuisine)
    .eq("slot", slot)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: inserted, error: insErr } = await service
    .from("platform_photo_preset")
    .upsert({ cuisine, slot, url: finalUrl, sort_order: (last?.sort_order ?? -1) + 1 }, { onConflict: "cuisine,slot,url", ignoreDuplicates: true })
    .select("id");
  if (insErr) return { ok: false, error: "L'ajout au catalogue a échoué, réessaie." };
  return { ok: true, inserted: (inserted?.length ?? 0) > 0 };
}

/** Ajoute une photo (déjà uploadée) au catalogue d'un emplacement, en dernière position. */
export async function addPhotoPreset(slot: string, url: string): Promise<PresetActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isPhotoSlot(slot)) return { ok: false, error: "Emplacement inconnu." };

  // Catalogue de la cuisine de la pizzeria ACTIVE de l'admin.
  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, error: "Aucune pizzeria active." };
  const res = await upsertPreset(createServiceClient(), normalizeCuisine(active.row.cuisine), slot, url);
  if (!res.ok) return res;
  revalidatePresets();
  return { ok: true };
}

/**
 * Retire une photo du catalogue. La ligne seulement — jamais le fichier
 * storage : des jsonb `photos` de tenants peuvent pointer dessus (orphelin
 * acceptable, cohérent avec la purge best-effort de deletePizzeria).
 */
export async function removePhotoPreset(id: string): Promise<PresetActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const service = createServiceClient();
  const { error } = await service.from("platform_photo_preset").delete().eq("id", id);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };
  revalidatePresets();
  return { ok: true };
}

/** Réordonne le catalogue d'un emplacement (la première photo devient le défaut). */
export async function reorderPhotoPresets(slot: string, orderedIds: string[]): Promise<PresetActionResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };
  if (!isPhotoSlot(slot)) return { ok: false, error: "Emplacement inconnu." };

  // Les ids font foi (uniques) — pas besoin de filtrer par cuisine ici.
  const service = createServiceClient();
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await service.from("platform_photo_preset").update({ sort_order: i }).eq("id", orderedIds[i]).eq("slot", slot);
    if (error) return { ok: false, error: "Le réordonnancement a échoué, réessaie." };
  }
  revalidatePresets();
  return { ok: true };
}

/**
 * Importe les photos de pages de la pizzeria active dans le catalogue (cas
 * d'usage : initialiser depuis bella-napoli). Ajoute à la suite sans jamais
 * remplacer, dédoublonne par (slot, url de copie), ignore le logo.
 */
export async function importActivePizzeriaPhotos(): Promise<{ ok: true; imported: number } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Non autorisé." };

  const active = await getActivePizzeriaRow();
  if (!active) return { ok: false, error: "Aucune pizzeria active." };

  const service = createServiceClient();
  const cuisine = normalizeCuisine(active.row.cuisine);
  const photos = (active.row.photos ?? {}) as Record<string, string>;
  let imported = 0;
  for (const slot of PHOTO_SLOTS) {
    const url = photos[slot];
    if (!url) continue;
    const res = await upsertPreset(service, cuisine, slot, url);
    if (!res.ok) return res;
    if (res.inserted) imported++;
  }
  revalidatePresets();
  return { ok: true, imported };
}
