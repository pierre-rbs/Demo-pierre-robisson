"use client";
/**
 * Forneria — l'écran du blog plateforme, en deux onglets.
 *
 * « Articles » est la liste historique. « Règles » est la doctrine du blog —
 * à qui l'on parle, la forme d'un article, les cibles SEO chiffrées et les
 * règles rouges. Elle a quitté la tête de l'admin pour la table
 * blog_guideline le jour où le serveur MCP s'est mis à écrire des articles :
 * blog_doctrine la lit avant chaque rédaction, cet onglet l'édite.
 *
 * Calqué sur l'onglet « Règles » de ContenuClient — mêmes gestes, même
 * éditeur, même auto-save en quittant le champ.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button, Card, IconButton, Input, Tabs } from "../../ui";
import { RichTextEditor } from "../RichTextEditor";
import { BlogAdminList } from "./BlogAdminList";
import { plainToRichHtml, richTextIsEmpty } from "@/lib/forneria/rich-text";
import { BLOG_GUIDELINE_SECTIONS, type BlogGuidelineSection } from "@/lib/forneria/blog-content";
import { deleteBlogGuideline, reorderBlogGuidelines, upsertBlogGuideline } from "@/lib/forneria/actions/blog";
import type { BlogGuidelineRow, BlogPostRow } from "@/lib/forneria/blog";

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

const errorStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-text)",
  fontSize: 13,
  color: "var(--tomato-600)",
};

const TABS = [
  { value: "articles", label: "Articles" },
  { value: "regles", label: "Règles" },
];

export function BlogClient({ posts, guidelines }: { posts: BlogPostRow[]; guidelines: BlogGuidelineRow[] }) {
  const [tab, setTab] = React.useState("articles");

  return (
    <div>
      <Tabs items={TABS} value={tab} onChange={setTab} style={{ marginBottom: 22 }} />
      {tab === "articles" && <BlogAdminList posts={posts} />}
      {tab === "regles" && <ReglesTab guidelines={guidelines} />}
    </div>
  );
}

function ReglesTab({ guidelines }: { guidelines: BlogGuidelineRow[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
      <p style={{ ...introStyle, margin: 0, maxWidth: 620 }}>
        Ce que Claude lit avant d&apos;écrire un article, depuis le dashboard comme depuis Claude Desktop.
        Une règle changée ici s&apos;applique au prochain article, sans redéploiement.
      </p>
      {BLOG_GUIDELINE_SECTIONS.map((section) => (
        <GuidelineSectionBlock
          key={section.value}
          section={section.value}
          title={section.label}
          items={guidelines.filter((g) => g.section === section.value).sort((a, b) => a.position - b.position)}
        />
      ))}
    </div>
  );
}

function GuidelineSectionBlock({
  section,
  title,
  items,
}: {
  section: BlogGuidelineSection;
  title: string;
  items: BlogGuidelineRow[];
}) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const red = section === "regle_rouge";

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    const res = await fn();
    if (!res.ok) {
      setError(res.error ?? "Une erreur est survenue.");
      return;
    }
    router.refresh();
  };

  const move = (id: string, delta: number) => {
    const ids = items.map((g) => g.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run(() => reorderBlogGuidelines(ids));
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={cardTitleStyle}>{title}</h3>
          {red && <p style={introStyle}>Ce qu&apos;on ne publie pas, et pourquoi.</p>}
        </div>
        <Button variant="outline" size="sm" iconLeft={<Plus size={14} />} onClick={() => setAdding(true)}>
          Ajouter
        </Button>
      </div>

      {error && <p style={{ ...errorStyle, margin: "0 0 10px" }}>{error}</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {items.map((g, i) => (
          <GuidelineCard
            key={g.id}
            guideline={g}
            index={i + 1}
            red={red}
            first={i === 0}
            last={i === items.length - 1}
            onMove={(delta) => move(g.id, delta)}
            onChanged={() => router.refresh()}
          />
        ))}
        {!items.length && !adding && (
          <Card padding="md">
            <p style={{ ...introStyle, margin: 0 }}>Aucune règle dans cette section.</p>
          </Card>
        )}
        {adding && (
          <GuidelineForm
            section={section}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              router.refresh();
            }}
          />
        )}
      </div>
    </div>
  );
}

function GuidelineCard({
  guideline,
  index,
  red,
  first,
  last,
  onMove,
  onChanged,
}: {
  guideline: BlogGuidelineRow;
  index: number;
  red: boolean;
  first: boolean;
  last: boolean;
  onMove: (delta: number) => void;
  onChanged: () => void;
}) {
  const [error, setError] = React.useState<string | null>(null);

  const save = async (patch: { title?: string; body?: string }) => {
    setError(null);
    const res = await upsertBlogGuideline({
      id: guideline.id,
      section: guideline.section as BlogGuidelineSection,
      title: patch.title ?? guideline.title,
      body: patch.body ?? guideline.body,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onChanged();
  };

  const remove = async () => {
    setError(null);
    const res = await deleteBlogGuideline(guideline.id);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onChanged();
  };

  return (
    <Card padding="lg" style={red ? { borderLeft: "4px solid var(--tomato-500)", background: "var(--tomato-50)" } : undefined}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        {red && (
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 22, color: "var(--tomato-600)", lineHeight: 1, minWidth: 22, fontVariantNumeric: "tabular-nums" }}>
            {index}
          </span>
        )}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          <Input aria-label="Titre de la règle" defaultValue={guideline.title} onBlur={(e) => void save({ title: e.target.value })} />
          <RichBlock label="Texte" html={guideline.body} onSave={(html) => void save({ body: html })} />
          {error && <p style={errorStyle}>{error}</p>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <IconButton variant="ghost" size="sm" label="Monter" disabled={first} onClick={() => onMove(-1)}>
            <ChevronUp size={15} />
          </IconButton>
          <IconButton variant="ghost" size="sm" label="Descendre" disabled={last} onClick={() => onMove(1)}>
            <ChevronDown size={15} />
          </IconButton>
          <IconButton variant="ghost" size="sm" label="Supprimer" onClick={() => void remove()}>
            <Trash2 size={15} />
          </IconButton>
        </div>
      </div>
    </Card>
  );
}

/** Lecture par défaut, édition à la demande — le texte s'enregistre en
 *  quittant le champ (même comportement que la doctrine du contenu). */
