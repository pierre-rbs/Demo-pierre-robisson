"use client";
/**
 * Forneria — les visuels finalisés d'un post Instagram, images ET vidéos. Un
 * statique en porte un, un carrousel autant que de slides : la galerie est donc
 * une liste ORDONNÉE, et l'ordre est celui de la publication (le 1er visuel est
 * la slide 1). Quand le post a des slides décrites, leur libellé s'affiche sous
 * le visuel correspondant — c'est là qu'on voit qu'il en manque un.
 *
 * L'upload part du navigateur vers pizzeria-media, comme le reste du dashboard :
 * il ne traverse pas le bodySizeLimit des server actions. Deux chemins, parce
 * qu'ils n'ont rien à voir — uploadImage() recompresse sur un canvas, ce qu'une
 * vidéo ne peut pas traverser, et uploadVideo() envoie le fichier tel quel après
 * avoir vérifié son poids et sa durée.
 *
 * Séquentiel plutôt que parallèle — la rasterisation de plusieurs visuels
 * 1080 × 1350 d'un coup fait tousser les petites machines, et l'ordre de
 * sélection est préservé.
 */
import * as React from "react";
import { ChevronLeft, ChevronRight, Film, ImagePlus, Trash2 } from "lucide-react";
import { Button, IconButton } from "../ui";
import { isSvgFile, uploadImage, uploadVideo, VIDEO_ACCEPT } from "@/lib/forneria/upload";
import { isVideoUrl } from "@/lib/forneria/content-publish";
import { CAROUSEL_MAX, type ContentSlide } from "@/lib/forneria/content-types";

/** 1400 px sur le grand côté : un visuel Instagram fait 1080 × 1350. */
const VISUAL_MAX_SIZE = 1400;
const VISUAL_FOLDER = "platform/contenu";

const captionStyle: React.CSSProperties = {
  fontFamily: "var(--font-text)",
  fontSize: 11.5,
  color: "var(--text-muted)",
  lineHeight: 1.35,
};

