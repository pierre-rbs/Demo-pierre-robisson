"use client";
/**
 * SpecialHero — l'« ardoise » de la pizza du moment, en tête de carte.
 *
 * Panneau encre (celui de la visionneuse 3D) : d'un côté la photo — avec la
 * vue 3D activée, le clic ouvre la pizza éclatée en couches dans la
 * visionneuse ; sans photo, c'est la pizza dessinée d'après ses ingrédients,
 * entière, qui en tient lieu — ; de l'autre la fin de fenêtre, le nom, les
 * ingrédients, la note, le prix et « Ajouter ». Une étiquette porte le libellé
 * (« Pizza du moment », « Burger du moment »…).
 *
 * Avec une photo, three n'est chargé qu'au clic (par la visionneuse). Sans
 * photo, la scène (~600 Ko avec three) n'est chargée qu'à l'approche du bloc,
 * tourne seule, se met en pause hors écran et ne capte ni molette ni glisser :
 * la page défile normalement, le clic ouvre la visionneuse plein écran. Mise
 * en page en CSS pur (grille auto-fit) : rien ne saute à l'hydratation.
 */
import * as React from "react";
import dynamic from "next/dynamic";
import { Layers, ZoomIn } from "lucide-react";
import { PriceTag, Rating } from "../ui";
import { PhotoZoom } from "../PhotoZoom";
import type { View3dReady } from "@/lib/forneria/view-3d";
import { allergensLine } from "@/lib/forneria/allergens";
import type { PizzaScene } from "@/lib/forneria/pizza-3d-scene";
import type { MenuItem } from "@/lib/forneria/types";

// La visionneuse (et three, chargé par elle) ne pèse sur la page qu'au premier clic.
const Pizza3DViewer = dynamic(() => import("../Pizza3DViewer").then((m) => m.Pizza3DViewer), { ssr: false });

// Pastille d'affordance sur le visuel (« Voir en 3D », « Agrandir la photo ») —
// décorative : tout le visuel est le bouton.
const PILL: React.CSSProperties = {
  position: "absolute",
  left: "clamp(14px, 1.9vw, 22px)",
  bottom: "clamp(14px, 1.7vw, 20px)",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "6px 12px",
  borderRadius: "var(--radius-pill)",
  border: "1px solid rgba(255,255,255,0.4)",
  background: "rgba(20,18,16,0.55)",
  backdropFilter: "blur(2px)",
  color: "var(--cream-50)",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  fontSize: 12.5,
  letterSpacing: "0.08em",
  lineHeight: 1,
  textTransform: "uppercase",
  pointerEvents: "none",
};

