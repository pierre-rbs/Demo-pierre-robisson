"use client";
/**
 * Forneria — l'écran d'administration du forum (super admin), en six onglets.
 *
 * « Signalements » est la file à traiter, « Messages récents » et « Sujets »
 * la modération à froid, « Membres » les bannissements, « Emploi » les
 * annonces à masquer, « Outils » ce qui fait vivre le forum sans migration :
 * les sujets de départ, le pont avec le blog, et la parole de Forneria.
 *
 * Toutes les écritures passent par actions/forum-admin (gate admin + service
 * role) ; ici on ne fait que rafraîchir la page après chaque geste.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ExternalLink, Lock, LockOpen, Pin, PinOff } from "lucide-react";
import { Badge, Button, Card, Checkbox, Input, Select, Tabs, Textarea } from "../../ui";
import { AdminBanner } from "../../AdminMark";
import { topicPath } from "@/lib/forneria/forum-content";
import { jobContractLabel, jobRoleLabel, offerPath } from "@/lib/forneria/forum-jobs-content";
import {
  banForumMember,
  hideJobOffer,
  installForumSeedTopics,
  moderateForumPost,
  moveForumTopic,
  postAsForneria,
  rebuildForumAiIndex,
  refreshForumSummary,
  reindexJobOffers,
  removeForumSummary,
  resolveForumReport,
  setForumTopicFlags,
  syncBlogForumTopics,
  unbanForumMember,
} from "@/lib/forneria/actions/forum-admin";
import type { AdminPostItem, ForumCategoryRow, ForumMemberRow, ReportItem, TopicListItem } from "@/lib/forneria/forum";
import type { JobOfferRow } from "@/lib/forneria/forum-jobs";
import type { FlaggedItem } from "@/lib/forneria/forum-ai";

type AdminOffer = JobOfferRow & { member: { username: string; is_banned: boolean } | null };

type Props = {
  reports: ReportItem[];
  posts: AdminPostItem[];
  topics: TopicListItem[];
  members: ForumMemberRow[];
  offers: AdminOffer[];
  categories: ForumCategoryRow[];
  seed: { total: number; installed: number };
  /** GOOGLE_INDEXING_CREDENTIALS posé sur ce déploiement. */
  jobIndexing: boolean;
  ai: AiOverview;
};

export type AiOverview = {
  status: { embeddings: boolean; claude: boolean };
  coverage: { topics: number; topicsIndexed: number; blog: number; blogIndexed: number };
  flagged: FlaggedItem[];
  questions: { query: string; sufficient: boolean | null; created_at: string }[];
};

type ActionResult = { ok: boolean; error?: string };

/* ------------------------------------------------------------- Styles */

const h2Style: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  fontSize: 24,
  color: "var(--ink-900)",
};

const cardTitleStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  fontSize: 18,
  color: "var(--ink-900)",
};

const introStyle: React.CSSProperties = {
  margin: "4px 0 0",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  color: "var(--text-muted)",
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "10px 12px",
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  fontSize: 11.5,
  fontWeight: 600,
  color: "var(--text-muted)",
  borderBottom: "1px solid var(--border-hair)",
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "10px 12px",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  color: "var(--ink-800)",
  borderBottom: "1px solid var(--border-hair)",
  verticalAlign: "top",
};

const mutedStyle: React.CSSProperties = { color: "var(--text-muted)", fontSize: 12.5 };

const excerptStyle: React.CSSProperties = {
  margin: 0,
  padding: "10px 14px",
  borderLeft: "3px solid var(--border-strong)",
  background: "var(--cream-100)",
  borderRadius: "var(--radius-xs)",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  lineHeight: 1.5,
  color: "var(--ink-800)",
  whiteSpace: "pre-wrap",
};

const actionsRowStyle: React.CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };

const externalLinkStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  fontFamily: "var(--font-text)",
  fontSize: 13,
  color: "var(--tomato-600)",
  textDecoration: "underline",
  textUnderlineOffset: 2,
};

/* ------------------------------------------------------------- Helpers */

const REASON_LABEL: Record<string, string> = {
  spam: "Spam ou publicité",
  abuse: "Insulte ou harcèlement",
  offtopic: "Hors sujet",
  other: "Autre",
};

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

function excerpt(text: string, max = 200): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

