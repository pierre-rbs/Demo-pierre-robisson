"use client";
/**
 * Guide « Relier ton imprimante » — les scènes animées, une par étape et une
 * par question. Chacune se dessine sur une scène fixe de 788 × 262 px
 * (`Stage`) que le composant ajuste à la largeur disponible : les positions
 * sont en pixels de cette scène. Une scène se remonte à chaque étape (clé
 * côté PrinterGuide) : son animation repart.
 *
 * Tout est décoratif (role="img" + aria-label sur la scène) : le texte de
 * l'étape dit la même chose, les lecteurs d'écran n'ont pas à lire les dessins.
 */
import * as React from "react";
import s from "./PrinterGuide.module.css";
import type { GuideScene, SetupInfo } from "@/lib/forneria/printer-guide";

const W = 788;
const H = 262;
const INK = "#2b2018";
const TOMATO = "#c73a1d";
const MUTED = "#7a6a5c";
const BASIL = "#2f5d3a";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

/** La scène, mise à l'échelle de son conteneur (jamais plus de 120 %), centrée. */
export function Stage({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState({ scale: 1, left: 0 });
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      const scale = Math.min(1.2, w / W);
      setBox({ scale, left: Math.max(0, (w - W * scale) / 2) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} role="img" aria-label={label} style={{ position: "relative", width: "100%", height: H * box.scale, borderRadius: 20, overflow: "hidden", background: "#ece4d6" }}>
      <div className={s.stage} style={{ position: "absolute", left: box.left, top: 0, transform: `scale(${box.scale})` }}>
        {children}
      </div>
    </div>
  );
}

function Lines({ n = 3 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={cx(s.line, i === n - 2 && s.lineShort)} />
      ))}
    </>
  );
}

/** L'imprimante de tickets : le papier sort en boucle. `sheet` : une longue fiche à la place du ticket. */
function Printer({
  x,
  y,
  mark = "",
  delay = 0,
  word,
  sheet,
  feed = false,
  wide = false,
}: {
  x: number;
  y: number;
  mark?: string;
  delay?: number;
  word?: string;
  sheet?: React.ReactNode;
  feed?: boolean;
  wide?: boolean;
}) {
  return (
    <span className={s.printer} style={{ left: x, top: y, width: wide ? 230 : 170 }}>
      <span className={s.paperwin} style={sheet ? { top: -50, height: 151 } : undefined}>
        <span className={s.ticket} style={{ animationDelay: `${delay}s`, ...(sheet ? { height: 146, gap: 6, padding: "12px 14px" } : {}) }}>
          {sheet ?? (
            <>
              {word && <span className={s.ticketWord}>{word}</span>}
              <Lines n={word ? 2 : 4} />
            </>
          )}
        </span>
      </span>
      <span className={s.pbody}>
        <span className={s.pslot} />
        {mark && <span className={s.pbrand}>{mark}</span>}
        <span className={cx(s.pbtn, feed && s.pulse)} />
        <span className={s.pled} />
      </span>
    </span>
  );
}

function Monitor({ x, y, children }: { x: number; y: number; children?: React.ReactNode }) {
  return (
    <>
      <span className={s.monitor} style={{ left: x, top: y }}>
        <span className={s.screen}>{children}</span>
      </span>
      <span className={s.stand} style={{ left: x + 88, top: y + 146 }} />
      <span className={s.foot} style={{ left: x + 55, top: y + 166 }} />
    </>
  );
}

function Modem({ x, y }: { x: number; y: number }) {
  return (
    <span className={cx(s.modem, s.fadein)} style={{ left: x, top: y }}>
      <span className={s.modemLed} style={{ left: 22 }} />
      <span className={s.modemLed} style={{ left: 40, animationDelay: ".3s" }} />
      <span className={s.modemLed} style={{ left: 58, animationDelay: ".6s" }} />
      <span className={s.modemName}>BOX</span>
    </span>
  );
}

function Cable({ d, color = INK, width = 5, className }: { d: string; color?: string; width?: number; className?: string }) {
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }} aria-hidden="true">
      <path className={cx(s.dash, className)} d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" />
    </svg>
  );
}

