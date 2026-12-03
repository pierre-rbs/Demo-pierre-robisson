import type { Metadata } from "next";
import { FORUM_DESCRIPTION, FORUM_TITLE } from "@/lib/forneria/forum-content";
import { ForumShell } from "@/components/forneria/forum/ForumShell";

/**
 * Forneria — tout /forum passe par ce chrome : en-tête Forum · Emploi · Blog,
 * menu de session (îlot client), pied de page. Les métadonnées par défaut
 * sont celles du hub ; chaque page en dessous les précise.
 */
export const metadata: Metadata = {
  title: FORUM_TITLE,
  description: FORUM_DESCRIPTION,
  alternates: {
    canonical: "/forum",
    types: { "application/rss+xml": [{ url: "/forum/feed.xml", title: FORUM_TITLE }] },
  },
  openGraph: { title: FORUM_TITLE, description: FORUM_DESCRIPTION, url: "/forum" },
};

export default function ForumLayout({ children }: { children: React.ReactNode }) {
  return <ForumShell>{children}</ForumShell>;
}
