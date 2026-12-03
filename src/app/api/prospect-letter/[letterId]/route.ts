import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";
import { PRIVATE_BUCKET } from "@/lib/forneria/integrations/ai-image-generate";

/**
 * Consultation d'un courrier de prospection archivé (bucket privé) — admin
 * plateforme uniquement. Le PDF est streamé en service role : jamais d'URL
 * publique ni de signed URL côté client (le courrier contient les chiffres
 * du prospect et la policy du bucket privé n'est pas scopée par tenant).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ letterId: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isPlatformAdminEmail(user.email)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  }

  const { letterId } = await params;
  const service = createServiceClient();
  const { data: letter } = await service
    .from("prospect_letter")
    .select("storage_path, generated_at, prospect:prospect_id (name)")
    .eq("id", letterId)
    .maybeSingle();
  if (!letter) return NextResponse.json({ error: "Courrier introuvable." }, { status: 404 });

  const { data: file, error } = await service.storage.from(PRIVATE_BUCKET).download(letter.storage_path);
  if (error || !file) {
    console.error("[prospect-letter] téléchargement échoué", error);
    return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
  }

  const prospect = letter.prospect as unknown as { name: string } | null;
  const day = letter.generated_at.slice(0, 10);
  const slug = (prospect?.name ?? "prospect")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return new NextResponse(await file.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="courrier-${slug}-${day}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
