import "server-only";
/**
 * Forneria — archive des courriers de prospection générés.
 * Le PDF part dans le bucket PRIVÉ (il contient les chiffres du prospect) et
 * la ligne `prospect_letter` trace qui l'a généré et quand. La consultation
 * passe exclusivement par la route admin /api/prospect-letter/[letterId] —
 * jamais d'URL publique ni de signed URL côté client.
 *
 * Ne surtout pas importer integrations/prospect-pdf.ts ici : seul
 * /api/export-pdf embarque Chromium.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { PRIVATE_BUCKET } from "./integrations/ai-image-generate";

/** Chemin storage d'un courrier archivé — UUID non devinable. */
export function letterStoragePath(prospectId: string, letterId: string): string {
  return `prospect-letters/${prospectId}/${letterId}.pdf`;
}

/**
 * Archive un courrier fraîchement généré (upload + insert). Best-effort : tout
 * échec est loggé mais ne remonte jamais — le téléchargement du PDF prime.
 */
export async function archiveProspectLetter(
  service: SupabaseClient<Database>,
  input: { prospectId: string; pdf: Buffer; generatedByEmail: string },
): Promise<void> {
  try {
    const letterId = randomUUID();
    const path = letterStoragePath(input.prospectId, letterId);
    const { error: uploadError } = await service.storage
      .from(PRIVATE_BUCKET)
      .upload(path, input.pdf, { contentType: "application/pdf", upsert: false });
    if (uploadError) throw uploadError;

    const { error: insertError } = await service.from("prospect_letter").insert({
      id: letterId,
      prospect_id: input.prospectId,
      storage_path: path,
      size_bytes: input.pdf.byteLength,
      generated_by_email: input.generatedByEmail,
    });
    if (insertError) throw insertError;
  } catch (e) {
    console.error("[prospect-letter] archivage échoué", e);
  }
}
