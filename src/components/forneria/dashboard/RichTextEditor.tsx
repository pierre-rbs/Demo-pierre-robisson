"use client";
/**
 * Forneria — éditeur riche (TipTap) au look du Textarea maison : gras,
 * italique, titre, listes. Le HTML produit se rend avec la classe
 * .forn-richtext (globals.css), la même qu'en consultation — édition et
 * lecture ont donc exactement le même rendu.
 */
import * as React from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Italic, List, ListOrdered } from "lucide-react";

export function ToolbarButton({ icon, title, active, disabled, onClick }: { icon: React.ReactNode; title: string; active?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      // preventDefault : ne pas voler le focus de l'éditeur (sinon blur → save).
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 30,
        height: 28,
        border: "none",
        borderRadius: "var(--radius-sm)",
        background: active ? "var(--cream-200)" : "transparent",
        color: active ? "var(--ink-900)" : "var(--ink-600)",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {icon}
    </button>
  );
}

export function RichTextEditor({
  label,
  defaultHtml = "",
  onChange,
  onBlur,
  minHeight = 140,
}: {
  label?: string;
  defaultHtml?: string;
  /** HTML à chaque frappe ("" si vide) — pour les formulaires contrôlés. */
  onChange?: (html: string) => void;
  /** HTML à la perte de focus ("" si vide) — pour la sauvegarde inline. */
  onBlur?: (html: string) => void;
  minHeight?: number;
}) {
  const [focused, setFocused] = React.useState(false);
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2] } })],
    content: defaultHtml,
    immediatelyRender: false,
    onUpdate: ({ editor }) => onChange?.(editor.isEmpty ? "" : editor.getHTML()),
    onFocus: () => setFocused(true),
    onBlur: ({ editor }) => {
      setFocused(false);
      onBlur?.(editor.isEmpty ? "" : editor.getHTML());
    },
  });
  const active = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor
        ? {
            bold: editor.isActive("bold"),
            italic: editor.isActive("italic"),
            heading: editor.isActive("heading", { level: 2 }),
            bulletList: editor.isActive("bulletList"),
            orderedList: editor.isActive("orderedList"),
          }
        : null,
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {label && <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>{label}</span>}
      <div
        style={{
          border: `1.5px solid ${focused ? "var(--tomato-500)" : "var(--border-strong)"}`,
          boxShadow: focused ? "var(--shadow-ring)" : "none",
          borderRadius: "var(--radius-sm)",
          background: "var(--surface-card)",
          transition: "border-color var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
        }}
      >
        <div style={{ display: "flex", gap: 2, padding: "5px 8px", borderBottom: "1px solid var(--border-hair)" }}>
          <ToolbarButton icon={<Bold size={15} />} title="Gras" active={active?.bold} onClick={() => editor?.chain().focus().toggleBold().run()} />
          <ToolbarButton icon={<Italic size={15} />} title="Italique" active={active?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()} />
          <ToolbarButton icon={<Heading2 size={15} />} title="Titre" active={active?.heading} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} />
          <ToolbarButton icon={<List size={15} />} title="Liste à puces" active={active?.bulletList} onClick={() => editor?.chain().focus().toggleBulletList().run()} />
          <ToolbarButton icon={<ListOrdered size={15} />} title="Liste numérotée" active={active?.orderedList} onClick={() => editor?.chain().focus().toggleOrderedList().run()} />
        </div>
        <EditorContent
          editor={editor}
          className="forn-richtext"
          style={{ "--richtext-minh": `${minHeight}px`, padding: "12px 14px", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)", cursor: "text" } as React.CSSProperties}
          onClick={() => editor?.chain().focus().run()}
        />
      </div>
    </div>
  );
}
