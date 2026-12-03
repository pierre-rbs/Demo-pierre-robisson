"use client";
/**
 * Pizza3DStill — le plat dessiné d'après ses ingrédients (pizza, burger,
 * salade), entier, en image : ce qui tient lieu de photo sur une carte qui
 * n'en a pas.
 *
 * Rendue à l'approche de la carte par le rendu partagé de pizza-3d-scene (un
 * seul contexte WebGL pour toute la page, les vignettes l'une après l'autre),
 * à la taille du cadre, puis gardée pour la session : changer d'onglet de la
 * carte ne la redessine pas. three (~600 Ko) n'est chargé qu'à ce moment-là.
 *
 * Remplit son parent (position absolue), fond transparent : au parent de
 * poser l'encre. Sans WebGL, `onUnavailable` : le parent reprend son repli.
 */
import * as React from "react";
import type { View3dForm } from "@/lib/forneria/view-3d";
import type { Pizza3dLayer } from "@/lib/forneria/types";

/** Vignettes rendues (ou en cours) par pizza et par taille de cadre : l'URL de l'image. */
const stills = new Map<string, Promise<string>>();
let warned = false;

/** Taille de rendu : arrondie (les cartes d'une grille partagent leur vignette), plafonnée, au ratio du cadre. */
export function stillSize(boxWidth: number, boxHeight: number): { width: number; height: number } {
  const w = boxWidth > 0 ? boxWidth : 320;
  const h = boxHeight > 0 ? boxHeight : w * 0.625;
  const width = Math.min(640, Math.ceil(w / 40) * 40);
  return { width, height: Math.max(40, Math.round((width * h) / w)) };
}

export function Pizza3DStill({
  layers,
  form,
  seed,
  onUnavailable,
}: {
  layers: Pizza3dLayer[];
  form: View3dForm;
  /** Graine du dessin : le nom de l'article, comme dans la visionneuse. */
  seed: string;
  onUnavailable?: () => void;
}) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState(false);
  // Lues par ref : une identité neuve (tableau, rappel) ne relance pas le rendu.
  const layersRef = React.useRef(layers);
  layersRef.current = layers;
  const failRef = React.useRef(onUnavailable);
  failRef.current = onUnavailable;
  const layersKey = layers.map((l) => `${l.kind}:${l.label}`).join("|");

  React.useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let cancelled = false;
    const start = () => {
      const { width, height } = stillSize(box.clientWidth, box.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const key = `${form}|${seed}|${layersKey}|${width}x${height}@${dpr}`;
      let pending = stills.get(key);
      if (!pending) {
        pending = import("@/lib/forneria/pizza-3d-scene")
          .then((mod) => mod.renderPizzaStill({ layers: layersRef.current, seed, form, width, height }))
          .then((blob) => URL.createObjectURL(blob));
        stills.set(key, pending);
        // Un échec ne reste pas en cache : la carte remontée retentera.
        pending.catch(() => stills.delete(key));
      }
      pending.then(
        (u) => {
          if (!cancelled) setUrl(u);
        },
        (e) => {
          if (!warned) console.error("[pizza-3d] vignette indisponible", e);
          warned = true;
          if (!cancelled) failRef.current?.();
        },
      );
    };
    // Rendue à l'approche de la carte : les premières de la carte passent d'abord.
    if (typeof IntersectionObserver === "undefined") {
      start();
      return () => {
        cancelled = true;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        start();
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(box);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [form, seed, layersKey]);

  return (
    <div ref={boxRef} aria-hidden style={{ position: "absolute", inset: 0 }}>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={() => setShown(true)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            opacity: shown ? 1 : 0,
            transition: "opacity var(--dur-base) var(--ease-out)",
          }}
        />
      )}
    </div>
  );
}
