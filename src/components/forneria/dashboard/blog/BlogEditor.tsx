"use client";
/**
 * Forneria — éditeur riche des articles de blog plateforme. Variante enrichie
 * de RichTextEditor (composant dédié : zéro risque de régression sur le CRM) :
 * H2/H3, citation, lien, tableaux, et images inline (avec légende) uploadées
 * vers pizzeria-media/platform/blog. L'édition se fait sous la classe
 * .forn-article — la même qu'au rendu public : vrai WYSIWYG.
 *
 * Les tableaux et la légende d'image ne sont pas des ornements : le serveur
 * MCP sait écrire les deux, et ce que l'éditeur ne sait pas relire, il
 * l'efface en silence à la réouverture de l'article. Ce qu'un article peut
 * contenir se décide ICI, la validation du MCP ne fait que s'y aligner.
 */
import * as React from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { Bold, Captions, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Loader2, Table as TableIcon, TextQuote } from "lucide-react";
import { uploadImage } from "@/lib/forneria/upload";
import { ToolbarButton } from "../RichTextEditor";
import { CaptionedImage } from "./CaptionedImage";

export function BlogEditor({
  defaultHtml = "",
  onChange,
  minHeight = 400,
  articleTitle = "",
}: {
  defaultHtml?: string;
  /** HTML à chaque frappe ("" si vide). */
  onChange?: (html: string) => void;
  minHeight?: number;
  /** Le titre en cours de saisie : la génération d'image s'en sert pour se
   *  situer. Passé par une ref, parce que l'éditeur n'est monté qu'une fois et
   *  qu'une closure capturerait le titre du premier rendu — vide, sur un
   *  article neuf. */
  articleTitle?: string;
}) {
  const [focused, setFocused] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const titleRef = React.useRef(articleTitle);
  titleRef.current = articleTitle;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false },
      }),
      CaptionedImage.configure({ getArticleTitle: () => titleRef.current }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: defaultHtml,
    immediatelyRender: false,
    onUpdate: ({ editor }) => onChange?.(editor.isEmpty ? "" : editor.getHTML()),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  });

  const active = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor
        ? {
            bold: editor.isActive("bold"),
            italic: editor.isActive("italic"),
            h2: editor.isActive("heading", { level: 2 }),
            h3: editor.isActive("heading", { level: 3 }),
            blockquote: editor.isActive("blockquote"),
            bulletList: editor.isActive("bulletList"),
            orderedList: editor.isActive("orderedList"),
            link: editor.isActive("link"),
            image: editor.isActive("image"),
            table: editor.isActive("table"),
          }
        : null,
  });

  function toggleLink() {
    if (!editor) return;
    if (editor.isActive("link")) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const url = window.prompt("URL du lien :");
    if (!url?.trim()) return;
    editor.chain().focus().setLink({ href: url.trim() }).run();
  }

  /** La légende de l'image sélectionnée — même geste que le lien, par prompt. */
  function editCaption() {
    if (!editor) return;
    const current = (editor.getAttributes("image").caption as string | null) ?? "";
    const next = window.prompt("Légende de l'image (vide pour la retirer) :", current);
    if (next === null) return;
    editor.chain().focus().updateAttributes("image", { caption: next.trim() || null }).run();
  }

  async function insertImage(file: File) {
    if (!editor) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, "platform/blog", 1600);
      if (url) {
        editor.chain().focus().setImage({ src: url, alt: "" }).run();
      } else {
        window.alert("Image impossible à envoyer (SVG non accepté).");
      }
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      style={{
        border: `1.5px solid ${focused ? "var(--tomato-500)" : "var(--border-strong)"}`,
        boxShadow: focused ? "var(--shadow-ring)" : "none",
        borderRadius: "var(--radius-sm)",
        background: "var(--surface-card)",
        transition: "border-color var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: 2, padding: "5px 8px", borderBottom: "1px solid var(--border-hair)", position: "sticky", top: 0, background: "var(--surface-card)", zIndex: 1, borderRadius: "var(--radius-sm) var(--radius-sm) 0 0" }}>
        <ToolbarButton icon={<Bold size={15} />} title="Gras" active={active?.bold} onClick={() => editor?.chain().focus().toggleBold().run()} />
        <ToolbarButton icon={<Italic size={15} />} title="Italique" active={active?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()} />
        <ToolbarButton icon={<Heading2 size={15} />} title="Sous-titre (H2)" active={active?.h2} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} />
        <ToolbarButton icon={<Heading3 size={15} />} title="Sous-sous-titre (H3)" active={active?.h3} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} />
        <ToolbarButton icon={<TextQuote size={15} />} title="Citation" active={active?.blockquote} onClick={() => editor?.chain().focus().toggleBlockquote().run()} />
        <ToolbarButton icon={<List size={15} />} title="Liste à puces" active={active?.bulletList} onClick={() => editor?.chain().focus().toggleBulletList().run()} />
        <ToolbarButton icon={<ListOrdered size={15} />} title="Liste numérotée" active={active?.orderedList} onClick={() => editor?.chain().focus().toggleOrderedList().run()} />
        <ToolbarButton icon={<Link2 size={15} />} title={active?.link ? "Retirer le lien" : "Lien"} active={active?.link} onClick={toggleLink} />
        <ToolbarButton
          icon={<TableIcon size={15} />}
          title="Insérer un tableau"
          active={active?.table}
          onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        />
        <ToolbarButton
          icon={uploading ? <Loader2 size={15} className="forn-spin" /> : <ImagePlus size={15} />}
          title="Insérer une image"
          disabled={uploading}
          onClick={() => !uploading && fileRef.current?.click()}
        />
        <ToolbarButton
          icon={<Captions size={15} />}
          title="Légende de l'image sélectionnée"
          disabled={!active?.image}
          onClick={editCaption}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void insertImage(file);
          }}
        />
      </div>
      <EditorContent
        editor={editor}
        className="forn-article"
        style={{ "--richtext-minh": `${minHeight}px`, padding: "16px 18px", cursor: "text" } as React.CSSProperties}
        onClick={() => editor?.chain().focus().run()}
      />
    </div>
  );
}