export function SpecialHero({
  item,
  label,
  untilLabel,
  view3d,
  onAdd,
}: {
  item: MenuItem;
  /** « Pizza du moment », « Burger du moment »… (specialLabel). */
  label: string;
  /** « Jusqu'au dimanche 27 septembre » (specialUntilLabel) — null : pas d'intitulé. */
  untilLabel: string | null;
  /** Vue 3D activée : le visuel ouvre la visionneuse ; sans photo, la pizza dessinée entière remplace la photo. */
  view3d: View3dReady | null;
  /** Clic sur « Ajouter » : le parent ouvre les options ou ajoute directement. */
  onAdd: () => void;
}) {
  const image = item.image_url ?? null;
  const focusPos = `${item.image_focus_x ?? 50}% ${item.image_focus_y ?? 50}%`;
  const sizes = item.sizes ?? [];
  const hasSizes = sizes.length > 0;
  const minPrice = hasSizes ? Math.min(...sizes.map((s) => s.price)) : item.price;
  // Allergènes confirmés (INCO) sous les ingrédients — rien tant que non relus.
  const heroAllergens = allergensLine(item);
  const [status, setStatus] = React.useState<"idle" | "loading" | "ready" | "error">("idle");
  const [show3d, setShow3d] = React.useState(false);
  const [zoom, setZoom] = React.useState(false);
  const visualRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const sceneRef = React.useRef<PizzaScene | null>(null);
  const layers = React.useMemo(() => view3d?.layers ?? [], [view3d]);
  // Lues par ref : une identité neuve du tableau ne reconstruit pas la scène.
  const layersRef = React.useRef(layers);
  layersRef.current = layers;
  const layersKey = layers.map((l) => `${l.kind}:${l.label}`).join("|");
  const form = view3d?.form ?? "pizza";
  const has3d = layers.length >= 2;
  // La photo d'abord : la scène ne se monte sur la page que faute de photo.
  const inlineScene = has3d && !image;
  // Pas de WebGL (sans photo) : l'initiale, et plus de 3D à ouvrir.
  const opens3d = has3d && status !== "error";
  const mode: "3d" | "photo" | "none" = image ? "photo" : inlineScene && status !== "error" ? "3d" : "none";

  // La scène n'est montée qu'à l'approche du bloc (240 px), et mise en pause hors écran.
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const el = visualRef.current;
    if (!inlineScene || !el) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        if (visible) setNear(true);
        sceneRef.current?.setPaused(!visible);
      },
      { rootMargin: "240px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inlineScene]);

  // Montage de la scène : import dynamique de three, la pizza entière qui
  // tourne seule — l'ardoise se regarde, l'éclaté est dans la visionneuse.
  React.useEffect(() => {
    const stage = stageRef.current;
    if (!near || !inlineScene || !stage) return;
    let cancelled = false;
    let scene: PizzaScene | null = null;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStatus("loading");
    import("@/lib/forneria/pizza-3d-scene")
      .then((mod) => mod.createPizzaScene(stage, { layers: layersRef.current, seed: item.name, form, reducedMotion: reduced }))
      .then((s) => {
        if (cancelled) {
          s.dispose();
          return;
        }
        scene = s;
        sceneRef.current = s;
        setStatus("ready");
        if (!reduced) s.setAutoRotate(true);
      })
      .catch((e) => {
        console.error("[pizza-3d] ardoise : scène indisponible", e);
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
    };
    // layersKey : même contenu = même scène, quelle que soit l'identité du tableau.
  }, [near, inlineScene, layersKey, item.name, form]);

  const open = () => {
    if (opens3d) setShow3d(true);
    else if (image) setZoom(true);
  };
  const visualLabel = opens3d ? `Voir ${item.name} en 3D, couche par couche` : image ? `Agrandir la photo de ${item.name}` : undefined;

  return (
    <>
      <section
        aria-label={label}
        style={{
          position: "relative",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))",
          background: "var(--ink-900)",
          borderRadius: "var(--radius-lg)",
          overflow: "hidden",
          boxShadow: "var(--shadow-lg)",
        }}
      >
        {/* Halo chaud : sous la scène, au-dessus de la photo (il fond la couture dans l'encre). */}
        {mode === "3d" && <Glow />}
        <div
          ref={visualRef}
          role={visualLabel ? "button" : undefined}
          tabIndex={visualLabel ? 0 : undefined}
          aria-label={visualLabel}
          onClick={visualLabel ? open : undefined}
          onKeyDown={
            visualLabel
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    open();
                  }
                }
              : undefined
          }
          style={{
            position: "relative",
            minHeight: "clamp(280px, 80vw, 430px)",
            overflow: "hidden",
            cursor: opens3d ? "pointer" : image ? "zoom-in" : "default",
            background: mode === "none" ? "var(--card-image-fallback)" : undefined,
          }}
        >
          {mode === "3d" && (
            <>
              {status !== "ready" && (
                // Silhouette pendant le chargement de three : un disque chaud qui pulse.
                <div
                  aria-hidden
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: "min(58%, 300px)",
                    aspectRatio: "1",
                    borderRadius: "50%",
                    background: "var(--card-image-fallback)",
                    transform: "translate(-50%,-50%)",
                    opacity: 0.7,
                    animation: "forneria3dPulse 1.6s ease-in-out infinite",
                  }}
                />
              )}
              <style>{`@keyframes forneria3dPulse { 50% { opacity: .55; } }`}</style>
              {/* La scène dessine ici ; sans événements pointeur, la page garde molette et glisser. */}
              <div ref={stageRef} aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", touchAction: "auto" }} />
              <div aria-hidden style={PILL}>
                <Layers size={14} /> Voir en 3D
              </div>
            </>
          )}
          {mode === "photo" && image && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image}
                alt={item.name}
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: focusPos, display: "block" }}
              />
              {/* Voiles : la photo se fond dans l'encre côté texte (à droite, ou en dessous sur une colonne). */}
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "linear-gradient(to right, rgba(20,18,16,0) 62%, var(--ink-900) 100%), linear-gradient(to top, var(--ink-900) 0%, rgba(20,18,16,0) 32%), linear-gradient(to bottom, rgba(20,18,16,0.28) 0%, rgba(20,18,16,0) 30%)",
                }}
              />
              <Glow />
              <div aria-hidden style={PILL}>
                {opens3d ? (
                  <>
                    <Layers size={14} /> Voir en 3D
                  </>
                ) : (
                  <>
                    <ZoomIn size={14} /> Agrandir la photo
                  </>
                )}
              </div>
            </>
          )}
          {mode === "none" && (
            <span
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 64,
                color: "rgba(255,255,255,0.45)",
                textTransform: "uppercase",
              }}
            >
              {item.name.charAt(0)}
            </span>
          )}
        </div>

        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "clamp(22px, 3.8vw, 44px)",
            minWidth: 0,
          }}
        >
          {untilLabel && (
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "var(--eyebrow-tracking)", fontSize: "var(--eyebrow-size)", color: "var(--hero-eyebrow-color)", fontWeight: 500 }}>
              {untilLabel}
            </div>
          )}
          <h3
            style={{
              margin: untilLabel ? "10px 0 0" : 0,
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              textTransform: "uppercase",
              fontSize: "clamp(36px, 4.6vw, 52px)",
              lineHeight: 0.96,
              letterSpacing: "-0.01em",
              color: "var(--cream-50)",
            }}
          >
            {item.name}
          </h3>
          {item.ingredients && (
            <p style={{ margin: "14px 0 0", maxWidth: 440, fontFamily: "var(--font-text)", fontSize: "clamp(15.5px, 1.5vw, 17px)", lineHeight: 1.5, color: "rgba(255,255,255,0.8)" }}>
              {item.ingredients}
            </p>
          )}
          {heroAllergens && (
            <p style={{ margin: "8px 0 0", maxWidth: 440, fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.45, color: "rgba(255,255,255,0.62)" }}>
              <span style={{ fontWeight: 600 }}>Allergènes :</span> {heroAllergens}
            </p>
          )}
          {item.rating != null && (
            <div style={{ marginTop: 14 }}>
              <Rating value={item.rating} count={item.rating_count ?? null} size={15} style={{ color: "#fff" }} />
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18, flexWrap: "wrap", marginTop: "clamp(24px, 2.6vw, 30px)" }}>
            <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6 }}>
              {hasSizes && <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "rgba(255,255,255,0.7)" }}>dès</span>}
              <PriceTag amount={minPrice} was={hasSizes ? null : item.was} size="lg" color="var(--cream-50)" />
            </span>
            <button
              type="button"
              onClick={onAdd}
              aria-label={`Ajouter ${item.name}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                fontFamily: "var(--font-display)",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                fontSize: 14,
                color: "var(--cream-50)",
                background: "var(--tomato-500)",
                border: "none",
                padding: "13px 22px",
                borderRadius: "var(--radius-pill)",
                cursor: "pointer",
                boxShadow: "var(--shadow-sm)",
                transition: "background var(--dur-base) var(--ease-out), transform var(--dur-fast) var(--ease-out)",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "var(--tomato-600)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "var(--tomato-500)";
                e.currentTarget.style.transform = "none";
              }}
              onMouseDown={(e) => {
                e.currentTarget.style.transform = "scale(0.95)";
              }}
              onMouseUp={(e) => {
                e.currentTarget.style.transform = "none";
              }}
            >
              <span style={{ fontSize: 20, lineHeight: 0 }}>+</span> Ajouter
            </button>
          </div>
        </div>

        <div aria-hidden style={{ position: "absolute", top: "clamp(14px, 1.9vw, 22px)", left: "clamp(14px, 1.9vw, 22px)", pointerEvents: "none" }}>
          <SpecialBadge label={label} />
        </div>
      </section>

      {show3d && view3d && <Pizza3DViewer name={item.name} layers={view3d.layers} form={view3d.form} photoUrl={image} onClose={() => setShow3d(false)} />}
      {zoom && image && <PhotoZoom image={image} name={item.name} ingredients={item.ingredients} onClose={() => setZoom(false)} />}
    </>
  );
}

/** Halo ambre-tomate dans un coin du panneau : de l'atmosphère, pas un aplat. */
function Glow() {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        background: "radial-gradient(circle at 32% 42%, rgba(224,162,58,0.24) 0%, rgba(198,61,38,0.15) 30%, rgba(20,18,16,0) 62%)",
        pointerEvents: "none",
      }}
    />
  );
}

/**
 * Étiquette tomate collée de travers sur le visuel, liseré pointillé du
 * tampon : le produit en grand (« PIZZA »), « du moment » en dessous — du
 * texte droit, lisible d'un coup d'œil même sur mobile.
 */
function SpecialBadge({ label }: { label: string }) {
  const split = /^(.+?)\s+(du moment)$/i.exec(label);
  const head = split ? split[1] : label;
  const tail = split ? split[2] : null;
  return (
    <span
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 4,
        padding: "11px 16px 12px",
        borderRadius: "var(--radius-sm)",
        background: "var(--tomato-500)",
        outline: "1.5px dashed rgba(252,248,240,0.6)",
        outlineOffset: -5,
        boxShadow: "0 8px 18px rgba(0,0,0,0.35)",
        transform: "rotate(-4deg)",
        fontFamily: "var(--font-display)",
        textTransform: "uppercase",
        lineHeight: 0.9,
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ fontWeight: 700, fontSize: "clamp(21px, 2.3vw, 26px)", letterSpacing: "0.02em", color: "var(--cream-50)" }}>{head}</span>
      {tail && <span style={{ fontWeight: 600, fontSize: "clamp(10.5px, 1vw, 11.5px)", letterSpacing: "0.24em", color: "var(--tomato-100)" }}>{tail}</span>}
    </span>
  );
}
