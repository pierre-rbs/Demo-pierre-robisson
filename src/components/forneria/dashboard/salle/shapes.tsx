"use client";
/**
 * Forneria — le dessin du plan de salle.
 *
 * Une salle n'est pas faite de rectangles. Un pizzaiolo doit reconnaître SA
 * salle au premier coup d'œil : le bar avec ses tabourets, la porte et son
 * débattement, l'escalier et ses marches, et surtout des tables entourées de
 * leurs chaises — quatre chaises se comptent plus vite que « 4 cv » ne se lit.
 *
 * Tout se dessine en SVG, en unités de plan (1 = 10 cm), dans le repère LOCAL
 * de l'objet : c'est le conteneur qui applique l'orientation, si bien qu'un
 * dessin n'a jamais à se soucier d'être posé de biais. Les traits sont en
 * `vectorEffect="non-scaling-stroke"` pour rester fins quel que soit le zoom, et
 * les remplissages passent par les variables du thème — le plan suit l'univers
 * actif au lieu de figer ses couleurs.
 *
 * Les débords (chaises, tabourets, quart de cercle d'une porte) sortent
 * volontairement de la boîte de l'objet : c'est ce que le mobilier occupe
 * vraiment au sol. Ils ne captent aucun pointeur — la zone tapable reste la
 * boîte, elle seule.
 */
import * as React from "react";
import { FIXTURES, SEAT_D, SEAT_PAD, SEAT_W, seatSlots } from "@/lib/forneria/salle/plan";
import type { RoomFixtureType, RoomShape } from "@/lib/forneria/types";

const HAIR = { vectorEffect: "non-scaling-stroke" as const };

/* -------------------------------------------------------------------------- */
/* Les tables                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Un plateau et ses chaises. `bg` / `ring` viennent de l'état du ticket : c'est
 * le plateau qui porte la couleur, jamais les chaises — du mobilier qui
 * changerait de teinte à chaque envoi en cuisine brouillerait la lecture.
 */
export function TableGlyph({
  shape,
  seats,
  w,
  h,
  bg,
  fg,
  ring,
  accent,
}: {
  shape: RoomShape;
  seats: number;
  w: number;
  h: number;
  bg: string;
  fg: string;
  ring: string;
  accent?: boolean;
}) {
  const slots = React.useMemo(() => seatSlots(shape, seats, w, h), [shape, seats, w, h]);
  const round = shape === "round";
  const r = Math.min(1.6, Math.min(w, h) * 0.16);
  const stroke = accent ? "var(--tomato-500)" : ring;

  const plate = round ? (
    <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={bg} stroke={stroke} strokeWidth={accent ? 3 : 2} {...HAIR} />
  ) : (
    <rect x={0} y={0} width={w} height={h} rx={r} ry={r} fill={bg} stroke={stroke} strokeWidth={accent ? 3 : 2} {...HAIR} />
  );

  // Le liseré intérieur : c'est lui qui donne l'épaisseur d'un plateau plutôt
  // qu'un aplat, et il reste lisible sur les états sombres comme sur le blanc.
  const inlay = round ? (
    <ellipse cx={w / 2} cy={h / 2} rx={Math.max(0.4, w / 2 - 1.1)} ry={Math.max(0.4, h / 2 - 1.1)} fill="none" stroke={fg} strokeOpacity={0.18} strokeWidth={1} {...HAIR} />
  ) : (
    <rect x={1.1} y={1.1} width={Math.max(0.6, w - 2.2)} height={Math.max(0.6, h - 2.2)} rx={Math.max(0, r - 0.6)} fill="none" stroke={fg} strokeOpacity={0.18} strokeWidth={1} {...HAIR} />
  );

  return (
    <Canvas w={w} h={h} pad={SEAT_PAD}>
      {slots.map((s, i) => (
        <g key={i} transform={`translate(${s.x} ${s.y}) rotate(${s.a})`}>
          <rect x={-SEAT_W / 2} y={-SEAT_D / 2} width={SEAT_W} height={SEAT_D} rx={0.8} fill="var(--stone-200)" stroke="var(--stone-400)" strokeWidth={1} {...HAIR} />
          <rect x={-SEAT_W / 2} y={-SEAT_D / 2} width={SEAT_W} height={SEAT_D * 0.36} rx={0.6} fill="var(--stone-400)" />
        </g>
      ))}
      {plate}
      {inlay}
    </Canvas>
  );
}

