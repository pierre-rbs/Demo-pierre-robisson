"use client";
/**
 * Pizza3DViewer — le plat en trois dimensions, couche par couche : une
 * pizza, un burger, une salade.
 *
 * Plein écran sur fond sombre (même voile que l'agrandissement photo de
 * PizzaCard) : la scène Three.js à gauche, la liste numérotée des couches à
 * droite (en dessous sur mobile). Le plat est dessiné d'après ses
 * ingrédients (pizza-3d-scene.ts, ~600 Ko avec three, chargé à l'ouverture) ;
 * en attendant, sa photo tient lieu de silhouette. Pas de WebGL : message +
 * photo.
 *
 * Les étiquettes de couche (Pizza3DLabels) sont positionnées directement sur
 * leurs nœuds DOM à chaque image (pas de setState à 60 Hz).
 */
import * as React from "react";
import { Camera, Layers, RotateCcw, X } from "lucide-react";
import { lockBodyScroll, unlockBodyScroll } from "./scrollLock";
import { Pizza3DLabels, type PlaceLabels } from "./Pizza3DLabels";
import type { PizzaScene, PizzaSceneView } from "@/lib/forneria/pizza-3d-scene";
import { layerSwatch } from "@/lib/forneria/pizza-3d-toppings";
import type { Pizza3dLayer } from "@/lib/forneria/types";
import { DISH_WORDS, dishOfForm, type View3dForm } from "@/lib/forneria/view-3d";

const pad = (n: number) => String(n).padStart(2, "0");

