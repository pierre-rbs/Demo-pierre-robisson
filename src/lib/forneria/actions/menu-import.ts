"use server";
/**
 * Forneria — import de carte par IA : déclenchement et suivi côté owner.
 *
 * Le travail court (ligne `menu_import` + mise en file) vit ici ; le traitement
 * long (OpenAI) est dans `integrations/menu-import.ts`, exécuté par le
 * consommateur Vercel Queue (ou via after() en dev local, sans plateforme).
 * Deux points d'entrée : l'onboarding (carte vide, mode additif) et le
 * dashboard (`importMenuFromDashboard`, mode remplacement : le job supprime
 * toute la carte existante après extraction réussie).
 */
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { send } from "@vercel/queue";
import { createClient } from "@/lib/supabase/server";
import { getOwnerContext } from "../owner";
import { PRIVATE_BUCKET } from "../integrations/ai-image-generate";
import {
  MENU_IMPORT_MAX_BYTES,
  MENU_IMPORT_MAX_FILES,
  MENU_IMPORT_MIMES,
  MENU_IMPORT_TOPIC,
  runMenuImportJob,
  type MenuImportJob,
} from "../integrations/menu-import";
import type { Json } from "@/types/supabase";

type Result = { ok: true } | { ok: false; error: string };

type SourceFile = { path: string; mime: string; filename: string | null };

type EnqueueParams = {
  pizzeriaId: string;
  sources: SourceFile[];
  /** true = le job supprime toute la carte existante avant d'insérer. */
  replaceMenu: boolean;
};

/**
 * Pose (ou relance) la ligne `menu_import` en `pending` puis dépose le job.
 * Écrit via le client RLS de la session : seul le propriétaire de la pizzeria
 * peut déclencher un import.
 */