/* -------------------------------------------------------------------------- */
/* Le décor                                                                    */
/* -------------------------------------------------------------------------- */

/** Le décor : chaque type a son dessin, aucun n'est un rectangle nu. */
export function FixtureGlyph({ type, w, h, selected }: { type: RoomFixtureType; w: number; h: number; selected?: boolean }) {
  // La porte a besoin de place pour son quart de cercle, le bar pour ses
  // tabourets ; le reste tient dans sa boîte.
  const pad = type === "porte" ? Math.max(w, h) : type === "bar" ? 4 : 0.4;
  return (
    <Canvas w={w} h={h} pad={pad}>
      <Drawing type={type} w={w} h={h} />
      {selected && <rect x={0} y={0} width={w} height={h} rx={0.8} fill="none" stroke="var(--tomato-500)" strokeWidth={3} strokeDasharray="5 3" {...HAIR} />}
    </Canvas>
  );
}

function Drawing({ type, w, h }: { type: RoomFixtureType; w: number; h: number }) {
  const hatch = React.useId();
  const base = FIXTURES[type].fill;
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  const horiz = w >= h;

  switch (type) {
    // Un mur se lit à son plein et à ses hachures — la convention du plan
    // d'architecte, celle que tout le monde reconnaît sans légende.
    case "mur":
      return (
        <>
          <defs>
            <pattern id={hatch} width="1.8" height="1.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="1.8" stroke="rgba(252,248,240,.28)" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect x={0} y={0} width={w} height={h} fill="var(--ink-900)" />
          <rect x={0} y={0} width={w} height={h} fill={`url(#${hatch})`} />
        </>
      );

    // La porte, c'est l'ouverture ET son débattement : le quart de cercle dit
    // au pizzaiolo l'espace qu'il ne peut pas meubler.
    case "porte": {
      const sw = Math.max(0.5, short * 0.35);
      return horiz ? (
        <>
          <rect x={0} y={0} width={w} height={h} fill="var(--cream-50)" stroke="var(--ink-900)" strokeWidth={1.5} {...HAIR} />
          <path d={`M ${w} ${h / 2} A ${w} ${w} 0 0 1 ${0} ${h / 2 + w}`} fill="none" stroke="var(--ink-700)" strokeOpacity={0.45} strokeWidth={1} strokeDasharray="4 4" {...HAIR} />
          <line x1={0} y1={h / 2} x2={0} y2={h / 2 + w * 0.96} stroke="var(--ink-800)" strokeWidth={sw} strokeLinecap="round" />
        </>
      ) : (
        <>
          <rect x={0} y={0} width={w} height={h} fill="var(--cream-50)" stroke="var(--ink-900)" strokeWidth={1.5} {...HAIR} />
          <path d={`M ${w / 2} ${h} A ${h} ${h} 0 0 0 ${w / 2 + h} ${0}`} fill="none" stroke="var(--ink-700)" strokeOpacity={0.45} strokeWidth={1} strokeDasharray="4 4" {...HAIR} />
          <line x1={w / 2} y1={0} x2={w / 2 + h * 0.96} y2={0} stroke="var(--ink-800)" strokeWidth={sw} strokeLinecap="round" />
        </>
      );
    }

    // La fenêtre : l'ouverture claire dans le mur, et le trait du vitrage.
    case "fenetre":
      return (
        <>
          <rect x={0} y={0} width={w} height={h} fill="var(--cream-50)" stroke="var(--ink-900)" strokeWidth={1.5} {...HAIR} />
          {horiz ? (
            <line x1={0.4} y1={h / 2} x2={w - 0.4} y2={h / 2} stroke="var(--ink-800)" strokeWidth={1.5} {...HAIR} />
          ) : (
            <line x1={w / 2} y1={0.4} x2={w / 2} y2={h - 0.4} stroke="var(--ink-800)" strokeWidth={1.5} {...HAIR} />
          )}
        </>
      );

    // Le bar : le plan de comptoir en bandeau, la zone de service derrière, et
    // les tabourets alignés du côté client.
    case "bar": {
      const band = Math.min(3, short * 0.34);
      const stools = Math.max(0, Math.floor(long / 5.5));
      const gap = long / (stools || 1);
      return (
        <>
          <rect x={0} y={0} width={w} height={h} rx={1} fill={base} stroke="var(--stone-400)" strokeWidth={1.5} {...HAIR} />
          <rect
            x={horiz ? 0 : 0}
            y={0}
            width={horiz ? w : band}
            height={horiz ? band : h}
            rx={1}
            fill="var(--ink-900)"
            fillOpacity={0.1}
          />
          {Array.from({ length: stools }, (_, i) => {
            const at = gap * (i + 0.5);
            const cx = horiz ? at : -2.2;
            const cy = horiz ? -2.2 : at;
            return <circle key={i} cx={cx} cy={cy} r={1.7} fill="var(--stone-200)" stroke="var(--stone-400)" strokeWidth={1} {...HAIR} />;
          })}
        </>
      );
    }

    // Le comptoir : le plan de service, et la caisse posée dessus.
    case "comptoir": {
      const band = Math.min(2.6, short * 0.3);
      const box = Math.min(3.2, short * 0.5);
      return (
        <>
          <rect x={0} y={0} width={w} height={h} rx={1} fill={base} stroke="var(--stone-400)" strokeWidth={1.5} {...HAIR} />
          <rect x={horiz ? 0.6 : 0.6} y={0.6} width={horiz ? w - 1.2 : band} height={horiz ? band : h - 1.2} rx={0.7} fill="var(--cream-300)" />
          <rect
            x={horiz ? w - box - 1.4 : (w - box) / 2}
            y={horiz ? (h - box) / 2 : h - box - 1.4}
            width={box}
            height={box}
            rx={0.5}
            fill="var(--ink-900)"
            fillOpacity={0.55}
          />
        </>
      );
    }

    // L'escalier : ses marches, et la flèche qui dit par où ça monte.
    case "escalier": {
      const steps = Math.max(2, Math.round(long / 2.6));
      const step = long / steps;
      return (
        <>
          <rect x={0} y={0} width={w} height={h} rx={0.6} fill={base} stroke="var(--stone-400)" strokeWidth={1.5} {...HAIR} />
          {Array.from({ length: steps - 1 }, (_, i) => {
            const at = step * (i + 1);
            return horiz ? (
              <line key={i} x1={at} y1={0.5} x2={at} y2={h - 0.5} stroke="var(--stone-400)" strokeWidth={1} {...HAIR} />
            ) : (
              <line key={i} x1={0.5} y1={at} x2={w - 0.5} y2={at} stroke="var(--stone-400)" strokeWidth={1} {...HAIR} />
            );
          })}
          <path
            d={
              horiz
                ? `M ${w * 0.2} ${h / 2} L ${w * 0.8} ${h / 2} M ${w * 0.8 - short * 0.22} ${h / 2 - short * 0.22} L ${w * 0.8} ${h / 2} L ${w * 0.8 - short * 0.22} ${h / 2 + short * 0.22}`
                : `M ${w / 2} ${h * 0.8} L ${w / 2} ${h * 0.2} M ${w / 2 - short * 0.22} ${h * 0.2 + short * 0.22} L ${w / 2} ${h * 0.2} L ${w / 2 + short * 0.22} ${h * 0.2 + short * 0.22}`
            }
            fill="none"
            stroke="var(--stone-500)"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...HAIR}
          />
        </>
      );
    }

    // La plante : un buisson vu de dessus, le seul objet rond et vivant du plan.
    case "plante": {
      const cx = w / 2;
      const cy = h / 2;
      const r = short / 2;
      return (
        <>
          <circle cx={cx} cy={cy} r={r} fill={base} />
          {[0, 72, 144, 216, 288].map((a) => {
            const rad = (a * Math.PI) / 180;
            return <circle key={a} cx={cx + Math.sin(rad) * r * 0.42} cy={cy - Math.cos(rad) * r * 0.42} r={r * 0.44} fill="var(--basil-500)" fillOpacity={0.32} />;
          })}
          <circle cx={cx} cy={cy} r={r * 0.3} fill="var(--basil-600)" fillOpacity={0.55} />
        </>
      );
    }

    // Les WC : la cuvette et le lavabo, reconnaissables sans lire le mot.
    case "wc": {
      const u = short / 10;
      return (
        <>
          <rect x={0} y={0} width={w} height={h} rx={0.8} fill={base} stroke="var(--stone-400)" strokeWidth={1.5} {...HAIR} />
          <rect x={w / 2 - u * 1.6} y={h * 0.18} width={u * 3.2} height={u * 1.4} rx={0.4} fill="var(--cream-50)" stroke="var(--stone-400)" strokeWidth={1} {...HAIR} />
          <ellipse cx={w / 2} cy={h * 0.18 + u * 3.2} rx={u * 2} ry={u * 2.4} fill="var(--cream-50)" stroke="var(--stone-400)" strokeWidth={1} {...HAIR} />
          <rect x={w * 0.12} y={h * 0.68} width={u * 3} height={u * 2.2} rx={u} fill="var(--cream-50)" stroke="var(--stone-400)" strokeWidth={1} {...HAIR} />
        </>
      );
    }
  }
}