/** Le curseur qui vient cliquer en (x, y), et l'onde du clic. */
function Cursor({ x, y }: { x: number; y: number }) {
  return (
    <>
      <span className={s.ripple} style={{ left: x + 6, top: y + 6 }} />
      <svg className={s.cur} style={{ left: x, top: y }} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.6 L12 13.8 L19 13.8 Z" fill={INK} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </>
  );
}

function Win({ x, y, w, h, title, children }: { x: number; y: number; w: number; h: number; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className={cx(s.win, s.fadein)} style={{ left: x, top: y, width: w, height: h }}>
      <span className={s.winbar}>
        <span className={s.dot} />
        <span className={s.dot} />
        <span className={s.dot} />
        <span style={{ marginLeft: 8, flexGrow: 1, minWidth: 0, display: "flex" }}>{title}</span>
      </span>
      {children}
    </span>
  );
}

const PrinterIcon = ({ color = MUTED }: { color?: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9V3h12v6" />
    <rect x="3" y="9" width="18" height="8" rx="2" />
    <path d="M6 14h12v7H6z" />
  </svg>
);

const Check = ({ size = 14, stroke = 3 }: { size?: number; stroke?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const row = (top: number, bold = false): React.CSSProperties => ({ position: "absolute", left: 24, right: 24, top, height: 46, display: "flex", alignItems: "center", gap: 12, fontSize: 14, fontWeight: bold ? 800 : 600 });

/* ---------------------------------------------------------------- Étapes */

function Usb({ info }: { info: SetupInfo }) {
  return (
    <>
      <Monitor x={110} y={34}>
        <span style={{ position: "absolute", left: 14, top: 14, right: 14, height: 10, borderRadius: 5, background: "#ece4d6" }} />
        <span style={{ position: "absolute", left: 14, top: 34, width: "60%", height: 10, borderRadius: 5, background: "#ece4d6" }} />
        <span className={s.pop} style={{ position: "absolute", left: 14, bottom: 14, padding: "5px 10px", borderRadius: 999, background: "#e5efe6", color: BASIL, fontSize: 12, fontWeight: 800, animationDelay: "1.3s" }}>
          Imprimante détectée
        </span>
      </Monitor>
      <Cable d="M 330 140 C 420 140 430 205 520 205" />
      <Printer x={500} y={44} mark={info.mark} delay={1.4} />
      <span className={s.cap} style={{ left: 372, top: 216 }}>Câble USB</span>
    </>
  );
}

function DefaultPrinter() {
  return (
    <>
      <Win x={144} y={14} w={500} h={234} title="Paramètres › Imprimantes et scanners">
        <span style={{ position: "relative", display: "block", height: 200 }}>
          <span className={s.hl} />
          <span style={{ position: "absolute", left: 24, top: 16, fontSize: 11.5, fontWeight: 800, letterSpacing: ".1em", color: MUTED }}>IMPRIMANTES</span>
          <span style={row(48)}><PrinterIcon />Microsoft Print to PDF</span>
          <span style={row(98, true)}>
            <PrinterIcon color={TOMATO} />
            <span style={{ flexGrow: 1 }}>Imprimante de tickets</span>
            <span className={s.pop} style={{ padding: "4px 10px", borderRadius: 999, background: BASIL, color: "#fff", fontSize: 11.5, fontWeight: 800, animationDelay: "1.9s" }}>Par défaut</span>
          </span>
          <span style={row(148)}><PrinterIcon />Imprimante du bureau</span>
        </span>
      </Win>
      <Cursor x={566} y={166} />
    </>
  );
}

function Kiosk() {
  const field: React.CSSProperties = { flexGrow: 1, minWidth: 0, padding: "9px 10px", borderRadius: 8, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden" };
  return (
    <>
      <Win x={104} y={16} w={580} h={230} title="Propriétés de Google Chrome">
        <span style={{ display: "flex", flexDirection: "column", gap: 14, padding: "16px 24px" }}>
          <span style={{ display: "flex", gap: 18, borderBottom: "1px solid #efe7da", fontSize: 13 }}>
            <span style={{ fontWeight: 800, paddingBottom: 8, borderBottom: `2px solid ${TOMATO}`, marginBottom: -1 }}>Raccourci</span>
            <span style={{ color: MUTED, paddingBottom: 8 }}>Général</span>
            <span style={{ color: MUTED, paddingBottom: 8 }}>Compatibilité</span>
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ flex: "none", width: 70, fontSize: 13, fontWeight: 700 }}>Cible :</span>
            <span className={s.mono} style={{ ...field, border: `2px solid ${TOMATO}` }}>
              &quot;…\Chrome\Application\chrome.exe&quot;
              <span className={s.typing} style={{ color: TOMATO, fontWeight: 700 }}>&nbsp;--kiosk-printing</span>
            </span>
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ flex: "none", width: 70, fontSize: 13, fontWeight: 700, color: MUTED }}>Démarrer :</span>
            <span className={s.mono} style={{ ...field, border: "1px solid #e4dccf", color: MUTED }}>&quot;…\Chrome\Application&quot;</span>
          </span>
          <span style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <span className={cx(s.winbtn, s.pulse)} style={{ background: INK, color: "#fff" }}>OK</span>
            <span className={s.winbtn}>Annuler</span>
          </span>
        </span>
      </Win>
      <Cursor x={524} y={208} />
    </>
  );
}