export function PostVisuals({
  urls,
  slides,
  onChange,
}: {
  urls: string[];
  /** Les slides décrites du carrousel, pour légender chaque vignette. */
  slides: ContentSlide[] | null;
  onChange: (urls: string[]) => void;
}) {
  const inputId = React.useId();
  const [busy, setBusy] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;

    if (files.some(isSvgFile)) {
      setError("Le SVG n'est pas accepté — exporte tes planches en PNG.");
      return;
    }
    setError(null);

    const added: string[] = [];
    const refused: string[] = [];
    for (let i = 0; i < files.length; i++) {
      setBusy(files.length - i);
      const file = files[i];
      if (file.type.startsWith("video/")) {
        const done = await uploadVideo(file, VISUAL_FOLDER);
        if (done.ok) added.push(done.url);
        else refused.push(done.error);
      } else {
        const url = await uploadImage(file, VISUAL_FOLDER, VISUAL_MAX_SIZE);
        if (url) added.push(url);
        else refused.push(`« ${file.name} » n'a pas pu être envoyé, réessaie.`);
      }
    }
    setBusy(0);

    // Une vidéo refusée dit POURQUOI (trop lourde, trop longue) : ce message-là
    // vaut mieux qu'un décompte anonyme, il dit quoi corriger.
    setError(refused.length ? refused.join(" ") : null);
    if (added.length) onChange([...urls, ...added]);
  };

  const move = (i: number, delta: number) => {
    const j = i + delta;
    if (j < 0 || j >= urls.length) return;
    const next = [...urls];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const expected = slides?.length ?? 0;
  const missing = expected > urls.length ? expected - urls.length : 0;
  // Le garde-fou de la programmation le dira aussi, mais autant le voir tout de
  // suite : au-delà de dix, les derniers visuels ne partiraient jamais.
  const overflow = urls.length > CAROUSEL_MAX ? urls.length - CAROUSEL_MAX : 0;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
          {expected > 1 ? "Les visuels du carrousel" : "Le visuel du post"}
        </span>
        <span style={captionStyle}>
          {urls.length
            ? `${urls.length} visuel${urls.length > 1 ? "s" : ""}${expected ? ` sur ${expected}` : ""}`
            : "aucun visuel"}
        </span>
      </div>

      {urls.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 10, marginBottom: 10 }}>
          {urls.map((url, i) => {
            const video = isVideoUrl(url);
            return (
            <div key={`${url}-${i}`} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div
                style={{
                  position: "relative",
                  overflow: "hidden",
                  aspectRatio: "4 / 5",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--border-hair)",
                  background: video ? "var(--cream-100)" : `center/contain no-repeat url(${url}) var(--cream-100)`,
                }}
              >
                {/* Un fond CSS ne sait pas afficher une vidéo : il faut la
                    balise. `metadata` suffit — on veut la 1re image, pas le
                    téléchargement de tout le fichier. */}
                {video && (
                  <video
                    src={url}
                    muted
                    playsInline
                    preload="metadata"
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }}
                  />
                )}
                <span
                  style={{
                    position: "absolute",
                    top: 6,
                    left: 6,
                    minWidth: 20,
                    height: 20,
                    padding: "0 6px",
                    borderRadius: "var(--radius-xs)",
                    background: "var(--ink-900)",
                    color: "var(--cream-100)",
                    fontFamily: "var(--font-display)",
                    fontSize: 12,
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {i + 1}
                </span>
                {video && (
                  <span
                    title="Vidéo"
                    style={{
                      position: "absolute",
                      top: 6,
                      right: 6,
                      width: 20,
                      height: 20,
                      borderRadius: "var(--radius-xs)",
                      background: "var(--ink-900)",
                      color: "var(--cream-100)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Film size={12} />
                  </span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                <IconButton variant="ghost" size="sm" label="Déplacer avant" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ChevronLeft size={14} />
                </IconButton>
                <IconButton variant="ghost" size="sm" label="Déplacer après" disabled={i === urls.length - 1} onClick={() => move(i, 1)}>
                  <ChevronRight size={14} />
                </IconButton>
                <IconButton variant="ghost" size="sm" label="Retirer ce visuel" onClick={() => onChange(urls.filter((_, k) => k !== i))}>
                  <Trash2 size={14} />
                </IconButton>
              </div>
              {slides?.[i] && <span style={captionStyle}>{slides[i].label}</span>}
            </div>
            );
          })}
        </div>
      )}

      <input
        id={inputId}
        type="file"
        accept={`image/png,image/jpeg,image/webp,${VIDEO_ACCEPT}`}
        multiple
        style={{ display: "none" }}
        onChange={(e) => void pick(e)}
      />
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Button
          variant="outline"
          size="sm"
          loading={busy > 0}
          iconLeft={<ImagePlus size={14} />}
          onClick={() => document.getElementById(inputId)?.click()}
        >
          {urls.length ? "Ajouter des visuels" : "Téléverser les visuels"}
        </Button>
        {busy > 0 && <span style={captionStyle}>envoi… {busy} restant{busy > 1 ? "s" : ""}</span>}
        {!busy && missing > 0 && (
          <span style={{ ...captionStyle, color: "var(--tomato-600)" }}>
            il manque {missing} visuel{missing > 1 ? "s" : ""} sur les {expected} slides décrites
          </span>
        )}
        {!busy && overflow > 0 && (
          <span style={{ ...captionStyle, color: "var(--tomato-600)" }}>
            {CAROUSEL_MAX} visuels au maximum sur Instagram — retires-en {overflow}
          </span>
        )}
        {!busy && !missing && !overflow && (
          <span style={captionStyle}>images, ou vidéo MP4 / MOV de 60 s et 50 Mo au plus</span>
        )}
      </div>

      {error && (
        <p style={{ margin: "8px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>
      )}
    </div>
  );
}