/* -------------------------------------------------------------------------- */

/**
 * Le cadre commun : un SVG calé sur la boîte de l'objet, élargi de `pad` pour
 * laisser sortir chaises et tabourets. `overflow: visible` fait le reste, et
 * `pointerEvents: none` garantit que ce qui déborde ne vole aucun geste.
 */
function Canvas({ w, h, pad, children }: { w: number; h: number; pad: number; children: React.ReactNode }) {
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`}
      preserveAspectRatio="none"
      style={{
        position: "absolute",
        left: `${(-pad / w) * 100}%`,
        top: `${(-pad / h) * 100}%`,
        width: `${((w + pad * 2) / w) * 100}%`,
        height: `${((h + pad * 2) / h) * 100}%`,
        overflow: "visible",
        pointerEvents: "none",
      }}
    >
      {children}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Les aperçus de la palette                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Ce qu'on voit dans la palette doit être ce qu'on posera sur le plan : une
 * vignette abstraite obligerait à poser l'objet pour découvrir sa tête.
 */
export function TablePreview({ shape, seats, w, h, size = 34 }: { shape: RoomShape; seats: number; w: number; h: number; size?: number }) {
  const s = size / (Math.max(w, h) + SEAT_PAD * 2);
  return (
    <span style={{ position: "relative", display: "block", width: w * s, height: h * s }}>
      <TableGlyph shape={shape} seats={seats} w={w} h={h} bg="#fff" fg="var(--ink-900)" ring="var(--stone-400)" />
    </span>
  );
}

export function FixturePreview({ type, size = 34 }: { type: RoomFixtureType; size?: number }) {
  const { w, h } = FIXTURES[type];
  // La porte a son débattement, le bar ses tabourets : on les compte dans
  // l'encombrement, sinon l'aperçu déborderait de sa tuile.
  const extra = type === "porte" ? Math.max(w, h) : type === "bar" ? 8 : 0;
  const s = size / (Math.max(w, h) + extra);
  return (
    <span style={{ position: "relative", display: "block", width: w * s, height: Math.max(2, h * s) }}>
      <FixtureGlyph type={type} w={w} h={h} />
    </span>
  );
}