async function enqueue(params: EnqueueParams): Promise<Result> {
  if (!params.sources.length) return { ok: false, error: "Aucun fichier à importer." };
  const supabase = await createClient();
  const jobToken = crypto.randomUUID();
  const { data: row, error: upsertErr } = await supabase
    .from("menu_import")
    .upsert(
      {
        pizzeria_id: params.pizzeriaId,
        status: "pending",
        error: null,
        items_count: null,
        source_files: params.sources as unknown as Json,
        replace_menu: params.replaceMenu,
        // Colonnes mono-fichier conservées (premier fichier) : rétrocompat
        // rollback + affichage existant du bandeau.
        source_path: params.sources[0].path,
        source_mime: params.sources[0].mime,
        source_filename: params.sources[0].filename,
        job_token: jobToken,
      },
      { onConflict: "pizzeria_id" },
    )
    .select("id")
    .single();
  if (upsertErr || !row) return { ok: false, error: upsertErr?.message || "Import impossible." };

  // Dépose le job. En cas d'échec, la ligne passe en `failed` pour ne pas
  // laisser le bandeau sur « lecture en cours » indéfiniment (bouton Relancer).
  try {
    const job: MenuImportJob = {
      importId: row.id,
      pizzeriaId: params.pizzeriaId,
      sources: params.sources.map((s) => ({ path: s.path, mime: s.mime })),
      replaceMenu: params.replaceMenu,
      jobToken,
    };
    if (process.env.VERCEL) {
      await send(MENU_IMPORT_TOPIC, job);
    } else {
      // Dev local : Vercel Queue exige un token OIDC absent hors plateforme.
      after(() => runMenuImportJob(job));
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "File d'attente indisponible";
    await supabase
      .from("menu_import")
      .update({ status: "failed", error: `Mise en file impossible : ${msg}` })
      .eq("id", row.id)
      .eq("job_token", jobToken);
    return { ok: false, error: `Impossible de lancer l'import : ${msg}` };
  }
  return { ok: true };
}

/**
 * Démarre l'import du menu uploadé à l'onboarding. Les fichiers doivent déjà
 * être dans le bucket privé. Sécurisé par la RLS de `menu_import`.
 */
export async function startMenuImport(params: EnqueueParams): Promise<Result> {
  return enqueue(params);
}

/**
 * Import de carte depuis le dashboard : uploade les fichiers (plusieurs photos
 * possibles) puis lance la lecture en mode remplacement — la carte existante
 * (articles + photos) sera supprimée quand l'extraction aura réussi.
 */
export async function importMenuFromDashboard(formData: FormData): Promise<Result> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();

  // Un seul import à la fois : l'upsert onConflict(pizzeria_id) écraserait la
  // ligne en vol et l'utilisateur perdrait le suivi du job en cours.
  const { data: current } = await supabase
    .from("menu_import")
    .select("status")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (current && (current.status === "pending" || current.status === "processing")) {
    return { ok: false, error: "Un import est déjà en cours — attends la fin de la lecture." };
  }

  // Lien de fiche Google Maps (optionnel) : mémorisé sur la pizzeria, le cache
  // data_id est invalidé si l'URL change ; champ vidé = phase photos désactivée.
  const rawMapsUrl = String(formData.get("google_maps_url") ?? "").trim();
  if (rawMapsUrl.length > 600) return { ok: false, error: "Lien Google Maps trop long." };
  if (rawMapsUrl) {
    try {
      const u = new URL(rawMapsUrl);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      return { ok: false, error: "Le lien Google Maps n'est pas une URL valide." };
    }
  }
  const mapsUrl = rawMapsUrl || null;
  const { data: pzRow } = await supabase
    .from("pizzeria")
    .select("google_maps_url")
    .eq("id", ctx.pizzeriaId)
    .maybeSingle();
  if ((pzRow?.google_maps_url ?? null) !== mapsUrl) {
    await supabase.from("pizzeria").update({ google_maps_url: mapsUrl, google_data_id: null }).eq("id", ctx.pizzeriaId);
  }

  const files = formData.getAll("menu_files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { ok: false, error: "Choisis au moins un fichier." };
  if (files.length > MENU_IMPORT_MAX_FILES) {
    return { ok: false, error: `${MENU_IMPORT_MAX_FILES} fichiers maximum.` };
  }
  let total = 0;
  for (const f of files) {
    if (!MENU_IMPORT_MIMES.includes(f.type)) {
      return { ok: false, error: `Format non pris en charge (${f.name}) — PDF, JPEG, PNG ou WebP.` };
    }
    total += f.size;
    if (f.size > MENU_IMPORT_MAX_BYTES || total > MENU_IMPORT_MAX_BYTES) {
      return { ok: false, error: "Fichiers trop lourds (8 Mo max au total) — réduis les photos ou exporte en PDF." };
    }
  }

  // Upload séquentiel ; au premier échec on retire les fichiers déjà posés
  // (pas d'import partiel silencieux).
  const sources: SourceFile[] = [];
  for (const [i, file] of files.entries()) {
    const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1]?.split("+")[0] || "jpg";
    const path = `menu-imports/${ctx.pizzeriaId}/${Date.now()}-${i}-${Math.floor(Math.random() * 1e6)}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const up = await supabase.storage.from(PRIVATE_BUCKET).upload(path, buffer, {
      contentType: file.type,
      upsert: false,
    });
    if (up.error) {
      if (sources.length) {
        await supabase.storage.from(PRIVATE_BUCKET).remove(sources.map((s) => s.path));
      }
      return { ok: false, error: `Échec de l'envoi de ${file.name} — réessaie.` };
    }
    sources.push({ path, mime: file.type, filename: file.name || null });
  }

  const res = await enqueue({ pizzeriaId: ctx.pizzeriaId, sources, replaceMenu: true });
  if (res.ok) revalidatePath("/dashboard/menu");
  return res;
}

/** Relance un import échoué depuis le bandeau du dashboard (owner uniquement). */
export async function retryMenuImport(): Promise<Result> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("menu_import")
    .select("status, source_files, replace_menu, source_path, source_mime, source_filename")
    .eq("pizzeria_id", ctx.pizzeriaId)
    .maybeSingle();
  if (!row) return { ok: false, error: "Aucun import à relancer." };
  if (row.status !== "failed") return { ok: false, error: "L'import est déjà en cours." };
  // Lignes d'avant le multi-fichiers : retomber sur les colonnes mono-fichier.
  const stored = ((Array.isArray(row.source_files) ? row.source_files : []) as unknown as SourceFile[]).filter(
    (s) => s && typeof s.path === "string" && s.path,
  );
  const sources: SourceFile[] = stored.length
    ? stored
    : row.source_path
      ? [{ path: row.source_path, mime: row.source_mime || "image/jpeg", filename: row.source_filename }]
      : [];
  const res = await enqueue({
    pizzeriaId: ctx.pizzeriaId,
    sources,
    replaceMenu: row.replace_menu === true,
  });
  if (res.ok) revalidatePath("/dashboard/menu");
  return res;
}

/** Abandonne un import échoué : supprime la ligne, le bandeau disparaît. */
export async function dismissMenuImport(): Promise<Result> {
  const ctx = await getOwnerContext("menu");
  if (!ctx) return { ok: false, error: "Non autorisé." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("menu_import")
    .delete()
    .eq("pizzeria_id", ctx.pizzeriaId)
    .eq("status", "failed");
  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/menu");
  return { ok: true };
}
