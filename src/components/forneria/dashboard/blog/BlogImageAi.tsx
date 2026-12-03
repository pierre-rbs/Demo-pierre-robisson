"use client";
/**
 * Forneria — la pastille posée sur une image de l'article, et son panneau.
 *
 * ELLE VIT DANS UNE NODEVIEW PROSEMIRROR, ce qui impose deux précautions que
 * rien ne rappellerait autrement : `contentEditable={false}` sur tout le
 * panneau (sans quoi ProseMirror traite les frappes du champ comme du texte de
 * l'article), et l'arrêt de la propagation du mousedown (sans quoi le clic
 * déplace la sélection et referme le panneau avant qu'il ne serve).
 *
 * DEUX RÉGIMES, ET C'EST LE CŒUR DU GESTE :
 * — « partir de cette image » (défaut) refait celle qui est là — sa
 *   construction, la place et les proportions de ses éléments — aux encres de
 *   la marque. C'est le chemin pour un schéma déjà dessiné ;
 * — « partir de zéro » ignore l'image en place et n'écoute que la description.
 *
 * CE QUI REMPLIT LE CHAMP DIFFÈRE, et c'est la vraie différence entre les deux.
 * En « partir de zéro », Claude lit le passage qui entoure l'image et propose un
 * sujet en une phrase. En « partir de cette image », il REGARDE l'image et en
 * relève la construction : les éléments, leurs liens, et chaque inscription
 * transcrite entre guillemets. Les deux sont gratuits ; seule la génération se
 * paie, et elle demande un second clic.
 *
 * LES GUILLEMETS SONT L'INTERRUPTEUR DU TEXTE. Ce que la description laisse
 * entre « » sera écrit dans l'image ; ce qu'on en sort disparaît. La ligne sous
 * le champ le dit à mesure qu'on tape — c'est ce qui rend la convention
 * découvrable, et ça ne coûte rien : extractLabels vient du module pur des
 * prompts, aucun aller-retour serveur.
 */
import * as React from "react";
import { ImageIcon, Loader2, Sparkles, X } from "lucide-react";
import {
  analyzeBlogInlineSource,
  generateBlogInlineImage,
  proposeBlogInlineImage,
} from "@/lib/forneria/actions/blog";
import { extractLabels } from "@/lib/forneria/blog-image-prompt";

const panelStyle: React.CSSProperties = {
  position: "absolute",
  top: 10,
  right: 10,
  zIndex: 3,
  width: 400,
  maxWidth: "calc(100% - 20px)",
  padding: 12,
  background: "var(--surface-card)",
  border: "1px solid var(--border-hair)",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-lg)",
  fontFamily: "var(--font-text)",
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

const labelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 7,
  fontSize: 12.5,
  lineHeight: 1.4,
  color: "var(--ink-800)",
  cursor: "pointer",
};

const noteStyle: React.CSSProperties = { margin: 0, fontSize: 11.5, lineHeight: 1.45, color: "var(--text-muted)" };

const actionStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "7px 12px",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--tomato-500)",
  background: "var(--tomato-500)",
  color: "var(--cream-50)",
  fontFamily: "var(--font-text)",
  fontSize: 12.5,
  fontWeight: 600,
  cursor: "pointer",
};

