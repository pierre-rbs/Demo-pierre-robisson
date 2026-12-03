import { redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { listGuidelines, listPostTypes, listPosts } from "@/lib/forneria/content";
import { getPlatformMeta } from "@/lib/forneria/platform-meta";
import { metaConfigured } from "@/lib/forneria/integrations/meta-login";
import { ContenuClient } from "@/components/forneria/dashboard/ContenuClient";

/** Planning éditorial Instagram de la plateforme — super admin uniquement
 * (le lien NAV est masqué pour les tenants, ce gate serveur fait foi). */
export default async function DashContenuPage() {
  if (!(await isPlatformAdmin())) redirect("/dashboard");
  const [posts, types, guidelines, meta] = await Promise.all([
    listPosts(),
    listPostTypes(),
    listGuidelines(),
    getPlatformMeta(),
  ]);
  return (
    <ContenuClient
      posts={posts}
      types={types}
      guidelines={guidelines}
      meta={meta}
      metaConfigured={metaConfigured()}
    />
  );
}
