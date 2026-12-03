/**
 * Forneria — le graphique d'article, vivant.
 *
 * POURQUOI CE COMPOSANT : jusqu'ici un graphique d'article était un SVG rangé
 * dans le bucket et affiché en <img>. Une image est inerte par construction —
 * ni survol, ni valeur exacte au doigt, ni entrée en scène. Le corps de
 * l'article porte maintenant les DONNÉES du graphique (attribut
 * data-forneria-chart, posé par blog_graphique) ; la page les redessine ici.
 *
 * Le dessin n'est pas refait : il vient de buildChartModel, la même géométrie
 * qui sert à écrire le SVG stocké. Une seule vérité, deux rendus — sinon les
 * deux divergent au premier ajustement de marge.
 *
 * RENDU SERVEUR D'ABORD : le composant est client, mais Next le rend aussi
 * côté serveur. Titre, valeurs, libellés et source sont donc dans le HTML
 * initial — Google les lit, et un lecteur sans JavaScript voit exactement le
 * graphique d'avant. L'hydratation n'ajoute que le survol et l'animation.
 *
 * ACCESSIBILITÉ : aucune information n'est réservée à l'infobulle. Les valeurs
 * sont dessinées dans le graphique (ou dans la légende, pour un camembert), et
 * un <desc> énumère les points pour un lecteur d'écran — ce que l'image ne
 * faisait pas. Pas de piège au clavier : rien à atteindre qui ne soit déjà lu.
 */
"use client";

import * as React from "react";
import {
  buildChartModel,
  CHART_DISPLAY_FONT,
  CHART_HAIR,
  CHART_TEXT_FONT,
  type ChartInput,
  type ChartMark,
  type ChartModel,
  type ChartText,
} from "@/lib/forneria/blog-chart";

const SERIES = "#c63d26";

function fontOf(t: ChartText) {
  return t.font === "display" ? CHART_DISPLAY_FONT : CHART_TEXT_FONT;
}

function Label({ t, style }: { t: ChartText; style?: React.CSSProperties }) {
  return (
    <text
      x={t.x}
      y={t.y}
      textAnchor={t.anchor}
      fontFamily={fontOf(t)}
      fontSize={t.size}
      fontWeight={t.weight}
      fill={t.fill}
      style={style}
    >
      {t.text}
    </text>
  );
}

/** Ce qui décrit le graphique à voix haute, dans l'ordre des points. */
function describe(model: ChartModel): string {
  const points = model.marks
    .map((m) => `${m.label} : ${m.valueText}${m.share !== undefined ? ` (${m.share} %)` : ""}`)
    .join(" · ");
  return model.source ? `${points}. Source : ${model.source}.` : `${points}.`;
}

/**
 * La forme d'une marque, avec son entrée. Chaque type entre par où il se lit :
 * une barre monte de son axe, une barre horizontale part de la gauche, une part
 * de camembert grandit depuis le centre.
 */
function Shape({ mark, type, entered, delay }: { mark: ChartMark; type: ChartModel["type"]; entered: boolean; delay: number }) {
  const move = `${delay}ms cubic-bezier(0.22, 0.61, 0.36, 1)`;
  const s = mark.shape;

  if (s.kind === "rect") {
    const horizontal = type === "barres_horizontales";
    return (
      <rect
        x={s.x}
        y={s.y}
        width={s.width}
        height={s.height}
        rx={s.rx}
        fill={mark.color}
        style={{
          transformBox: "fill-box",
          transformOrigin: horizontal ? "left center" : "center bottom",
          transform: entered ? "none" : horizontal ? "scaleX(0)" : "scaleY(0)",
          transition: `transform 0.55s ${move}`,
        }}
      />
    );
  }

  if (s.kind === "dot") {
    return (
      <circle
        cx={s.cx}
        cy={s.cy}
        r={s.r}
        fill={mark.color}
        style={{ opacity: entered ? 1 : 0, transition: `opacity 0.3s ${move}` }}
      />
    );
  }

  return (
    <path
      d={s.d}
      fill={mark.color}
      style={{
        transformOrigin: "250px 250px",
        transform: entered ? "none" : "scale(0.85)",
        opacity: entered ? 1 : 0,
        transition: `transform 0.5s ${move}, opacity 0.4s ${move}`,
      }}
    />
  );
}

