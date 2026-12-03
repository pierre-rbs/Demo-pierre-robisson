"use client";
/**
 * Forneria — le composeur des messages du forum (TipTap). Volontairement
 * court : gras, italique, barré, listes, citation, lien, photo. Pas de titres
 * ni de tableaux — un message de forum n'est pas un article, et le sanitizer
 * serveur (forum-html.ts) ne garde de toute façon que ce vocabulaire-là.
 *
 * Le HTML n'est lu qu'à l'envoi (onSubmit) ; le parent qui veut y écrire
 * (« Citer », brouillon) passe par le handle exposé via `onReady`.
 */
import * as React from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Bold, ImagePlus, Italic, Link2, List, ListOrdered, Loader2, Strikethrough, TextQuote } from "lucide-react";
import toast from "react-hot-toast";

export type ForumComposerHandle = {
  focus: () => void;
  insertHtml: (html: string) => void;
  clear: () => void;
  getHtml: () => string;
  isEmpty: () => boolean;
};

const DEFAULT_NOTE = "Sois concret : ton four, ta farine, ton protocole.";

export function ForumComposer({
  placeholder,
  submitLabel,
  onSubmit,
  initialHtml = "",
  autoFocus = false,
  compact = false,
  note = DEFAULT_NOTE,
  onCancel,
  cancelLabel = "Annuler",
  onReady,
  header,
  id,
}: {
  placeholder: string;
  submitLabel: string;
  /** Renvoie true pour vider le composeur (message parti). */
  onSubmit: (html: string) => Promise<boolean>;
  initialHtml?: string;
  autoFocus?: boolean;
  compact?: boolean;
  /** La ligne sous le composeur ; null pour la retirer. */
  note?: string | null;
  onCancel?: () => void;
  cancelLabel?: string;
  /** Appelé une fois l'éditeur monté, avec le handle. */
  onReady?: (handle: ForumComposerHandle) => void;
  /** Bandeau au-dessus de la zone de saisie (ex. « En réponse à @… »). */
  header?: React.ReactNode;
  id?: string;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Image.configure({ inline: false, allowBase64: false }),
    ],
    content: initialHtml,
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    editorProps: { attributes: { class: "forn-post", "aria-label": placeholder } },
  });

  const active = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor
        ? {
            bold: editor.isActive("bold"),
            italic: editor.isActive("italic"),
            strike: editor.isActive("strike"),
            bulletList: editor.isActive("bulletList"),
            orderedList: editor.isActive("orderedList"),
            blockquote: editor.isActive("blockquote"),
            link: editor.isActive("link"),
            empty: editor.isEmpty,
          }
        : null,
  });

  const onReadyRef = React.useRef(onReady);
  onReadyRef.current = onReady;
  React.useEffect(() => {
    if (!editor) return;
    onReadyRef.current?.({
      focus: () => editor.chain().focus("end").run(),
      insertHtml: (html) => editor.chain().focus("end").insertContent(html).insertContent("<p></p>").focus("end").run(),
      clear: () => editor.commands.clearContent(true),
      getHtml: () => (editor.isEmpty ? "" : editor.getHTML()),
      isEmpty: () => editor.isEmpty,
    });
  }, [editor]);

  function toggleLink() {
    if (!editor) return;
    if (editor.isActive("link")) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const url = window.prompt("Adresse du lien (https://…) :");
    if (!url?.trim()) return;
    editor.chain().focus().setLink({ href: url.trim() }).run();
  }

  async function insertImage(file: File) {
    if (!editor) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/forum/upload", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
      if (!res.ok || !json?.ok || !json.url) {
        toast.error(json?.error ?? "Photo impossible à envoyer.");
        return;
      }
      editor.chain().focus().setImage({ src: json.url, alt: "" }).run();
    } catch {
      toast.error("Photo impossible à envoyer.");
    } finally {
      setUploading(false);
    }
  }

  async function submit() {
    if (!editor || submitting) return;
    if (editor.isEmpty || editor.getText().trim().length < 2) {
      toast.error("Écris d'abord ton message.");
      editor.chain().focus().run();
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onSubmit(editor.getHTML());
      if (ok) editor.commands.clearContent(true);
    } finally {
      setSubmitting(false);
    }
  }

  const tb = (label: string, icon: React.ReactNode, on: () => void, isActive?: boolean, disabled?: boolean) => (
    <button
      type="button"
      className={`forum-tb-b${isActive ? " is-active" : ""}`}
      aria-label={label}
      title={label}
      aria-pressed={isActive}
      disabled={disabled || !editor}
      onMouseDown={(e) => e.preventDefault()}
      onClick={on}
    >
      {icon}
    </button>
  );

  return (
    <div className="forum-card forum-composer" id={id}>
      {header}
      <div className="forum-tb" role="toolbar" aria-label="Mise en forme">
        {tb("Gras", <Bold size={15} />, () => editor?.chain().focus().toggleBold().run(), active?.bold)}
        {tb("Italique", <Italic size={15} />, () => editor?.chain().focus().toggleItalic().run(), active?.italic)}
        {tb("Barré", <Strikethrough size={15} />, () => editor?.chain().focus().toggleStrike().run(), active?.strike)}
        <span className="forum-tb-sep" aria-hidden />
        {tb("Liste", <List size={15} />, () => editor?.chain().focus().toggleBulletList().run(), active?.bulletList)}
        {tb("Liste numérotée", <ListOrdered size={15} />, () => editor?.chain().focus().toggleOrderedList().run(), active?.orderedList)}
        {tb("Citation", <TextQuote size={15} />, () => editor?.chain().focus().toggleBlockquote().run(), active?.blockquote)}
        {tb(active?.link ? "Retirer le lien" : "Lien", <Link2 size={15} />, toggleLink, active?.link)}
        {tb(
          "Photo",
          uploading ? <Loader2 size={15} className="forn-spin" /> : <ImagePlus size={15} />,
          () => !uploading && fileRef.current?.click(),
          false,
          uploading,
        )}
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
      <div
        className="forum-composer-body"
        style={{ "--forum-composer-minh": compact ? "96px" : "132px" } as React.CSSProperties}
        onClick={() => editor?.chain().focus().run()}
      >
        {(active?.empty ?? true) && (
          <span className="forum-composer-placeholder" aria-hidden>
            {placeholder}
          </span>
        )}
        <EditorContent editor={editor} />
      </div>
      <div className="forum-composer-foot">
        {note ? <span style={{ fontSize: 13, color: "var(--stone-500)" }}>{note}</span> : <span />}
        <span style={{ display: "inline-flex", gap: 8 }}>
          {onCancel && (
            <button type="button" className="forum-btn forum-btn--ghost" onClick={onCancel} disabled={submitting}>
              {cancelLabel}
            </button>
          )}
          <button type="button" className="forum-btn forum-btn--primary" onClick={submit} disabled={submitting || !editor}>
            {submitting ? "Envoi…" : submitLabel}
          </button>
        </span>
      </div>
    </div>
  );
}