function Toggles() {
  const r: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, padding: "10px 0", borderTop: "1px solid #efe7da" };
  return (
    <>
      <Win x={134} y={16} w={520} h={230} title="Forneria › Réglages › Caisse & cuisine">
        <span style={{ display: "flex", flexDirection: "column", gap: 10, padding: "16px 22px" }}>
          <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 15, fontWeight: 600 }}>Bons de commande en cuisine</span>
          <span style={r}><span style={{ fontSize: 14, fontWeight: 700 }}>Imprimer un bon pour chaque commande</span><span className={cx(s.sw, s.sw1)} /></span>
          <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13, fontWeight: 600, color: MUTED, marginTop: 4 }}>Branchée sur le PC du comptoir</span>
          <span style={r}><span style={{ fontSize: 14, fontWeight: 700 }}>Ce PC imprime les bons</span><span className={cx(s.sw, s.sw2)} /></span>
        </span>
      </Win>
      <Cursor x={606} y={202} />
    </>
  );
}

function TestPrint({ info }: { info: SetupInfo }) {
  return (
    <>
      <Win x={60} y={56} w={320} h={150} title="Caisse & cuisine">
        <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10, padding: "20px 22px" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 14px", border: `2px solid ${INK}`, borderRadius: 10, fontSize: 13, fontWeight: 800 }}>
            <PrinterIcon color={INK} />
            Imprimer un bon de test
          </span>
          <span className={s.fadein} style={{ fontSize: 12, fontWeight: 700, color: BASIL, animationDelay: "1.3s" }}>Envoyé : il sort dans quelques secondes.</span>
        </span>
      </Win>
      <Cable d="M 390 130 C 440 130 450 180 500 180" color={TOMATO} width={4} />
      <Printer x={510} y={44} mark={info.mark} delay={1.2} word="TEST" />
      <Cursor x={184} y={126} />
    </>
  );
}

function Lan({ info }: { info: SetupInfo }) {
  return (
    <>
      <Printer x={130} y={44} mark={info.mark} delay={1} />
      <Cable d="M 300 205 C 400 205 420 141 500 141" />
      <Modem x={500} y={110} />
      <span className={s.cap} style={{ left: 330, top: 218 }}>Câble réseau (prise RJ45)</span>
    </>
  );
}

function StatusSheet({ model, highlight }: { model: string; highlight: "ip" | "model" }) {
  const hot: React.CSSProperties = { fontSize: 10.5, fontWeight: 700, color: "#9e2c15", border: `2px solid ${TOMATO}`, borderRadius: 5, padding: "3px 5px" };
  return (
    <>
      <span className={s.mono} style={{ fontSize: 9.5, fontWeight: 700, textAlign: "center" }}>{highlight === "ip" ? model : "PRINTER STATUS"}</span>
      <span className={cx(s.line, s.lineShort)} />
      {highlight === "model" ? <span className={s.mono} style={hot}>Model : {model}</span> : <span className={s.mono} style={{ fontSize: 9 }}>Printer Status</span>}
      <span className={s.line} />
      {highlight === "ip" ? <span className={s.mono} style={hot}>IP Address : 192.168.1.35</span> : <span className={s.mono} style={{ fontSize: 9.5 }}>IP : 192.168.1.35</span>}
      <span className={cx(s.line, s.lineShort)} />
    </>
  );
}