function StatusBadge({ status }: { status: string }) {
  if (status === "visible") return <Badge tone="basil">Visible</Badge>;
  if (status === "hidden") return <Badge tone="amber">Masqué</Badge>;
  if (status === "deleted") return <Badge tone="tomato">Supprimé</Badge>;
  return <Badge>{status}</Badge>;
}

function OfferStatusBadge({ status }: { status: string }) {
  if (status === "open") return <Badge tone="basil">Ouverte</Badge>;
  if (status === "filled") return <Badge>Pourvue</Badge>;
  if (status === "expired") return <Badge>Expirée</Badge>;
  if (status === "hidden") return <Badge tone="amber">Masquée</Badge>;
  return <Badge>{status}</Badge>;
}

function ForumLink({ href, label = "Voir sur le forum" }: { href: string; label?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" style={externalLinkStyle}>
      {label} <ExternalLink size={12} />
    </a>
  );
}

/** Texte brut → paragraphes ; du HTML (une balise détectée) passe tel quel. */
function toForumHtml(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  if (/<[a-z][^>]*>/i.test(text)) return text;
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split(/\n\s*\n/)
    .map((para) => `<p>${escape(para.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Un geste = une action serveur, un toast, un refresh. */
function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = React.useCallback(
    async (fn: () => Promise<ActionResult>, success?: string): Promise<boolean> => {
      setBusy(true);
      try {
        const res = await fn();
        if (!res.ok) {
          toast.error(res.error || "Une erreur est survenue.");
          return false;
        }
        if (success) toast.success(success);
        router.refresh();
        return true;
      } finally {
        setBusy(false);
      }
    },
    [router],
  );
  return { run, busy };
}

/* ------------------------------------------------------------- Écran */

const TABS_BASE = [
  { value: "messages", label: "Messages récents" },
  { value: "sujets", label: "Sujets" },
  { value: "membres", label: "Membres" },
  { value: "emploi", label: "Emploi" },
  { value: "ia", label: "IA" },
  { value: "outils", label: "Outils" },
];

export function ForumAdminClient({ reports, posts, topics, members, offers, categories, seed, jobIndexing, ai }: Props) {
  const [tab, setTab] = React.useState("signalements");
  const tabs = React.useMemo(
    () => [{ value: "signalements", label: `Signalements (${reports.length})` }, ...TABS_BASE],
    [reports.length],
  );

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <h2 style={h2Style}>Forum</h2>
        <p style={introStyle}>Le forum des pizzaiolos sur forneria.fr/forum — la modération, les membres, l&apos;emploi et les outils.</p>
      </div>
      <AdminBanner>
        Modération et outils du forum public — chaque geste ici est visible par tous les pizzaiolos, les messages masqués ou supprimés
        gardent une note de modération.
      </AdminBanner>
      <Tabs items={tabs} value={tab} onChange={setTab} style={{ marginBottom: 22 }} />
      {tab === "signalements" && <ReportsTab reports={reports} />}
      {tab === "messages" && <PostsTab posts={posts} />}
      {tab === "sujets" && <TopicsTab topics={topics} categories={categories} />}
      {tab === "membres" && <MembersTab members={members} />}
      {tab === "emploi" && <OffersTab offers={offers} indexing={jobIndexing} />}
      {tab === "ia" && <AiTab ai={ai} />}
      {tab === "outils" && <ToolsTab seed={seed} topics={topics} categories={categories} />}
    </div>
  );
}

/* ------------------------------------------------------------- Bannir */

function BanForm({ memberId, username, onDone }: { memberId: string; username: string; onDone: () => void }) {
  const { run, busy } = useRun();
  const [reason, setReason] = React.useState("");
  const [hidePosts, setHidePosts] = React.useState(true);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", background: "var(--cream-100)" }}>
      <Input
        label={`Bannir @${username} — motif`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Ce que le membre lira (spam, insultes…)"
        maxLength={200}
      />
      <Checkbox label="Masquer aussi tous ses messages" checked={hidePosts} onChange={(e) => setHidePosts(e.target.checked)} />
      <div style={actionsRowStyle}>
        <Button
          size="sm"
          loading={busy}
          disabled={!reason.trim()}
          onClick={async () => {
            if (await run(() => banForumMember(memberId, reason.trim(), hidePosts), `@${username} banni.`)) onDone();
          }}
        >
          Confirmer le bannissement
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone} disabled={busy}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- Signalements */

function ReportsTab({ reports }: { reports: ReportItem[] }) {
  if (!reports.length) {
    return (
      <Card padding="lg">
        <p style={{ ...introStyle, margin: 0 }}>Aucun signalement ouvert — le forum est calme.</p>
      </Card>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {reports.map((r) => (
        <ReportCard key={r.id} report={r} />
      ))}
    </div>
  );
}

function ReportCard({ report }: { report: ReportItem }) {
  const { run, busy } = useRun();
  const [banning, setBanning] = React.useState(false);
  const post = report.post;
  const author = post?.author ?? null;
  const topic = post?.topic ?? null;
  const href = post && topic && topic.category ? topicPath(topic.category.slug, topic.slug, undefined, post.id) : null;

  return (
    <Card padding="md">
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
          <Badge tone="tomato">{REASON_LABEL[report.reason] ?? report.reason}</Badge>
          <span>
            Signalé par <strong>@{report.reporter?.username ?? "inconnu"}</strong>
          </span>
          <span style={mutedStyle}>{fmtDateTime(report.created_at)}</span>
        </div>
        {report.note && (
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, fontStyle: "italic", color: "var(--ink-700)" }}>
            « {report.note} »
          </p>
        )}
        {post ? (
          <>
            <blockquote style={excerptStyle}>{excerpt(post.body_text, 400)}</blockquote>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
              <span>
                Auteur : <strong>@{author?.username ?? "inconnu"}</strong>
              </span>
              {author?.is_banned && <Badge tone="tomato">Banni</Badge>}
              <StatusBadge status={post.status} />
              {topic && <span style={mutedStyle}>dans « {topic.title} »</span>}
              {href && <ForumLink href={href} />}
            </div>
          </>
        ) : (
          <p style={{ ...introStyle, margin: 0 }}>Le message signalé n&apos;existe plus.</p>
        )}
        <div style={actionsRowStyle}>
          {post && post.status === "visible" && (
            <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => moderateForumPost(post.id, "hidden", `Signalement : ${report.reason}`), "Message masqué.")}>
              Masquer le message
            </Button>
          )}
          {post && post.status !== "deleted" && (
            <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => moderateForumPost(post.id, "deleted", `Signalement : ${report.reason}`), "Message supprimé.")}>
              Supprimer
            </Button>
          )}
          <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => resolveForumReport(report.id, "dismissed"), "Signalement ignoré.")}>
            Ignorer le signalement
          </Button>
          <Button size="sm" variant="olive" loading={busy} onClick={() => run(() => resolveForumReport(report.id, "resolved"), "Signalement traité.")}>
            Traité
          </Button>
          {author && !author.is_banned && !banning && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setBanning(true)}>
              Bannir l&apos;auteur
            </Button>
          )}
        </div>
        {banning && author && <BanForm memberId={author.id} username={author.username} onDone={() => setBanning(false)} />}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------- Messages récents */

function PostsTab({ posts }: { posts: AdminPostItem[] }) {
  const { run, busy } = useRun();
  if (!posts.length) {
    return (
      <Card padding="lg">
        <p style={{ ...introStyle, margin: 0 }}>Aucun message pour l&apos;instant.</p>
      </Card>
    );
  }
  return (
    <Card padding="none" style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={thStyle}>Date</th>
            <th style={thStyle}>Auteur</th>
            <th style={thStyle}>Sujet</th>
            <th style={thStyle}>Extrait</th>
            <th style={thStyle}>Statut</th>
            <th style={thStyle}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {posts.map((p) => {
            const href = p.topic && p.topic.category ? topicPath(p.topic.category.slug, p.topic.slug, undefined, p.id) : null;
            return (
              <tr key={p.id}>
                <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{fmtDateTime(p.created_at)}</td>
                <td style={tdStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>@{p.author?.username ?? "inconnu"}</span>
                    {p.author?.is_staff && <Badge>Staff</Badge>}
                    {p.author?.is_banned && <Badge tone="tomato">Banni</Badge>}
                  </div>
                </td>
                <td style={{ ...tdStyle, maxWidth: 240 }}>
                  <div>{p.topic?.title ?? "—"}</div>
                  <div style={mutedStyle}>
                    {p.position === 0 ? "ouverture" : `réponse #${p.position}`}
                    {p.topic?.category ? ` · ${p.topic.category.name}` : ""}
                  </div>
                  {href && <ForumLink href={href} label="Voir" />}
                </td>
                <td style={{ ...tdStyle, maxWidth: 360 }}>{excerpt(p.body_text)}</td>
                <td style={tdStyle}>
                  <StatusBadge status={p.status} />
                </td>
                <td style={tdStyle}>
                  <div style={actionsRowStyle}>
                    {p.status !== "hidden" && p.status !== "deleted" && (
                      <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => moderateForumPost(p.id, "hidden"), "Message masqué.")}>
                        Masquer
                      </Button>
                    )}
                    {p.status !== "visible" && (
                      <Button size="sm" variant="olive" loading={busy} onClick={() => run(() => moderateForumPost(p.id, "visible"), "Message rétabli.")}>
                        Rétablir
                      </Button>
                    )}
                    {p.status !== "deleted" && (
                      <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => moderateForumPost(p.id, "deleted"), "Message supprimé.")}>
                        Supprimer
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/* ------------------------------------------------------------- Sujets */

