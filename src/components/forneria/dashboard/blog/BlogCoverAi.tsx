"use client";
/**
 * Forneria — le bloc « couverture générée » de l'éditeur d'article, sous la
 * zone d'upload de BlogPostForm.
 *
 * DEUX TEMPS, ET C'EST TOUT LE COMPOSANT : proposer le sujet est gratuit
 * (Claude lit l'article et nomme quelques objets), générer l'image ne l'est
 * pas. La phrase proposée reste modifiable entre les deux — on corrige une
 * scène ratée avant de la payer, pas après.
 *
 * Le composant ne dessine pas d'aperçu : l'URL remonte par onGenerated et
 * c'est la vignette 2:1 du formulaire qui l'affiche, comme pour une image
 * envoyée à la main. Rien n'est écrit en base ici — la couverture part avec
 * l'enregistrement de l'article, ce qui fait marcher le geste sur un article
 * pas encore créé.
 */
import * as React from "react";
import { ImageIcon, Loader2, Sparkles } from "lucide-react";
import { Button, Textarea } from "../../ui";
import { generateBlogCoverImage, proposeBlogCover } from "@/lib/forneria/actions/blog";

const noteStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-text)",
  fontSize: 12.5,
  lineHeight: 1.5,
  color: "var(--text-muted)",
};

export function BlogCoverAi({
  title,
  description,
  category,
  contentHtml,
  onGenerated,
}: {
  title: string;
  description: string;
  category: string;
  contentHtml: string;
  onGenerated: (url: string) => void;
}) {
  const [scene, setScene] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"brief" | "image" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function propose() {
    setBusy("brief");
    setError(null);
    const res = await proposeBlogCover({ title, description, category, contentHtml });
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setScene(res.scene);
  }

  async function generate() {
    if (!scene?.trim()) return;
    setBusy("image");
    setError(null);
    const res = await generateBlogCoverImage(scene);
    setBusy(null);
    if (!res.ok) setError(res.error);
    else onGenerated(res.url);
  }

  return (
    <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border-hair)", display: "flex", flexDirection: "column", gap: 10 }}>
      {scene === null ? (
        <>
          <Button
            variant="outline"
            size="sm"
            iconLeft={<Sparkles size={15} />}
            disabled={!title.trim() || busy !== null}
            loading={busy === "brief"}
            onClick={() => void propose()}
          >
            {busy === "brief" ? "Lecture de l'article…" : "Proposer une couverture"}
          </Button>
          <p style={noteStyle}>
            {title.trim()
              ? "Une illustration dans le style Forneria, à partir du titre et du contenu. La proposition est gratuite ; seule la génération de l'image est payante."
              : "Donne d'abord un titre à l'article."}
          </p>
        </>
      ) : (
        <>
          <Textarea
            label="Sujet de la couverture"
            rows={3}
            value={scene}
            onChange={(e) => setScene(e.target.value)}
            disabled={busy !== null}
          />
          <p style={noteStyle}>
            La technique, les couleurs et le cadrage sont imposés par la charte — seul le sujet
            change d&apos;un article à l&apos;autre.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <Button
              size="sm"
              iconLeft={busy === "image" ? <Loader2 size={15} /> : <ImageIcon size={15} />}
              disabled={!scene.trim() || busy !== null}
              loading={busy === "image"}
              onClick={() => void generate()}
            >
              {busy === "image" ? "Génération en cours…" : "Générer l'image (payant)"}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => void propose()}>
              Proposer autre chose
            </Button>
          </div>
          <p style={noteStyle}>
            {busy === "image"
              ? "Compte environ quarante secondes — ne quitte pas la page."
              : "La génération coûte quelques centimes, portés au journal des coûts de la plateforme."}
          </p>
        </>
      )}

      {error && (
        <p style={{ ...noteStyle, color: "var(--tomato-600)" }} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