export function Pizza3DViewer({
  name,
  layers,
  form = "pizza",
  photoUrl = null,
  onClose,
}: {
  name: string;
  layers: Pizza3dLayer[];
  /** Pizza, calzone (la pâte refermée s'ouvre avant que les couches ne s'écartent), burger ou salade. */
  form?: View3dForm;
  /** Photo de l'article : silhouette pendant le chargement, repli si WebGL manque, bouton « Voir la photo ». */
  photoUrl?: string | null;
  onClose: () => void;
}) {
  const stageRef = React.useRef<HTMLDivElement>(null);
  const sceneRef = React.useRef<PizzaScene | null>(null);
  const placeRef = React.useRef<PlaceLabels | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const [spread, setSpread] = React.useState(0);
  const [view, setView] = React.useState<PizzaSceneView>("perspective");
  const [rotating, setRotating] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const [showPhoto, setShowPhoto] = React.useState(false);
  const [narrow, setNarrow] = React.useState(false);
  // onClose et layers arrivent souvent avec une identité neuve à chaque rendu
  // du parent (fléchée inline, objet recalculé) : on les lit par ref pour ne
  // ni relancer le verrou de scroll ni reconstruire la scène.
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const layersRef = React.useRef(layers);
  layersRef.current = layers;
  const layersKey = layers.map((l) => `${l.kind}:${l.label}`).join("|");

  // Fermeture à Échap, verrou du scroll, focus sur la croix.
  React.useEffect(() => {
    lockBodyScroll();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      unlockBodyScroll();
    };
  }, []);

  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 760px)");
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const applySpread = React.useCallback((v: number) => {
    setSpread(v);
    sceneRef.current?.setSpread(v);
  }, []);

  // Montage de la scène : import dynamique de three, puis éclatement automatique
  // — c'est ce qu'on est venu voir. Démontage : dispose (GPU, écouteurs).
  React.useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let cancelled = false;
    let scene: PizzaScene | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("@/lib/forneria/pizza-3d-scene")
      .then((mod) =>
        mod.createPizzaScene(stage, {
          layers: layersRef.current,
          seed: name,
          form,
          reducedMotion: reduced,
          onLabels: (positions) => placeRef.current?.(positions),
          // Pastilles complètes à droite ; numéros seuls (plus étroits) sur mobile.
          labelRoom: (width) => (width >= 560 ? 0.11 : 0.07),
        }),
      )
      .then((s) => {
        if (cancelled) {
          s.dispose();
          return;
        }
        scene = s;
        sceneRef.current = s;
        setStatus("ready");
        timer = setTimeout(() => applySpread(1), reduced ? 0 : 700);
      })
      .catch((e) => {
        console.error("[pizza-3d] scène indisponible", e);
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      scene?.dispose();
      sceneRef.current = null;
    };
    // layersKey : même contenu = même scène, quelle que soit l'identité du tableau.
  }, [name, form, layersKey, applySpread]);

  const changeView = (v: PizzaSceneView) => {
    setView(v);
    sceneRef.current?.setView(v);
  };
  const toggleRotate = () => {
    const next = !rotating;
    setRotating(next);
    sceneRef.current?.setAutoRotate(next);
  };
  const pickLayer = (i: number) => {
    const next = active === i ? -1 : i;
    setActive(next);
    sceneRef.current?.setActiveLayer(next);
    if (next >= 0) applySpread(1);
  };
  const reset = () => {
    sceneRef.current?.reset();
    setSpread(0);
    setActive(-1);
    setRotating(false);
    setView("perspective");
  };

  const exploded = spread > 0.05;
  const dish = DISH_WORDS[dishOfForm(form)].the;
  const labelFont = { fontFamily: "var(--font-text)", color: "var(--cream-50)" } as const;
  const chip: React.CSSProperties = {
    font: "inherit",
    fontFamily: "var(--font-text)",
    fontSize: 12.5,
    fontWeight: 600,
    color: "var(--cream-50)",
    background: "rgba(255,255,255,0.1)",
    border: "1px solid rgba(255,255,255,0.22)",
    borderRadius: "var(--radius-pill)",
    padding: "8px 14px",
    cursor: "pointer",
  };
  const chipOn: React.CSSProperties = { ...chip, background: "var(--cream-50)", color: "var(--ink-900)", border: "1px solid var(--cream-50)" };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${name} en 3D`}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        background: "rgba(20,18,16,0.88)",
        backdropFilter: "blur(4px)",
        display: "flex",
        flexDirection: narrow ? "column" : "row",
        overflow: "auto",
      }}
    >
      <style>{`@keyframes forneria3dPulse { 50% { opacity: .55; } }`}</style>
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="Fermer"
        style={{
          position: "fixed",
          top: 16,
          right: 16,
          zIndex: 2,
          width: 44,
          height: 44,
          borderRadius: "50%",
          border: "none",
          background: "rgba(255,255,255,0.14)",
          color: "var(--cream-50)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <X size={22} />
      </button>

      {/* Scène : le canvas est inséré ici par pizza-3d-scene ; les étiquettes vivent au-dessus. */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ flex: narrow ? "none" : 1, minWidth: 0, minHeight: narrow ? "58vh" : "100vh", position: "relative", cursor: "default" }}
      >
        <div ref={stageRef} style={{ position: "absolute", inset: 0, touchAction: "none" }}>
          {status !== "ready" && photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt=""
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: "min(60vw, 60vh)",
                aspectRatio: "1",
                objectFit: "cover",
                borderRadius: "50%",
                transform: "translate(-50%,-50%)",
                opacity: status === "error" ? 0.9 : 0.7,
                animation: status === "loading" ? "forneria3dPulse 1.6s ease-in-out infinite" : undefined,
              }}
            />
          )}
          {status === "loading" && (
            <div role="status" style={{ ...labelFont, position: "absolute", left: "50%", bottom: 24, transform: "translateX(-50%)", fontSize: 14, background: "rgba(0,0,0,0.45)", padding: "8px 14px", borderRadius: "var(--radius-pill)", whiteSpace: "nowrap" }}>
              Les couches prennent forme…
            </div>
          )}
          {status === "error" && (
            <div role="alert" style={{ ...labelFont, position: "absolute", left: "50%", bottom: 24, transform: "translateX(-50%)", fontSize: 14, textAlign: "center", maxWidth: "80%", background: "rgba(0,0,0,0.45)", padding: "10px 16px", borderRadius: "var(--radius-md)" }}>
              La vue 3D n&apos;a pas pu se charger sur cet appareil (WebGL indisponible).
            </div>
          )}
          {/* Sur mobile, le numéro seul : la liste numérotée est juste en dessous. */}
          <Pizza3DLabels layers={layers} compact={narrow} placeRef={placeRef} />
        </div>
        {status === "ready" && (
          <p aria-hidden style={{ ...labelFont, position: "absolute", left: 0, right: 0, bottom: 8, margin: 0, textAlign: "center", fontSize: 11.5, opacity: 0.7, pointerEvents: "none" }}>
            Glisser pour tourner · pincer ou défiler pour zoomer
          </p>
        )}
      </div>

      {/* Panneau : titre, commandes, couches. */}
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          flex: "none",
          width: narrow ? "100%" : "min(340px, 36vw)",
          padding: narrow ? "14px 16px 24px" : "72px 28px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 18,
          cursor: "default",
          boxSizing: "border-box",
        }}
      >
        <div>
          <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.12em", fontSize: 11.5, color: "var(--amber-400)", fontWeight: 500 }}>
            La recette, couche par couche
          </div>
          <h2 style={{ margin: "4px 0 0", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: narrow ? 24 : 30, lineHeight: 1, color: "var(--cream-50)" }}>
            {name}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => applySpread(exploded ? 0 : 1)}
          aria-pressed={exploded}
          disabled={status !== "ready"}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            fontFamily: "var(--font-display)",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            fontSize: 14,
            color: "var(--cream-50)",
            background: "var(--tomato-500)",
            border: "none",
            padding: "13px 18px",
            borderRadius: "var(--radius-pill)",
            cursor: status === "ready" ? "pointer" : "default",
            opacity: status === "ready" ? 1 : 0.5,
          }}
        >
          <Layers size={17} /> {form === "calzone" ? (exploded ? "Refermer le calzone" : "Ouvrir le calzone") : exploded ? `Recomposer ${dish}` : `Décomposer ${dish}`}
        </button>

        <label style={{ ...labelFont, display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
          <span style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Vue éclatée</span>
            <output style={{ fontVariantNumeric: "tabular-nums" }}>{Math.round(spread * 100)} %</output>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(spread * 100)}
            onChange={(e) => applySpread(Number(e.target.value) / 100)}
            disabled={status !== "ready"}
            aria-label="Écartement des ingrédients"
            style={{ width: "100%", accentColor: "var(--tomato-500)", cursor: "pointer" }}
          />
        </label>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" onClick={() => changeView("perspective")} aria-pressed={view === "perspective"} style={view === "perspective" ? chipOn : chip}>
            Perspective
          </button>
          <button type="button" onClick={() => changeView("top")} aria-pressed={view === "top"} style={view === "top" ? chipOn : chip}>
            Vue du dessus
          </button>
          <button type="button" onClick={toggleRotate} aria-pressed={rotating} style={rotating ? chipOn : chip}>
            ↻ Rotation
          </button>
          <button type="button" onClick={reset} aria-label="Réinitialiser la vue" title="Réinitialiser la vue" style={{ ...chip, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <RotateCcw size={13} /> Réinitialiser
          </button>
        </div>

        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          {layers.map((l, i) => {
            const on = active === i;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => pickLayer(i)}
                  aria-pressed={on}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    textAlign: "left",
                    font: "inherit",
                    fontFamily: "var(--font-text)",
                    fontSize: 14.5,
                    color: "var(--cream-50)",
                    background: on ? "rgba(255,255,255,0.14)" : "transparent",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "var(--radius-sm)",
                    padding: "9px 12px",
                    cursor: "pointer",
                    transition: "background var(--dur-base) var(--ease-out)",
                  }}
                >
                  <span style={{ fontSize: 11, color: "var(--amber-400)", fontVariantNumeric: "tabular-nums" }}>{pad(i + 1)}</span>
                  <span aria-hidden style={{ width: 10, height: 10, borderRadius: "50%", background: layerSwatch(l), flex: "none", boxShadow: "0 0 0 2px rgba(255,255,255,0.15)" }} />
                  <span style={{ flex: 1, minWidth: 0 }}>{l.label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {photoUrl && (
          <button
            type="button"
            onClick={() => setShowPhoto(true)}
            style={{ ...chip, alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 7, background: "transparent" }}
          >
            <Camera size={13} /> Voir la photo
          </button>
        )}
      </aside>

      {showPhoto && photoUrl && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setShowPhoto(false);
          }}
          style={{ position: "fixed", inset: 0, zIndex: 3, background: "rgba(20,18,16,0.9)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, cursor: "zoom-out" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl} alt={name} style={{ maxWidth: "min(90vw, 720px)", maxHeight: "80vh", objectFit: "contain", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)" }} />
        </div>
      )}
    </div>
  );
}