export function BlogImageAi({
  src,
  caption,
  alt,
  visible,
  articleTitle,
  textBefore,
  onGenerated,
}: {
  src: string;
  caption: string;
  alt: string;
  /** La pastille ne s'affiche qu'au survol ou sur l'image sélectionnée. */
  visible: boolean;
  articleTitle: string;
  /** Le texte de l'article qui précède l'image, lu au moment du clic. */
  textBefore: () => string;
  onGenerated: (url: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [fromSource, setFromSource] = React.useState(true);
  const [description, setDescription] = React.useState("");
  const [busy, setBusy] = React.useState<"brief" | "analyse" | "image" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  /** Les mots que l'image écrira, tels qu'ils sont dans le champ à l'instant.
   *  Ils ne valent qu'en « partir de cette image » : ailleurs, l'interdit du
   *  texte est sans exception, comme sur une couverture. */
  const labels = React.useMemo(
    () => (fromSource ? extractLabels(description) : []),
    [fromSource, description],
  );

  async function fill(useSource: boolean) {
    setBusy(useSource ? "analyse" : "brief");
    setError(null);
    const context = { title: articleTitle, caption, alt, before: textBefore() };
    const res = useSource
      ? await analyzeBlogInlineSource({ ...context, sourceUrl: src })
      : await proposeBlogInlineImage(context);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    // Une relecture rend une construction, un brief rend une phrase : le champ
    // reçoit l'une ou l'autre, il n'a pas à savoir laquelle.
    setDescription("description" in res ? res.description : res.scene);
  }

  function openPanel() {
    setOpen(true);
    setError(null);
    if (!description) void fill(fromSource);
  }

  async function generate() {
    if (!description.trim()) return;
    setBusy("image");
    setError(null);
    const res = await generateBlogInlineImage({ description, sourceUrl: fromSource ? src : null });
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onGenerated(res.url);
    setOpen(false);
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Générer une image à la place de celle-ci"
        title="Générer une image à la place de celle-ci"
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        onClick={openPanel}
        style={{
          position: "absolute",
          top: 10,
          right: 10,
          zIndex: 3,
          width: 32,
          height: 32,
          borderRadius: "50%",
          border: "none",
          background: "rgba(20,18,16,0.62)",
          color: "var(--cream-50)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          opacity: visible ? 1 : 0,
          pointerEvents: visible ? "auto" : "none",
          transition: "opacity var(--dur-base) var(--ease-out)",
        }}
      >
        <Sparkles size={15} />
      </button>
    );
  }

  return (
    <div
      contentEditable={false}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      style={panelStyle}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={{ fontWeight: 600, fontSize: 13, color: "var(--ink-800)" }}>Générer une image</span>
        <button
          type="button"
          aria-label="Fermer"
          onClick={() => setOpen(false)}
          style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", display: "inline-flex" }}
        >
          <X size={15} />
        </button>
      </div>

      <label style={labelStyle}>
        <input
          type="radio"
          checked={fromSource}
          disabled={busy !== null}
          onChange={() => {
            setFromSource(true);
            void fill(true);
          }}
          style={{ marginTop: 2 }}
        />
        <span>
          <strong style={{ fontWeight: 600 }}>Partir de cette image</strong> — sa construction est
          conservée, la technique devient une sérigraphie à la charte.
        </span>
      </label>
      <label style={labelStyle}>
        <input
          type="radio"
          checked={!fromSource}
          disabled={busy !== null}
          onChange={() => {
            setFromSource(false);
            void fill(false);
          }}
          style={{ marginTop: 2 }}
        />
        <span>
          <strong style={{ fontWeight: 600 }}>Partir de zéro</strong> — l&apos;image actuelle est
          ignorée, seule la description ci-dessous compte.
        </span>
      </label>

      <textarea
        rows={9}
        value={description}
        disabled={busy !== null}
        placeholder={
          busy === "analyse"
            ? "Lecture de l'image…"
            : busy === "brief"
              ? "Lecture du passage…"
              : "Ce que l'image doit montrer"
        }
        onChange={(e) => setDescription(e.target.value)}
        style={{
          border: "1.5px solid var(--border-strong)",
          borderRadius: "var(--radius-sm)",
          background: "var(--surface-card)",
          fontFamily: "var(--font-text)",
          fontSize: 13,
          lineHeight: 1.45,
          color: "var(--ink-900)",
          padding: "8px 10px",
          resize: "vertical",
          outline: "none",
        }}
      />

      {fromSource && labels.length > 0 && (
        <p style={noteStyle}>
          {labels.length === 1 ? "Ce mot sera écrit" : "Ces mots seront écrits"} dans l&apos;image :{" "}
          {labels.map((l) => `« ${l} »`).join(", ")}. Retire les guillemets pour une image muette.
        </p>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={!description.trim() || busy !== null}
          onClick={() => void generate()}
          style={{ ...actionStyle, opacity: !description.trim() || busy !== null ? 0.55 : 1 }}
        >
          {busy === "image" ? <Loader2 size={14} className="forn-spin" /> : <ImageIcon size={14} />}
          {busy === "image" ? "Génération…" : "Générer (payant)"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void fill(fromSource)}
          style={{ border: "none", background: "transparent", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 12.5, cursor: "pointer", padding: 0 }}
        >
          {fromSource ? "Relire l'image" : "Proposer autre chose"}
        </button>
      </div>

      <p style={noteStyle}>
        {busy === "image"
          ? "Compte environ quarante secondes — ne quitte pas la page."
          : "La description ne dit que ce qu'on voit : la technique, les encres et le cadrage viennent de la charte. Chaque génération coûte quelques centimes."}
      </p>

      {error && (
        <p style={{ ...noteStyle, color: "var(--tomato-600)" }} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