function TopicsTab({ topics, categories }: { topics: TopicListItem[]; categories: ForumCategoryRow[] }) {
  const { run, busy } = useRun();
  if (!topics.length) {
    return (
      <Card padding="lg">
        <p style={{ ...introStyle, margin: 0 }}>Aucun sujet pour l&apos;instant — l&apos;onglet Outils installe les sujets de départ.</p>
      </Card>
    );
  }
  return (
    <Card padding="none" style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={thStyle}>Sujet</th>
            <th style={thStyle}>Auteur</th>
            <th style={thStyle}>Réponses</th>
            <th style={thStyle}>Dernier message</th>
            <th style={thStyle}>Statut</th>
            <th style={thStyle}>Rubrique</th>
            <th style={thStyle}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {topics.map((t) => {
            const href = t.category ? topicPath(t.category.slug, t.slug) : null;
            return (
              <tr key={t.id}>
                <td style={{ ...tdStyle, maxWidth: 320 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>{t.title}</span>
                    {t.is_pinned && <Badge tone="amber">Épinglé</Badge>}
                    {t.is_locked && <Badge>Verrouillé</Badge>}
                    {t.blog_post_id && <Badge tone="basil">Blog</Badge>}
                  </div>
                  {href && <ForumLink href={href} label="Voir" />}
                </td>
                <td style={tdStyle}>@{t.author?.username ?? "inconnu"}</td>
                <td style={tdStyle}>{t.replies_count}</td>
                <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{t.last_post_at ? fmtDateTime(t.last_post_at) : "—"}</td>
                <td style={tdStyle}>
                  <StatusBadge status={t.status} />
                </td>
                <td style={tdStyle}>
                  <Select
                    aria-label="Déplacer le sujet"
                    value={t.category_id}
                    disabled={busy}
                    onChange={(e) => {
                      const categoryId = e.target.value;
                      if (categoryId && categoryId !== t.category_id) void run(() => moveForumTopic(t.id, categoryId), "Sujet déplacé.");
                    }}
                    style={{ minWidth: 170 }}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </td>
                <td style={tdStyle}>
                  <div style={actionsRowStyle}>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busy}
                      iconLeft={t.is_pinned ? <PinOff size={14} /> : <Pin size={14} />}
                      onClick={() => run(() => setForumTopicFlags(t.id, { pinned: !t.is_pinned }), t.is_pinned ? "Sujet désépinglé." : "Sujet épinglé.")}
                    >
                      {t.is_pinned ? "Désépingler" : "Épingler"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busy}
                      iconLeft={t.is_locked ? <LockOpen size={14} /> : <Lock size={14} />}
                      onClick={() => run(() => setForumTopicFlags(t.id, { locked: !t.is_locked }), t.is_locked ? "Sujet déverrouillé." : "Sujet verrouillé.")}
                    >
                      {t.is_locked ? "Déverrouiller" : "Verrouiller"}
                    </Button>
                    {t.status === "visible" && t.replies_count >= 8 && (
                      <>
                        <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => refreshForumSummary(t.id), "Synthèse refaite.")}>
                          Refaire la synthèse
                        </Button>
                        <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => removeForumSummary(t.id), "Synthèse retirée.")}>
                          Retirer la synthèse
                        </Button>
                      </>
                    )}
                    {t.status === "visible" ? (
                      <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => setForumTopicFlags(t.id, { status: "hidden" }), "Sujet masqué.")}>
                        Masquer
                      </Button>
                    ) : (
                      <Button size="sm" variant="olive" loading={busy} onClick={() => run(() => setForumTopicFlags(t.id, { status: "visible" }), "Sujet rétabli.")}>
                        Rétablir
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/* ------------------------------------------------------------- Membres */

function MembersTab({ members }: { members: ForumMemberRow[] }) {
  const { run, busy } = useRun();
  const [query, setQuery] = React.useState("");
  const [banning, setBanning] = React.useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? members.filter(
        (m) =>
          m.username.toLowerCase().includes(needle) ||
          m.display_name.toLowerCase().includes(needle) ||
          m.pizzeria_name.toLowerCase().includes(needle) ||
          m.city.toLowerCase().includes(needle),
      )
    : members;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Input
        placeholder="Chercher un pseudo, un nom, une pizzeria, une ville…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        containerStyle={{ maxWidth: 420 }}
      />
      <Card padding="none" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={thStyle}>Membre</th>
              <th style={thStyle}>Inscrit</th>
              <th style={thStyle}>Sujets / messages</th>
              <th style={thStyle}>État</th>
              <th style={thStyle}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td style={tdStyle} colSpan={5}>
                  Aucun membre ne correspond.
                </td>
              </tr>
            )}
            {shown.map((m) => (
              <React.Fragment key={m.id}>
                <tr>
                  <td style={tdStyle}>
                    <div>
                      <strong>{m.display_name}</strong> <span style={mutedStyle}>@{m.username}</span>
                    </div>
                    {(m.pizzeria_name || m.city) && (
                      <div style={mutedStyle}>{[m.pizzeria_name, m.city].filter(Boolean).join(" · ")}</div>
                    )}
                  </td>
                  <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{fmtDate(m.created_at)}</td>
                  <td style={tdStyle}>
                    {m.topics_count} / {m.posts_count}
                  </td>
                  <td style={tdStyle}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {m.is_staff && <Badge>Staff</Badge>}
                      {m.is_banned && <Badge tone="tomato">Banni</Badge>}
                      {!m.user_id && !m.is_staff && <Badge tone="amber">Sans compte</Badge>}
                    </div>
                  </td>
                  <td style={tdStyle}>
                    {m.is_banned ? (
                      <Button size="sm" variant="olive" loading={busy} onClick={() => run(() => unbanForumMember(m.id), `@${m.username} réintégré.`)}>
                        Lever le bannissement
                      </Button>
                    ) : (
                      !m.is_staff &&
                      banning !== m.id && (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setBanning(m.id)}>
                          Bannir
                        </Button>
                      )
                    )}
                  </td>
                </tr>
                {banning === m.id && (
                  <tr>
                    <td style={tdStyle} colSpan={5}>
                      <BanForm memberId={m.id} username={m.username} onDone={() => setBanning(null)} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------- Emploi */

function IndexingCard({ configured, openCount }: { configured: boolean; openCount: number }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const resend = async () => {
    setBusy(true);
    try {
      const res = await reindexJobOffers();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.failed) toast.error(`${res.sent} envoyée(s), ${res.failed} refusée(s) : ${res.errors[0] ?? ""}`);
      else toast.success(res.sent ? `${res.sent} offre(s) signalée(s) à Google.` : "Aucune offre ouverte à signaler.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card padding="md" style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 360px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <strong style={{ fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)" }}>Indexation Google des offres</strong>
            {configured ? <Badge tone="basil">Branchée</Badge> : <Badge tone="neutral">Non configurée</Badge>}
          </div>
          <p style={{ ...mutedStyle, margin: 0 }}>
            {configured
              ? "Chaque publication, modification, fermeture ou masquage d'offre est signalé à Google (API Indexing) : l'encart emploi se met à jour en quelques minutes au lieu de quelques jours."
              : "Sans GOOGLE_INDEXING_CREDENTIALS, Google découvre les offres par le sitemap, en quelques jours. La mise en place est décrite dans .env.example."}
          </p>
        </div>
        {configured && (
          <Button size="sm" variant="outline" loading={busy} disabled={!openCount} onClick={resend}>
            Renvoyer les {openCount} offre(s) ouverte(s)
          </Button>
        )}
      </div>
    </Card>
  );
}

function OffersTab({ offers, indexing }: { offers: AdminOffer[]; indexing: boolean }) {
  const { run, busy } = useRun();
  const openCount = offers.filter((o) => o.status === "open" && o.valid_through >= new Date().toISOString()).length;
  if (!offers.length) {
    return (
      <>
        <IndexingCard configured={indexing} openCount={0} />
        <Card padding="lg">
          <p style={{ ...introStyle, margin: 0 }}>Aucune annonce publiée pour l&apos;instant.</p>
        </Card>
      </>
    );
  }
  return (
    <>
    <IndexingCard configured={indexing} openCount={openCount} />
    <Card padding="none" style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={thStyle}>Annonce</th>
            <th style={thStyle}>Pizzeria</th>
            <th style={thStyle}>Ville</th>
            <th style={thStyle}>Statut</th>
            <th style={thStyle}>Candidatures</th>
            <th style={thStyle}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {offers.map((o) => (
            <tr key={o.id}>
              <td style={{ ...tdStyle, maxWidth: 320 }}>
                <div>{o.title}</div>
                <div style={mutedStyle}>
                  {jobRoleLabel(o.role)} · {jobContractLabel(o.contract)} · publiée le {fmtDate(o.published_at)}
                </div>
                <ForumLink href={offerPath(o.slug)} label="Voir" />
              </td>
              <td style={tdStyle}>
                <div>{o.pizzeria_name}</div>
                <div style={{ ...mutedStyle, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  @{o.member?.username ?? "inconnu"}
                  {o.member?.is_banned && <Badge tone="tomato">Banni</Badge>}
                </div>
              </td>
              <td style={tdStyle}>
                {o.city} <span style={mutedStyle}>({o.postal_code})</span>
              </td>
              <td style={tdStyle}>
                <OfferStatusBadge status={o.status} />
              </td>
              <td style={tdStyle}>{o.applications_count}</td>
              <td style={tdStyle}>
                {o.status === "hidden" ? (
                  <Button size="sm" variant="olive" loading={busy} onClick={() => run(() => hideJobOffer(o.id, false), "Annonce rétablie.")}>
                    Rétablir
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => hideJobOffer(o.id, true), "Annonce masquée.")}>
                    Masquer
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
    </>
  );
}

/* ------------------------------------------------------------- IA */

const VERDICT_LABEL: Record<string, { label: string; tone: "tomato" | "amber" | "neutral" }> = {
  spam: { label: "Spam", tone: "tomato" },
  suspect: { label: "À vérifier", tone: "amber" },
};
const ACTION_LABEL: Record<string, string> = { hidden: "masqué automatiquement", reported: "signalé", none: "aucune action" };

function AiTab({ ai }: { ai: AiOverview }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const rebuild = async () => {
    setBusy(true);
    try {
      const res = await rebuildForumAiIndex();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const failed = res.topics.failed + res.blog.failed;
      const indexed = res.topics.indexed + res.blog.indexed;
      if (failed) toast.error(`${indexed} indexé(s), ${failed} en échec : vérifie OPENAI_QWORO_API_KEY.`);
      else toast.success(indexed ? `${indexed} document(s) indexé(s), le reste était à jour.` : "Tout était déjà à jour.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  const { coverage, status } = ai;
  const unanswered = ai.questions.filter((q) => q.sufficient === false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card padding="md">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 380px", minWidth: 0 }}>
            <strong style={cardTitleStyle}>L&apos;IA du forum</strong>
            <p style={{ ...mutedStyle, margin: "6px 0 10px" }}>
              Elle oriente vers les réponses des pizzaiolos, elle ne répond jamais à leur place : anti-doublon à l&apos;ouverture d&apos;un sujet, sujets et articles similaires, synthèse des fils de 8 réponses et plus, « Demande au comptoir » dans la recherche, modération de chaque message et de chaque offre.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <Badge tone={status.embeddings ? "basil" : "neutral"}>Recherche par le sens {status.embeddings ? "active" : "inactive"}</Badge>
              <Badge tone={status.claude ? "basil" : "neutral"}>Synthèse, comptoir et modération {status.claude ? "actifs" : "inactifs"}</Badge>
              <span style={mutedStyle}>
                Index : {coverage.topicsIndexed}/{coverage.topics} sujets · {coverage.blogIndexed}/{coverage.blog} articles
              </span>
            </div>
          </div>
          <Button size="sm" variant="outline" loading={busy} disabled={!status.embeddings} onClick={rebuild}>
            Réindexer le forum et le blog
          </Button>
        </div>
      </Card>

      <Card padding="md">
        <strong style={cardTitleStyle}>Modération automatique</strong>
        {ai.flagged.length === 0 ? (
          <p style={{ ...mutedStyle, margin: "8px 0 0" }}>Rien à signaler : aucun message ni aucune offre classés douteux.</p>
        ) : (
          <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
            {ai.flagged.map((f) => {
              const v = VERDICT_LABEL[f.verdict] ?? { label: f.verdict, tone: "neutral" as const };
              return (
                <li key={`${f.kind}:${f.refId}`} style={{ display: "flex", flexDirection: "column", gap: 4, paddingBottom: 10, borderBottom: "1px solid var(--border-hair)" }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <Badge tone={v.tone}>{v.label}</Badge>
                    <span style={mutedStyle}>
                      {f.kind === "post" ? "Message" : "Offre"} · {ACTION_LABEL[f.action] ?? f.action} · {fmtDate(f.createdAt)}
                    </span>
                    {f.href && <ForumLink href={f.href} label="Voir" />}
                  </div>
                  <span style={{ fontSize: 14, color: "var(--ink-800)" }}>{f.label}</span>
                  <span style={mutedStyle}>{f.reason}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p style={{ ...mutedStyle, margin: "10px 0 0" }}>
          Un message masqué à tort se rétablit depuis « Messages récents » ; une offre, depuis « Emploi ». Les messages signalés sont aussi dans « Signalements ».
        </p>
      </Card>

      <Card padding="md">
        <strong style={cardTitleStyle}>Ce que les pizzaiolos demandent au comptoir</strong>
        <p style={{ ...mutedStyle, margin: "6px 0 10px" }}>
          {unanswered.length
            ? `${unanswered.length} question(s) sans réponse sur le forum : autant d'idées de sujets à lancer ou d'articles à écrire.`
            : "Les dernières questions tapées dans la recherche."}
        </p>
        {ai.questions.length === 0 ? (
          <p style={{ ...mutedStyle, margin: 0 }}>Aucune question pour l&apos;instant.</p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            {ai.questions.map((q, i) => (
              <li key={i} style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", fontSize: 14 }}>
                {q.sufficient === false ? <Badge tone="amber">Sans réponse</Badge> : q.sufficient ? <Badge tone="basil">Répondu</Badge> : <Badge tone="neutral">—</Badge>}
                <span style={{ color: "var(--ink-800)" }}>{q.query}</span>
                <span style={mutedStyle}>{fmtDate(q.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------- Outils */

function ErrorList({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>
      {errors.map((e, i) => (
        <li key={i}>{e}</li>
      ))}
    </ul>
  );
}

function ToolsTab({ seed, topics, categories }: { seed: { total: number; installed: number }; topics: TopicListItem[]; categories: ForumCategoryRow[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <SeedCard seed={seed} />
      <BlogSyncCard />
      <PostAsForneriaCard topics={topics} categories={categories} />
    </div>
  );
}

function SeedCard({ seed }: { seed: { total: number; installed: number } }) {
  const { run, busy } = useRun();
  const [errors, setErrors] = React.useState<string[]>([]);
  const missing = Math.max(0, seed.total - seed.installed);
  return (
    <Card padding="md">
      <h3 style={cardTitleStyle}>Sujets de départ</h3>
      <p style={introStyle}>
        Sujets de départ : {seed.installed}/{seed.total} installés. Les textes vivent dans le dépôt (forum-seed.ts) ; l&apos;installation est
        idempotente par slug et ne touche jamais un sujet déjà en base.
      </p>
      <div style={{ ...actionsRowStyle, marginTop: 14 }}>
        <Button
          size="sm"
          loading={busy}
          disabled={seed.total === 0 || missing === 0}
          onClick={() =>
            run(async () => {
              const res = await installForumSeedTopics();
              if (!res.ok) return res;
              setErrors(res.errors);
              toast.success(`${res.inserted} sujet(s) installé(s), ${res.skipped} déjà présent(s).`);
              return { ok: true };
            })
          }
        >
          Installer les sujets manquants{missing > 0 ? ` (${missing})` : ""}
        </Button>
        {seed.total === 0 && <span style={{ ...introStyle, margin: 0 }}>Aucun sujet de départ défini dans le code.</span>}
      </div>
      <ErrorList errors={errors} />
    </Card>
  );
}

function BlogSyncCard() {
  const { run, busy } = useRun();
  const [errors, setErrors] = React.useState<string[]>([]);
  return (
    <Card padding="md">
      <h3 style={cardTitleStyle}>Pont avec le blog</h3>
      <p style={introStyle}>
        Chaque article publié a son fil « Le blog en discussion ». Les nouveaux articles le reçoivent seuls ; ce bouton rattrape ceux
        publiés avant le forum.
      </p>
      <div style={{ ...actionsRowStyle, marginTop: 14 }}>
        <Button
          size="sm"
          variant="outline"
          loading={busy}
          onClick={() =>
            run(async () => {
              const res = await syncBlogForumTopics();
              if (!res.ok) return res;
              setErrors(res.errors);
              toast.success(`${res.created} fil(s) créé(s), ${res.existing} déjà lié(s).`);
              return { ok: true };
            })
          }
        >
          Synchroniser les articles du blog
        </Button>
      </div>
      <ErrorList errors={errors} />
    </Card>
  );
}

function PostAsForneriaCard({ topics, categories }: { topics: TopicListItem[]; categories: ForumCategoryRow[] }) {
  const { run, busy } = useRun();
  const [mode, setMode] = React.useState<"existing" | "new">("existing");
  const [topicId, setTopicId] = React.useState("");
  const [manualTopicId, setManualTopicId] = React.useState("");
  const [categoryId, setCategoryId] = React.useState(categories[0]?.id ?? "");
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [lastPath, setLastPath] = React.useState<string | null>(null);

  const targetTopicId = manualTopicId.trim() || topicId;
  const html = toForumHtml(body);
  const canSubmit = !!html && (mode === "existing" ? !!targetTopicId : !!categoryId && title.trim().length >= 3);

  const submit = () =>
    run(async () => {
      const target = mode === "existing" ? { topicId: targetTopicId } : { categoryId, title: title.trim() };
      const res = await postAsForneria(target, html);
      if (!res.ok) return res;
      setLastPath(res.path);
      setBody("");
      if (mode === "new") setTitle("");
      toast.success(mode === "existing" ? "Réponse publiée au nom de Forneria." : "Sujet publié au nom de Forneria.");
      return { ok: true };
    });

  return (
    <Card padding="md">
      <h3 style={cardTitleStyle}>Poster en tant que Forneria</h3>
      <p style={introStyle}>
        Une réponse dans un sujet existant, ou un nouveau sujet dans une rubrique. Du texte brut est mis en paragraphes ; du HTML (p,
        strong, em, ul/ol/li, blockquote, a) passe tel quel.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 16, maxWidth: 720 }}>
        <Select label="Cible" value={mode} onChange={(e) => setMode(e.target.value as "existing" | "new")}>
          <option value="existing">Répondre dans un sujet existant</option>
          <option value="new">Ouvrir un nouveau sujet</option>
        </Select>
        {mode === "existing" ? (
          <>
            <Select label="Sujet" value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">— choisir parmi les sujets récents —</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                  {t.category ? ` (${t.category.name})` : ""}
                </option>
              ))}
            </Select>
            <Input
              label="Ou identifiant du sujet"
              hint="Si le sujet n'est pas dans la liste : son id (uuid)."
              value={manualTopicId}
              onChange={(e) => setManualTopicId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
            />
          </>
        ) : (
          <>
            <Select label="Rubrique" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Input label="Titre du sujet" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="Une question claire, comme un pizzaiolo la poserait" />
          </>
        )}
        <Textarea label="Message" rows={8} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Texte brut ou HTML…" />
        <div style={actionsRowStyle}>
          <Button size="sm" loading={busy} disabled={!canSubmit} onClick={submit}>
            Publier au nom de Forneria
          </Button>
          {lastPath && <ForumLink href={lastPath} label="Voir le message publié" />}
        </div>
      </div>
    </Card>
  );
}