function IpSheet({ info }: { info: SetupInfo }) {
  return (
    <>
      <Printer x={279} y={70} wide feed mark={info.mark} delay={0.8} sheet={<StatusSheet model={info.sheet ?? ""} highlight="ip" />} />
      <Cable d="M 212 222 C 250 222 270 238 296 238" color={TOMATO} width={3} />
      <span className={cx(s.cap, s.capHot)} style={{ left: 40, top: 205 }}>Bouton FEED</span>
      <span className={cx(s.cap, s.fadein)} style={{ left: 548, top: 60, animationDelay: "1.6s" }}>Note l&apos;adresse IP</span>
    </>
  );
}

function WebConfig({ info }: { info: SetupInfo }) {
  const bone = (w: string, h = 9, bg = "#ece4d6"): React.CSSProperties => ({ display: "block", height: h, width: w, borderRadius: 5, background: bg });
  return (
    <Win
      x={114}
      y={12}
      w={560}
      h={238}
      title={
        <span className={s.mono} style={{ flexGrow: 1, height: 22, borderRadius: 6, background: "#fff", border: "1px solid #e4dccf", display: "flex", alignItems: "center", padding: "0 10px", fontSize: 12, fontWeight: 500, color: INK }}>
          <span className={s.typing}>http://192.168.1.35</span>
        </span>
      }
    >
      <span style={{ display: "flex", height: 204 }}>
        <span style={{ flex: "none", width: 190, background: "#f7f3ed", borderRight: "1px solid #efe7da", padding: "14px 12px", display: "flex", flexDirection: "column", gap: 7, fontSize: 12.5 }}>
          <span style={{ fontWeight: 800, marginBottom: 4 }}>{info.mark} Web Config</span>
          <span style={{ color: MUTED }}>Informations</span>
          <span style={{ color: MUTED }}>Réseau</span>
          <span className={s.fadein} style={{ animationDelay: "2s" }}>
            <span className={s.pulse} style={{ display: "block", padding: "6px 8px", borderRadius: 6, background: "#fbe3dc", color: "#9e2c15", fontWeight: 800 }}>{info.menu}</span>
          </span>
          <span style={{ color: MUTED }}>Mot de passe</span>
        </span>
        <span className={s.fadein} style={{ flexGrow: 1, padding: 18, display: "flex", flexDirection: "column", gap: 10, animationDelay: "1s" }}>
          <span style={bone("55%", 11, "#e0d6c7")} />
          <span style={bone("85%")} />
          <span style={bone("70%")} />
          <span style={bone("78%")} />
        </span>
      </span>
    </Win>
  );
}

function Key({ info, url }: { info: SetupInfo; url: string }) {
  return (
    <>
      <Win x={104} y={16} w={580} h={230} title="Forneria › Réglages › Caisse & cuisine">
        <span style={{ display: "flex", flexDirection: "column", gap: 14, padding: "18px 22px" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 14.5, fontWeight: 800 }}>{info.name}</span>
            <span style={{ padding: "3px 8px", borderRadius: 999, background: "#f1ebe2", fontSize: 11, fontWeight: 800, color: "#4a3c31" }}>{info.menu}</span>
          </span>
          <span style={{ alignSelf: "flex-start", padding: "9px 14px", borderRadius: 9, background: TOMATO, color: "#fff", fontSize: 12.5, fontWeight: 800 }}>Créer mon adresse</span>
          <span className={s.fadein} style={{ display: "flex", gap: 8, alignItems: "center", animationDelay: "1.1s" }}>
            <span className={s.mono} style={{ flexGrow: 1, minWidth: 0, padding: "9px 10px", border: "1px solid #d9cfc0", borderRadius: 8, background: "#f7f3ed", fontSize: 11.5, whiteSpace: "nowrap", overflow: "hidden" }}>{url}</span>
            <span style={{ position: "relative", flex: "none", width: 96, height: 36, border: `1.5px solid ${INK}`, borderRadius: 8, fontSize: 12.5, fontWeight: 800 }}>
              <span className={s.swapA} style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>Copier</span>
              <span className={s.swapB} style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 5, color: BASIL }}>
                <Check />
                Copié
              </span>
            </span>
          </span>
          <span style={{ fontSize: 12, color: MUTED }}>Garde cette adresse secrète : elle donne accès à tes bons.</span>
        </span>
      </Win>
      <Cursor x={628} y={164} />
    </>
  );
}