function RichBlock({ label, html, onSave }: { label: string; html: string; onSave: (html: string) => void }) {
  const [editing, setEditing] = React.useState(false);

  if (editing) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <RichTextEditor
          label={label}
          defaultHtml={plainToRichHtml(html)}
          onBlur={(next) => {
            onSave(next);
            setEditing(false);
          }}
          minHeight={110}
        />
        <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>
          Le texte s&apos;enregistre en quittant le champ.
        </span>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>{label}</span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          style={{ border: "none", background: "transparent", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, cursor: "pointer", padding: 0 }}
        >
          Modifier
        </button>
      </div>
      {richTextIsEmpty(html) ? (
        <p style={{ ...introStyle, margin: 0 }}>Rien pour l&apos;instant.</p>
      ) : (
        // Contenu écrit par le super admin lui-même (éditeur TipTap), stocké
        // derrière le gate admin — pas de contenu tiers.
        <div className="forn-richtext" dangerouslySetInnerHTML={{ __html: plainToRichHtml(html) }} />
      )}
    </div>
  );
}

function GuidelineForm({
  section,
  onCancel,
  onSaved,
}: {
  section: BlogGuidelineSection;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    setPending(true);
    setError(null);
    const res = await upsertBlogGuideline({ section, title, body });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved();
  };

  return (
    <Card padding="lg">
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Input label="Titre" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Le nom de la règle" />
        <RichTextEditor label="Texte" onChange={setBody} minHeight={110} />
        {error && <p style={errorStyle}>{error}</p>}
        <div style={{ display: "flex", gap: 8 }}>
          <Button size="sm" loading={pending} onClick={() => void submit()}>
            Ajouter
          </Button>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Annuler
          </Button>
        </div>
      </div>
    </Card>
  );
}
