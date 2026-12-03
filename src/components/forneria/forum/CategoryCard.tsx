/**
 * Forneria — la carte d'une rubrique sur le hub : icône, nom, description,
 * et en pied le nombre de sujets, la fraîcheur et les trois derniers
 * participants. Toute la carte est le lien.
 */
import Link from "next/link";
import {
  Calculator,
  Coffee,
  Flame,
  GraduationCap,
  Hand,
  Megaphone,
  MessagesSquare,
  Newspaper,
  Package,
  Pizza,
  ScrollText,
  Smartphone,
  Store,
  Tag,
  Truck,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import type { ForumCategoryRow, MemberBrief } from "@/lib/forneria/forum";
import { FORUM_CATEGORY_ICONS, categoryPath, relativeDateFr } from "@/lib/forneria/forum-content";
import { MemberAvatar } from "./MemberAvatar";
import { plural } from "./format";

/** Les icônes nommées dans FORUM_CATEGORY_ICONS, résolues ici et nulle part
 *  ailleurs : forum-content.ts reste pur (sitemap, JSON-LD). */
const ICONS: Record<string, LucideIcon> = {
  Hand,
  Store,
  Truck,
  Wheat,
  Flame,
  Pizza,
  GraduationCap,
  Calculator,
  ScrollText,
  Smartphone,
  Megaphone,
  Package,
  Tag,
  Newspaper,
  Coffee,
};

export function CategoryIcon({ slug, size = 20 }: { slug: string; size?: number }) {
  const Icon = ICONS[FORUM_CATEGORY_ICONS[slug] ?? ""] ?? MessagesSquare;
  return <Icon size={size} aria-hidden />;
}

export function CategoryCard({
  category,
  members,
  now,
}: {
  category: ForumCategoryRow;
  members: MemberBrief[];
  now: Date;
}) {
  return (
    <Link
      href={categoryPath(category.slug)}
      className="forum-card forum-card-link"
      style={{ display: "flex", flexDirection: "column", gap: 10, padding: 18 }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span
          style={{
            width: 40,
            height: 40,
            borderRadius: "50%",
            background: "var(--cream-200)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--ink-800)",
            flex: "none",
          }}
        >
          <CategoryIcon slug={category.slug} />
        </span>
        <span className="forum-cat-name">{category.name}</span>
      </span>
      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, lineHeight: 1.5, color: "var(--stone-500)" }}>
        {category.description}
      </p>
      <span
        style={{
          marginTop: "auto",
          paddingTop: 12,
          borderTop: "1px solid var(--stone-100)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          fontFamily: "var(--font-text)",
          fontSize: 12.5,
          color: "var(--stone-500)",
        }}
      >
        <span>
          {category.topics_count === 0
            ? "Aucun sujet encore : ouvre le premier"
            : `${plural(category.topics_count, "sujet")}${category.last_post_at ? ` · dernier ${relativeDateFr(category.last_post_at, now)}` : ""}`}
        </span>
        {members.length > 0 && (
          <span style={{ display: "inline-flex", flex: "none" }} aria-hidden>
            {members.map((m, i) => (
              <MemberAvatar key={m.id} member={m} size={22} ring style={{ marginLeft: i === 0 ? 0 : -6 }} />
            ))}
          </span>
        )}
      </span>
    </Link>
  );
}