export function BlogChart({ input, legende }: { input: ChartInput; legende?: string }) {
  const built = React.useMemo(() => buildChartModel(input), [input]);
  const frame = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState<number | null>(null);
  // L'état SERVEUR est l'état final : sans JavaScript, le graphique est
  // simplement là. On ne le replie que s'il est encore hors de l'écran.
  const [entered, setEntered] = React.useState(true);

  React.useEffect(() => {
    const el = frame.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // Déjà sous les yeux du lecteur : une animation d'entrée se verrait comme
    // un défaut d'affichage, pas comme une entrée.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return;

    setEntered(false);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setEntered(true);
            io.disconnect();
          }
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Au doigt, il n'y a pas de « sortir du graphique » : sans ça, l'infobulle
  // resterait collée jusqu'au prochain survol.
  React.useEffect(() => {
    if (active === null) return;
    const away = (e: PointerEvent) => {
      if (!frame.current?.contains(e.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [active]);

  if ("error" in built) return null;
  const model = built.model;

  const tip = active !== null ? model.marks[active] : null;
  const dim = (index: number) => (active === null || active === index ? 1 : 0.42);

  return (
    <figure className="forn-chart">
      <div
        className="forn-chart-frame"
        ref={frame}
        onPointerLeave={() => setActive(null)}
      >
        <svg
          viewBox={`0 0 ${model.width} ${model.height}`}
          width={model.width}
          height={model.height}
          role="img"
          aria-label={model.titre}
        >
          <title>{model.titre}</title>
          <desc>{describe(model)}</desc>
          <rect width={model.width} height={model.height} fill="#ffffff" />
          <Label t={model.header} />

          {model.gridlines.map((g, i) => (
            <g key={`g${i}`}>
              <line x1={g.x1} y1={g.y} x2={g.x2} y2={g.y} stroke={CHART_HAIR} strokeWidth={1} />
              <Label t={g.text} />
            </g>
          ))}

          {model.paths.map((p, i) =>
            p.kind === "area" ? (
              <path
                key={`p${i}`}
                d={p.d}
                fill={SERIES}
                fillOpacity={0.1}
                style={{ opacity: entered ? 1 : 0, transition: "opacity 0.6s ease 0.15s" }}
              />
            ) : (
              <path
                key={`p${i}`}
                d={p.d}
                fill="none"
                stroke={SERIES}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                // pathLength normalise la longueur à 1 : le tracé se dessine
                // sans qu'on ait à mesurer la courbe.
                pathLength={1}
                strokeDasharray={1}
                style={{
                  strokeDashoffset: entered ? 0 : 1,
                  transition: "stroke-dashoffset 0.9s cubic-bezier(0.22, 0.61, 0.36, 1)",
                }}
              />
            ),
          )}

          {model.marks.map((mark) => (
            <g
              key={mark.index}
              data-mark={mark.index}
              style={{ opacity: dim(mark.index), transition: "opacity 0.18s ease" }}
              onPointerEnter={() => setActive(mark.index)}
              onPointerDown={() => setActive(mark.index)}
            >
              <Shape mark={mark} type={model.type} entered={entered} delay={mark.index * 70} />
              {mark.texts.map((t, i) => (
                <Label
                  key={i}
                  t={t}
                  style={{ opacity: entered ? 1 : 0, transition: `opacity 0.3s ease ${mark.index * 70 + 240}ms` }}
                />
              ))}
              {mark.hit && (
                <rect x={mark.hit.x} y={mark.hit.y} width={mark.hit.width} height={mark.hit.height} fill="transparent" />
              )}
            </g>
          ))}

          {model.legend.map((l) => (
            <g
              key={`l${l.index}`}
              style={{ opacity: dim(l.index), transition: "opacity 0.18s ease" }}
              onPointerEnter={() => setActive(l.index)}
              onPointerDown={() => setActive(l.index)}
            >
              <rect x={l.x} y={l.y} width={l.size} height={l.size} rx={2} fill={l.color} />
              {l.texts.map((t, i) => (
                <Label key={i} t={t} />
              ))}
              <rect x={l.x - 6} y={l.y - 8} width={330} height={l.size + 22} fill="transparent" />
            </g>
          ))}
        </svg>

        {tip && (
          <div
            className="forn-chart-tip"
            style={{
              left: `${Math.min(86, Math.max(14, (tip.anchor.x / model.width) * 100))}%`,
              top: `${(tip.anchor.y / model.height) * 100}%`,
            }}
          >
            <span className="forn-chart-tip-label">{tip.label}</span>
            <span className="forn-chart-tip-value">
              {tip.valueText}
              {tip.share !== undefined && <em> · {tip.share} %</em>}
            </span>
          </div>
        )}
      </div>
      {legende && <figcaption>{legende}</figcaption>}
    </figure>
  );
}
