import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";
import { getMemberByUserId, listCategories } from "@/lib/forneria/forum";
import { Breadcrumbs } from "@/components/forneria/forum/Breadcrumbs";
import { TopicForm } from "@/components/forneria/forum/TopicForm";

/**
 * Forneria — ouvrir un sujet. Page dynamique (elle lit la session) : sans
 * compte → connexion, sans pseudo → bienvenue, et on revient ici ensuite.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Nouveau sujet",
  robots: { index: false, follow: false },
};

export default async function ForumNewTopicPage({ searchParams }: { searchParams: Promise<{ categorie?: string; titre?: string }> }) {
  const { categorie, titre } = await searchParams;
  const params = new URLSearchParams();
  if (categorie) params.set("categorie", categorie);
  if (titre) params.set("titre", titre.slice(0, 160));
  const here = `/forum/nouveau${params.size ? `?${params.toString()}` : ""}`;
  const user = await getSessionUser();
  if (!user) redirect(`/forum/connexion?redirectTo=${encodeURIComponent(here)}`);
  const member = await getMemberByUserId(user.id);
  if (!member) redirect(`/forum/bienvenue?next=${encodeURIComponent(here)}`);

  const categories = (await listCategories()).filter((c) => !c.is_locked).map((c) => ({ slug: c.slug, name: c.name }));

  return (
    <div className="forum-wrap forum-wrap--narrow" style={{ paddingTop: 28 }}>
      <Breadcrumbs items={[{ name: "Forum", href: "/forum" }, { name: "Nouveau sujet" }]} />
      <h1 className="forum-topic-title" style={{ marginBottom: 8 }}>
        Poser une question au comptoir
      </h1>
      <p className="forum-lead" style={{ marginBottom: 24, fontSize: 15 }}>
        Un sujet = une question. Dis ce que tu as déjà essayé, ton four, ta farine, ton protocole : on te répondra plus juste.
      </p>
      {member.is_banned ? (
        <div className="forum-nudge">
          <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)" }}>Ce compte ne peut plus publier sur le forum.</p>
        </div>
      ) : (
        <div className="forum-card" style={{ padding: 22 }}>
          <TopicForm categories={categories} preselected={categorie} initialTitle={titre ?? ""} />
        </div>
      )}
    </div>
  );
}