function Paste({ info, url }: { info: SetupInfo; url: string }) {
  return (
    <>
      <Win x={114} y={12} w={560} h={238} title={`${info.mark} Web Config › ${info.menu}`}>
        <span style={{ display: "flex", flexDirection: "column", gap: 12, padding: "16px 24px", fontSize: 13 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ position: "relative", flex: "none", width: 20, height: 20, border: `2px solid ${INK}`, borderRadius: 5 }}>
              <span className={s.pop} style={{ position: "absolute", inset: -2, borderRadius: 5, background: BASIL, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", animationDelay: ".6s" }}>
                <Check size={13} stroke={3.4} />
              </span>
            </span>
            <span style={{ fontWeight: 800 }}>Activer</span>
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ flex: "none", width: 92, fontWeight: 800 }}>{info.field}</span>
            <span className={s.mono} style={{ flexGrow: 1, minWidth: 0, padding: "8px 10px", border: `2px solid ${TOMATO}`, borderRadius: 8, fontSize: 11.5, whiteSpace: "nowrap", overflow: "hidden" }}>
              <span className={s.typing} style={{ animationDelay: "1s" }}>{url}</span>
            </span>
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ flex: "none", width: 92, fontWeight: 800 }}>Intervalle</span>
            <span className={cx(s.mono, s.fadein)} style={{ padding: "8px 12px", border: "1px solid #d9cfc0", borderRadius: 8, fontSize: 12, animationDelay: "2.4s" }}>5 secondes</span>
          </span>
          <span style={{ display: "flex", justifyContent: "flex-end" }}>
            <span className={s.pulse} style={{ padding: "9px 18px", borderRadius: 8, background: INK, color: "#fff", fontWeight: 800 }}>Enregistrer</span>
          </span>
        </span>
      </Win>
      <Cursor x={606} y={210} />
    </>
  );
}

/* ------------------------------------------------------------- Questions */

function Cables() {
  return (
    <>
      <Monitor x={40} y={20} />
      <Modem x={590} y={70} />
      <Cable d="M 309 180 C 280 180 300 110 262 96" color={TOMATO} width={6} className={s.glowA} />
      <Cable d="M 479 180 C 540 180 540 104 590 102" width={6} className={s.glowB} />
      <Printer x={309} y={40} />
      <span className={cx(s.cap, s.capHot, s.glowA)} style={{ left: 40, top: 212 }}>Vers l&apos;ordinateur : câble USB</span>
      <span className={cx(s.cap, s.glowB)} style={{ left: 530, top: 212 }}>Vers la box : câble réseau</span>
    </>
  );
}

