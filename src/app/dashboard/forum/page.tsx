import { redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import {
  listCategories,
  listMembersForAdmin,
  listRecentPostsForAdmin,
  listReports,
  listTopicsForAdmin,
} from "@/lib/forneria/forum";
import { listOffersForAdmin } from "@/lib/forneria/forum-jobs";
import { seedStatus } from "@/lib/forneria/forum-store";
import { indexingConfigured } from "@/lib/forneria/integrations/google-indexing";
import { forumAiStatus, forumIndexCoverage, listFlaggedModeration, listRecentComptoirQuestions } from "@/lib/forneria/forum-ai";
import { ForumAdminClient } from "@/components/forneria/dashboard/forum/ForumAdminClient";

/** Forum des pizzaiolos (forneria.fr/forum) — super admin uniquement (le
 * lien NAV est masqué pour les tenants, ce gate serveur fait foi). Modération
 * des signalements, des messages et des sujets, membres, annonces d'emploi,
 * et les outils : sujets de départ, pont blog, parole de Forneria. */
export const dynamic = "force-dynamic";

export default async function DashForumPage() {
  if (!(await isPlatformAdmin())) redirect("/dashboard");
  const [reports, posts, topics, members, offers, categories, seed, coverage, flagged, questions] = await Promise.all([
    listReports("open"),
    listRecentPostsForAdmin(60),
    listTopicsForAdmin(60),
    listMembersForAdmin("", 60),
    listOffersForAdmin(60),
    listCategories(),
    seedStatus(),
    forumIndexCoverage(),
    listFlaggedModeration(40),
    listRecentComptoirQuestions(40),
  ]);
  return (
    <ForumAdminClient
      reports={reports}
      posts={posts}
      topics={topics}
      members={members}
      offers={offers}
      categories={categories}
      seed={seed}
      jobIndexing={indexingConfigured()}
      ai={{ status: forumAiStatus(), coverage, flagged, questions }}
    />
  );
}