function Label() {
  const bar = (w: number) => ({ display: "block", width: w, background: INK });
  return (
    <>
      <span className={s.fadein} style={{ position: "absolute", left: 214, top: 18, width: 360, height: 186, borderRadius: 18, background: "#fff", border: "2px solid #d9cfc0", padding: "20px 26px", display: "flex", flexDirection: "column", gap: 8, animationDelay: ".2s" }}>
        <span style={{ fontFamily: "var(--font-display)", fontSize: 30, fontWeight: 700, letterSpacing: ".12em" }}>EPSON</span>
        <span className={s.mono} style={{ fontSize: 14, fontWeight: 700 }}>Model : TM-m30III</span>
        <span className={s.mono} style={{ fontSize: 12, color: MUTED }}>S/N : X4NH012345</span>
        <span style={{ display: "flex", gap: 3, height: 28, marginTop: 4 }}>
          {[3, 1, 4, 2, 1, 3, 2, 4, 1, 2, 3, 1, 4, 2, 3].map((w, i) => (
            <span key={i} style={bar(w)} />
          ))}
        </span>
      </span>
      <span className={s.scan} style={{ position: "absolute", left: 190, top: 6, width: 150, height: 150 }}>
        <span style={{ position: "absolute", left: 0, top: 0, width: 104, height: 104, borderRadius: "50%", border: `7px solid ${INK}`, background: "rgba(255,255,255,.25)" }} />
        <span style={{ position: "absolute", left: 88, top: 94, width: 16, height: 58, borderRadius: 8, background: INK, transform: "rotate(-45deg)" }} />
      </span>
      <span className={s.cap} style={{ left: 214, top: 218 }}>Exemple : l&apos;étiquette sous une Epson — retourne l&apos;imprimante</span>
    </>
  );
}

function Feed({ brand }: { brand: "epson" | "star" }) {
  return (
    <>
      <Printer x={279} y={70} wide feed mark={brand === "star" ? "STAR" : "EPSON"} delay={0.2} sheet={<StatusSheet model={brand === "star" ? "mC-Print3" : "TM-m30III"} highlight="model" />} />
      <Cable d="M 212 222 C 250 222 270 238 296 238" color={TOMATO} width={3} />
      <span className={cx(s.cap, s.capHot)} style={{ left: 40, top: 205 }}>Bouton FEED</span>
      <span className={s.cap} style={{ left: 530, top: 60, whiteSpace: "normal", width: 220, borderRadius: 14, lineHeight: 1.35 }}>Éteins-la, maintiens FEED, rallume-la : elle imprime sa fiche</span>
    </>
  );
}

function Match({ mark }: { mark: string }) {
  return (
    <>
      <span className={s.spin} style={{ position: "absolute", left: 274, top: 6, width: 240, height: 240, borderRadius: "50%", border: "3px dashed #d3c8b8" }} />
      <Printer x={309} y={40} mark={mark} delay={0.3} word="OK" />
      <span className={s.pop} style={{ position: "absolute", left: 460, top: 20, width: 72, height: 72, borderRadius: "50%", background: BASIL, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", animationDelay: ".5s", boxShadow: "0 10px 24px rgba(47,93,58,.35)" }}>
        <Check size={36} />
      </span>
    </>
  );
}

function Choose() {
  return (
    <>
      <Monitor x={60} y={34} />
      <Printer x={309} y={44} delay={0.3} />
      <Modem x={560} y={110} />
      <span className={s.pop} style={{ position: "absolute", left: 452, top: 24, width: 64, height: 64, borderRadius: "50%", background: TOMATO, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-display)", fontSize: 34, fontWeight: 700, animationDelay: ".4s" }}>?</span>
    </>
  );
}

/* ---------------------------------------------------------------- Aiguillage */

export type SceneId = GuideScene | "cables" | "label" | "feed" | "match" | "choose";

export function PrinterScene({ id, info, url, brand, label }: { id: SceneId; info: SetupInfo; url: string; brand?: "epson" | "star"; label: string }) {
  const body = (() => {
    switch (id) {
      case "usb": return <Usb info={info} />;
      case "defaultp": return <DefaultPrinter />;
      case "kiosk": return <Kiosk />;
      case "toggle": return <Toggles />;
      case "test": return <TestPrint info={info} />;
      case "lan": return <Lan info={info} />;
      case "ipsheet": return <IpSheet info={info} />;
      case "webconfig": return <WebConfig info={info} />;
      case "key": return <Key info={info} url={url} />;
      case "paste": return <Paste info={info} url={url} />;
      case "cables": return <Cables />;
      case "label": return <Label />;
      case "feed": return <Feed brand={brand ?? "epson"} />;
      case "match": return <Match mark={info.mark} />;
      case "choose": return <Choose />;
    }
  })();
  return <Stage label={label}>{body}</Stage>;
}
