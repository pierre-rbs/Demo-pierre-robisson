"use client";
/**
 * Réglages › Caisse & cuisine — « Relier ton imprimante » : un guide animé qui
 * configure en même temps qu'il explique.
 *
 *  1. le choix : PC du comptoir, Epson en réseau, Star en réseau, ou « je ne
 *     sais pas » — trois questions en regardant l'imprimante (printer-guide.ts,
 *     recommendSetup), et le PC du comptoir dans le doute ;
 *  2. les étapes, une scène animée chacune (PrinterScenes.tsx) ; celles qui se
 *     jouent dans Forneria portent le vrai réglage (interrupteurs, adresse,
 *     bon de test) ;
 *  3. le suivi en direct : l'imprimante qui vient chercher ses bons se voit
 *     (pizzeria.printer_seen_at, getPrinterStatus), et le bon de test se suit
 *     jusqu'à « imprimé ».
 *
 * Déjà reliée (l'impression active, une imprimante déjà passée), la carte
 * s'ouvre sur son état, le guide à portée d'un clic.
 */
import * as React from "react";
import { ArrowLeft, ArrowRight, Check, Copy, HelpCircle, Lightbulb, Loader2, Monitor, Printer, RotateCcw, Wifi } from "lucide-react";
import { Badge, Button, Switch } from "../ui";
import s from "./PrinterGuide.module.css";
import { PrinterScene, type SceneId } from "./PrinterScenes";
import { getPrinterStatus, printTestTicket, type PrinterStatus } from "@/lib/forneria/actions/pos";
import {
  FINDER_BRANDS,
  FINDER_LINKS,
  FINDER_MODELS,
  KIOSK_FLAG,
  PRINTER_SETUPS,
  VIA_SETUP,
  isPrinterOnline,
  recommendSetup,
  seenLabel,
  type FinderAnswers,
  type FinderStep,
  type PrinterSetup,
  type PrinterVia,
} from "@/lib/forneria/printer-guide";

type Screen = "summary" | "choose" | "finder" | "guide" | "done";

export type PrinterControls = {
  print: boolean;
  onTogglePrint: (v: boolean) => void;
  station: boolean;
  setStation: (v: boolean) => void;
  keyValue: string | null;
  onGenerateKey: () => Promise<void>;
  epsonUrl: string;
  cloudprntUrl: string;
  busy: string;
  seenAt: string | null;
  seenVia: PrinterVia | null;
};

const text: React.CSSProperties = { margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.6, color: "var(--text-body)" };
const eyebrow: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--tomato-500)" };
const h2: React.CSSProperties = { margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 26, fontWeight: 600, lineHeight: 1.08, color: "var(--ink-900)" };
const PLACEHOLDER_URL: Record<"epson" | "star", string> = { epson: "https://forneria.fr/api/pos/epson/…", star: "https://forneria.fr/api/pos/cloudprnt/…" };
const VIA_LABEL: Record<PrinterVia, string> = { navigateur: "le PC du comptoir", epson: "l'Epson en réseau", star: "la Star en réseau" };
const SETUP_VIA: Record<PrinterSetup, PrinterVia> = { pc: "navigateur", epson: "epson", star: "star" };

function useCopy(): [string | null, (value: string, key: string) => void] {
  const [copied, setCopied] = React.useState<string | null>(null);
  const copy = React.useCallback((value: string, key: string) => {
    navigator.clipboard?.writeText(value).then(
      () => {
        setCopied(key);
        setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
      },
      () => undefined,
    );
  }, []);
  return [copied, copy];
}

/** Une ligne d'état en direct : attente (spinner), succès (coche), ou alerte. */
function LiveLine({ tone, children }: { tone: "wait" | "ok" | "warn"; children: React.ReactNode }) {
  const color = tone === "ok" ? "var(--basil-600)" : tone === "warn" ? "var(--tomato-600)" : "var(--text-muted)";
  return (
    <div role="status" style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 700, color }}>
      {tone === "wait" ? <Loader2 size={16} className={s.spinFast} /> : tone === "ok" ? <Check size={16} /> : <HelpCircle size={16} />}
      <span>{children}</span>
    </div>
  );
}

function CopyField({ value, copied, onCopy }: { value: string; copied: boolean; onCopy: () => void }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "stretch", flexWrap: "wrap" }}>
      <input
        readOnly
        value={value}
        aria-label="Adresse à coller dans l'imprimante"
        onFocus={(e) => e.currentTarget.select()}
        style={{ flex: 1, minWidth: 220, fontFamily: "var(--font-mono, monospace)", fontSize: 12.5, padding: "10px 12px", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", background: "var(--cream-100)", color: "var(--ink-900)" }}
      />
      <Button variant="outline" onClick={onCopy} iconLeft={copied ? <Check size={15} /> : <Copy size={15} />}>
        {copied ? "Copié" : "Copier"}
      </Button>
    </div>
  );
}

function ChoiceCard({ icon, title, pitch, badges, onClick, dashed = false, className }: { icon: React.ReactNode; title: string; pitch: string; badges: { label: string; strong?: boolean }[]; onClick: () => void; dashed?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${s.card} ${className ?? ""}`}
      style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 18, padding: "18px 20px", border: `1.5px ${dashed ? "dashed" : "solid"} ${dashed ? "#c9bca9" : "var(--border-hair)"}`, borderRadius: 18, background: dashed ? "var(--cream-50)" : "var(--surface-card)", textAlign: "left", fontFamily: "var(--font-text)", color: "var(--ink-900)" }}
    >
      <span style={{ flex: "none", width: 72, height: 72, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: dashed ? "var(--tomato-500)" : "#ece4d6", color: dashed ? "#fff" : "var(--ink-900)" }}>{icon}</span>
      <span style={{ flex: "1 1 180px", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
        <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 19, fontWeight: 600, lineHeight: 1.08 }}>{title}</span>
        <span style={{ fontSize: 13.5, lineHeight: 1.5, color: "var(--text-body)" }}>{pitch}</span>
        <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {badges.map((b) => (
            <span key={b.label} style={{ padding: "3px 9px", borderRadius: 999, background: b.strong ? "var(--basil-600)" : "var(--cream-200)", color: b.strong ? "#fff" : "var(--text-body)", fontSize: 11.5, fontWeight: 800 }}>
              {b.label}
            </span>
          ))}
        </span>
      </span>
    </button>
  );
}

function Option({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={s.opt}
      style={{ display: "flex", alignItems: "center", gap: 14, width: "100%", padding: "13px 16px", border: "1.5px solid var(--border-hair)", borderRadius: 14, background: "var(--surface-card)", textAlign: "left", fontFamily: "var(--font-text)", color: "var(--ink-900)" }}
    >
      <span style={{ display: "flex", flexDirection: "column", gap: 2, flexGrow: 1 }}>
        <span style={{ fontSize: 15.5, fontWeight: 700 }}>{title}</span>
        <span style={{ fontSize: 13, color: "var(--text-muted)" }}>{sub}</span>
      </span>
      <ArrowRight size={18} color="var(--tomato-500)" />
    </button>
  );
}

export function PrinterGuide(c: PrinterControls) {
  const configured = c.print && !!c.seenVia;
  const [screen, setScreen] = React.useState<Screen>(configured ? "summary" : "choose");
  const [setup, setSetup] = React.useState<PrinterSetup>(c.seenVia ? VIA_SETUP[c.seenVia] : "pc");
  const [step, setStep] = React.useState(0);
  const [answers, setAnswers] = React.useState<FinderAnswers>({});
  const [finderStep, setFinderStep] = React.useState<FinderStep | "result">("link");
  const [status, setStatus] = React.useState<PrinterStatus>({ seenAt: c.seenAt, via: c.seenVia, testStatus: null });
  const [testId, setTestId] = React.useState<string | null>(null);
  const [testError, setTestError] = React.useState<string | null>(null);
  const [testing, setTesting] = React.useState(false);
  const [copied, copy] = useCopy();
  const topRef = React.useRef<HTMLDivElement>(null);

  const info = PRINTER_SETUPS[setup];
  const steps = info.steps;
  const cur = steps[Math.min(step, steps.length - 1)];
  const networkUrl = setup === "epson" ? c.epsonUrl : setup === "star" ? c.cloudprntUrl : "";
  const sceneUrl = networkUrl || (setup === "star" ? PLACEHOLDER_URL.star : PLACEHOLDER_URL.epson);
  const online = isPrinterOnline(status.seenAt);
  const connectedHere = online && status.via === SETUP_VIA[setup];

  // Suivi en direct : pendant les étapes qui attendent l'imprimante, et sur l'état.
  const watching = screen === "summary" || (screen === "guide" && (cur.action === "stationToggles" || cur.action === "networkUrl" || cur.action === "enableAndTest"));
  React.useEffect(() => {
    if (!watching) return;
    let alive = true;
    const tick = async () => {
      const next = await getPrinterStatus(testId).catch(() => null);
      if (alive && next) setStatus(next);
    };
    void tick();
    const id = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [watching, testId]);

  const scrollTop = () => topRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  const go = (next: Screen) => {
    setScreen(next);
    scrollTop();
  };
  const openSetup = (id: PrinterSetup) => {
    setSetup(id);
    setStep(0);
    setTestId(null);
    go("guide");
  };
  const startFinder = () => {
    setAnswers({});
    setFinderStep("link");
    go("finder");
  };
  const answer = (patch: FinderAnswers) => {
    const next = { ...answers, ...patch };
    setAnswers(next);
    const r = recommendSetup(next);
    setFinderStep("next" in r ? r.next : "result");
  };
  const finderBack = () => {
    if (finderStep === "brand") return answer({ link: undefined, brand: undefined, model: undefined });
    if (finderStep === "model") return answer({ brand: undefined, model: undefined });
    if (finderStep === "result") {
      // On rembobine la dernière réponse donnée.
      if (answers.model) return answer({ model: undefined });
      if (answers.brand) return answer({ brand: undefined });
      return answer({ link: undefined });
    }
    go("choose");
  };
  const recommendation = recommendSetup(answers);
  const result = "setup" in recommendation ? recommendation : null;

  const runTest = async () => {
    setTesting(true);
    setTestError(null);
    const res = await printTestTicket();
    setTesting(false);
    if (!res.ok) return setTestError(res.error);
    setTestId(res.id);
    setStatus((st) => ({ ...st, testStatus: "pending" }));
  };

  const testLine = (() => {
    if (testError) return <LiveLine tone="warn">{testError}</LiveLine>;
    if (!testId) return null;
    if (status.testStatus === "acked") return <LiveLine tone="ok">Imprimé : l&apos;imprimante a bien sorti le bon.</LiveLine>;
    if (status.testStatus === "sent") return <LiveLine tone="wait">L&apos;imprimante l&apos;a reçu, il sort…</LiveLine>;
    if (status.testStatus === "failed") return <LiveLine tone="warn">Le bon n&apos;a pas été imprimé. Revois les étapes précédentes.</LiveLine>;
    return <LiveLine tone="wait">Envoyé, en attente de l&apos;imprimante…</LiveLine>;
  })();

  const action = (() => {
    switch (cur.action) {
      case "copyFlag":
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <code style={{ padding: "9px 14px", borderRadius: 10, background: "var(--ink-900)", color: "#fbe3dc", fontSize: 15, fontWeight: 700 }}>{KIOSK_FLAG}</code>
            <Button variant="outline" size="sm" onClick={() => copy(KIOSK_FLAG, "flag")} iconLeft={copied === "flag" ? <Check size={15} /> : <Copy size={15} />}>
              {copied === "flag" ? "Copié" : "Copier"}
            </Button>
          </div>
        );
      case "stationToggles":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "14px 16px", borderRadius: 14, background: "var(--surface-card)", border: "1px solid var(--border-hair)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 700 }}>Imprimer un bon pour chaque commande</span>
              <Switch checked={c.print} onChange={c.onTogglePrint} disabled={c.busy === "toggle"} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, paddingTop: 10, borderTop: "1px solid var(--border-hair)" }}>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 700 }}>Ce PC imprime les bons</span>
              <Switch checked={c.station} onChange={c.setStation} />
            </div>
            {c.station && (connectedHere ? <LiveLine tone="ok">Ce PC est prêt : il vient chercher les bons.</LiveLine> : <LiveLine tone="wait">Ce PC se branche sur Forneria…</LiveLine>)}
          </div>
        );
      case "networkKey":
        return c.keyValue ? (
          <CopyField value={networkUrl} copied={copied === "url"} onCopy={() => copy(networkUrl, "url")} />
        ) : (
          <div>
            <Button variant="primary" onClick={() => void c.onGenerateKey()} loading={c.busy === "gen"} disabled={c.busy !== ""}>
              Créer mon adresse
            </Button>
          </div>
        );
      case "networkUrl":
        return c.keyValue ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <CopyField value={networkUrl} copied={copied === "url"} onCopy={() => copy(networkUrl, "url")} />
            {connectedHere ? <LiveLine tone="ok">Ton imprimante s&apos;est connectée à Forneria.</LiveLine> : <LiveLine tone="wait">En attente de ton imprimante… (elle se connecte dans les secondes qui suivent l&apos;enregistrement)</LiveLine>}
          </div>
        ) : (
          <LiveLine tone="warn">Crée d&apos;abord ton adresse, à l&apos;étape précédente.</LiveLine>
        );
      case "enableAndTest":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "14px 16px", borderRadius: 14, background: "var(--surface-card)", border: "1px solid var(--border-hair)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 700 }}>Imprimer un bon pour chaque commande</span>
              <Switch checked={c.print} onChange={c.onTogglePrint} disabled={c.busy === "toggle"} />
            </div>
            {setup === "pc" && !c.station && <LiveLine tone="warn">Ce PC n&apos;imprime pas encore : active « Ce PC imprime les bons » à l&apos;étape précédente.</LiveLine>}
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", paddingTop: 12, borderTop: "1px solid var(--border-hair)" }}>
              <Button variant="primary" size="sm" iconLeft={<Printer size={15} />} onClick={runTest} loading={testing} disabled={!c.print || testing}>
                Imprimer un bon de test
              </Button>
              {testLine}
            </div>
          </div>
        );
      default:
        return null;
    }
  })();

  const sceneLabel = (id: SceneId) => `Animation : ${id === "choose" ? "les imprimantes possibles" : cur.title}`;

  return (
    <div ref={topRef} style={{ display: "flex", flexDirection: "column", gap: 18, scrollMarginTop: 90 }}>
      {/* ------------------------------------------------ Déjà reliée */}
      {screen === "summary" && (
        <div key="summary" className={s.enter} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <PrinterScene id="match" info={PRINTER_SETUPS[c.seenVia ? VIA_SETUP[c.seenVia] : "pc"]} url={sceneUrl} label="Animation : imprimante reliée" />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={eyebrow}>Ton imprimante</span>
            <h3 style={h2}>{status.via ? `Reliée par ${VIA_LABEL[status.via]}` : "Imprimante reliée"}</h3>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {online ? (
                <Badge tone="basil" solid>
                  En ligne · vue {seenLabel(status.seenAt)}
                </Badge>
              ) : (
                <Badge tone="neutral">Dernier signe {seenLabel(status.seenAt) ?? "—"}</Badge>
              )}
              {!online && status.via === "navigateur" && <span style={{ ...text, fontSize: 13.5, color: "var(--text-muted)" }}>Normal si le PC du comptoir est éteint : elle revient dès qu&apos;un onglet Forneria s&apos;y ouvre.</span>}
              {!online && status.via !== "navigateur" && <span style={{ ...text, fontSize: 13.5, color: "var(--text-muted)" }}>Elle ne vient plus chercher les bons : vérifie qu&apos;elle est allumée et branchée sur la box.</span>}
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button variant="outline" iconLeft={<RotateCcw size={15} />} onClick={() => openSetup(c.seenVia ? VIA_SETUP[c.seenVia] : "pc")}>
              Revoir le guide
            </Button>
            <Button variant="ghost" onClick={() => go("choose")}>
              Changer d&apos;imprimante
            </Button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------ Le choix */}
      {screen === "choose" && (
        <div key="choose" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className={s.enter} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={eyebrow}>Relier ton imprimante</span>
            <h3 style={h2}>Quelle est ton imprimante ?</h3>
            <p style={text}>Choisis comment elle est reliée : on te guide pas à pas, et les réglages se font au fil des étapes. Pas sûr ? Trois questions suffisent.</p>
          </div>
          {/* Toujours 2 × 2 (une colonne sous 960 px) : en 3 + 1, « Je ne sais pas » finirait seule en bas. */}
          <div className="forn-grid-collapse-lg" style={{ "--cols": "repeat(2, minmax(0, 1fr))", gap: 14 } as React.CSSProperties}>
            <ChoiceCard className={`${s.enter} ${s.d1}`} icon={<Monitor size={34} />} title={PRINTER_SETUPS.pc.name} pitch={PRINTER_SETUPS.pc.pitch} badges={[{ label: "Le plus simple", strong: true }, { label: "Toutes marques · 5 étapes" }]} onClick={() => openSetup("pc")} />
            <ChoiceCard className={`${s.enter} ${s.d2}`} icon={<Wifi size={34} />} title={PRINTER_SETUPS.epson.name} pitch={PRINTER_SETUPS.epson.pitch} badges={PRINTER_SETUPS.epson.badges.map((label) => ({ label }))} onClick={() => openSetup("epson")} />
            <ChoiceCard className={`${s.enter} ${s.d3}`} icon={<Wifi size={34} />} title={PRINTER_SETUPS.star.name} pitch={PRINTER_SETUPS.star.pitch} badges={PRINTER_SETUPS.star.badges.map((label) => ({ label }))} onClick={() => openSetup("star")} />
            <ChoiceCard
              className={`${s.enter} ${s.d4}`}
              dashed
              icon={
                <span className={s.float} style={{ display: "flex" }}>
                  <HelpCircle size={38} />
                </span>
              }
              title="Je ne sais pas quelle est mon imprimante"
              pitch="Trois questions en regardant l'imprimante, et on te dit quelle configuration suivre."
              badges={[{ label: "1 minute" }]}
              onClick={startFinder}
            />
          </div>
        </div>
      )}

      {/* ------------------------------------------------ Les trois questions */}
      {screen === "finder" && (
        <div key={`finder-${finderStep}`} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className={s.enter}>
            <PrinterScene
              id={finderStep === "link" ? "cables" : finderStep === "brand" ? "label" : finderStep === "model" ? "feed" : "match"}
              info={PRINTER_SETUPS[result?.setup ?? "pc"]}
              url={sceneUrl}
              brand={answers.brand === "star" ? "star" : "epson"}
              label="Animation : où trouver l'information sur l'imprimante"
            />
          </div>
          {finderStep !== "result" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span className={`${s.enter} ${s.d1}`} style={eyebrow}>
                Question {finderStep === "link" ? 1 : finderStep === "brand" ? 2 : 3} sur 3
              </span>
              <h3 className={`${s.enter} ${s.d1}`} style={h2}>
                {finderStep === "link" ? "Où va le câble de l'imprimante ?" : finderStep === "brand" ? "Quelle marque est écrite dessus ?" : "Quel est son modèle ?"}
              </h3>
              <p className={`${s.enter} ${s.d1}`} style={{ ...text, marginBottom: 4 }}>
                {finderStep === "link"
                  ? "Suis le câble qui sort de l'arrière de l'imprimante (pas celui de la prise électrique)."
                  : finderStep === "brand"
                    ? "Sur le dessus de l'imprimante, ou sur l'étiquette collée dessous."
                    : "Il est sur l'étiquette dessous, ou sur la fiche qu'elle imprime si tu l'allumes en maintenant FEED. Pas sûr ? « Un autre modèle » marche à tous les coups."}
              </p>
              <div className={`forn-grid-collapse-lg ${s.enter} ${s.d2}`} style={{ "--cols": "repeat(2, minmax(0, 1fr))", gap: 10 } as React.CSSProperties}>
                {finderStep === "link" && FINDER_LINKS.map((o) => <Option key={o.id} title={o.title} sub={o.sub} onClick={() => answer({ link: o.id })} />)}
                {finderStep === "brand" && FINDER_BRANDS.map((o) => <Option key={o.id} title={o.title} sub={o.sub} onClick={() => answer({ brand: o.id })} />)}
                {finderStep === "model" && answers.brand && answers.brand !== "other" && FINDER_MODELS[answers.brand].map((o) => <Option key={o.title} title={o.title} sub={o.sub} onClick={() => answer({ model: o.title })} />)}
              </div>
            </div>
          ) : (
            result && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <span className={`${s.enter} ${s.d1}`} style={{ ...eyebrow, color: "var(--basil-600)" }}>C&apos;est trouvé</span>
                <h3 className={`${s.enter} ${s.d1}`} style={h2}>{PRINTER_SETUPS[result.setup].name}</h3>
                <p className={`${s.enter} ${s.d1}`} style={text}>{result.why}</p>
                <div className={`${s.enter} ${s.d2}`} style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
                  <Button variant="primary" iconRight={<ArrowRight size={16} />} onClick={() => openSetup(result.setup)}>
                    Voir les {PRINTER_SETUPS[result.setup].steps.length} étapes
                  </Button>
                  <Button variant="outline" onClick={startFinder}>
                    Refaire les questions
                  </Button>
                </div>
              </div>
            )
          )}
          <div>
            <Button variant="ghost" size="sm" iconLeft={<ArrowLeft size={15} />} onClick={finderBack}>
              {finderStep === "link" ? "Retour au choix" : "Question précédente"}
            </Button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------ Pas à pas */}
      {screen === "guide" && (
        <div className="forn-grid-collapse-lg" style={{ "--cols": "250px minmax(0, 1fr)", gap: 22, alignItems: "start" } as React.CSSProperties}>
          <nav aria-label="Étapes" className={s.enter} style={{ display: "flex", flexDirection: "column", gap: 12, padding: "16px 12px", border: "1px solid var(--border-hair)", borderRadius: 16, background: "var(--cream-50)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "0 6px" }}>
              <span style={eyebrow}>Ta configuration</span>
              <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, fontWeight: 600, lineHeight: 1.1, color: "var(--ink-900)" }}>{info.name}</span>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, lineHeight: 1.5, color: "var(--text-muted)" }}>{info.sub}</span>
            </div>
            <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              {steps.map((st, i) => {
                const isCur = i === step;
                const done = i < step;
                return (
                  <li key={st.title}>
                    <button
                      type="button"
                      className={s.stepbtn}
                      aria-current={isCur ? "step" : undefined}
                      onClick={() => setStep(i)}
                      style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "7px 6px", border: 0, borderRadius: 10, background: isCur ? "var(--cream-200)" : "transparent", textAlign: "left", fontFamily: "var(--font-text)", color: "var(--ink-900)" }}
                    >
                      <span style={{ flex: "none", width: 28, height: 28, boxSizing: "border-box", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-display)", fontSize: 14, fontWeight: 700, background: isCur ? "var(--tomato-500)" : done ? "var(--basil-600)" : "transparent", color: isCur || done ? "#fff" : "var(--text-muted)", border: isCur || done ? "none" : "2px solid var(--border-strong)" }}>
                        {done ? <Check size={15} strokeWidth={3} /> : i + 1}
                      </span>
                      <span style={{ fontSize: 13.5, fontWeight: isCur ? 800 : 600, lineHeight: 1.3 }}>{st.title}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <Button variant="ghost" size="sm" iconLeft={<ArrowLeft size={15} />} onClick={() => go("choose")}>
              Changer d&apos;imprimante
            </Button>
          </nav>

          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 6 }} aria-hidden="true">
              {steps.map((st, i) => (
                <span key={st.title} style={{ position: "relative", flexGrow: 1, height: 6, borderRadius: 3, background: "var(--cream-300, #e0d6c7)", overflow: "hidden" }}>
                  {i <= step && <span className={s.bar} style={{ position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 3, background: "var(--tomato-500)" }} />}
                </span>
              ))}
            </div>
            <div key={`${setup}-${step}`} className={s.enter}>
              <PrinterScene id={cur.scene} info={info} url={sceneUrl} label={sceneLabel(cur.scene)} />
            </div>
            <div key={`text-${setup}-${step}`} className={`${s.enter} ${s.d1}`} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span style={eyebrow}>
                Étape {step + 1} sur {steps.length}
              </span>
              <h3 style={h2}>{cur.title}</h3>
              <p style={{ ...text, maxWidth: 760 }}>{cur.body}</p>
              {cur.path && (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                  {cur.path.map((p, i) => (
                    <React.Fragment key={p}>
                      <span style={{ padding: "5px 11px", borderRadius: 8, background: "var(--surface-card)", border: "1px solid var(--border-hair)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 700 }}>{p}</span>
                      {i < cur.path!.length - 1 && <span aria-hidden="true" style={{ color: "var(--tomato-500)", fontWeight: 800 }}>›</span>}
                    </React.Fragment>
                  ))}
                </div>
              )}
              {action}
              {cur.tip && (
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 14px", borderRadius: 12, background: "var(--cream-50)", border: "1px solid var(--border-hair)", fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.5, color: "var(--text-body)", maxWidth: 760 }}>
                  <Lightbulb size={17} color="var(--tomato-500)" style={{ flex: "none", marginTop: 1 }} />
                  <span>{cur.tip}</span>
                </div>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 4 }}>
              {step > 0 ? (
                <Button variant="outline" iconLeft={<ArrowLeft size={15} />} onClick={() => setStep(step - 1)}>
                  Précédent
                </Button>
              ) : (
                <span />
              )}
              <Button
                variant="primary"
                iconRight={<ArrowRight size={16} />}
                onClick={() => {
                  if (step < steps.length - 1) setStep(step + 1);
                  else go("done");
                }}
              >
                {step < steps.length - 1 ? "Étape suivante" : "C'est fait"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------ C'est relié */}
      {screen === "done" && (
        <div key="done" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className={s.enter}>
            <PrinterScene id="match" info={info} url={sceneUrl} label="Animation : imprimante reliée" />
          </div>
          <span className={`${s.enter} ${s.d1}`} style={{ ...eyebrow, color: "var(--basil-600)" }}>Bravo</span>
          <h3 className={`${s.enter} ${s.d1}`} style={h2}>Ton imprimante est reliée</h3>
          <ul className={`${s.enter} ${s.d2}`} style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
            {(setup === "pc"
              ? ["Garde un onglet Forneria ouvert sur le PC du comptoir, n'importe quelle page : c'est lui qui imprime.", "Le bouton vert « Impression », en haut du tableau de bord, dit que ce PC est prêt.", "Un bon perdu ? L'icône imprimante sur la commande le réimprime."]
              : ["L'imprimante vient chercher les bons toute seule : aucun PC à laisser allumé.", "Si la box redémarre, elle reprend d'elle-même.", "Un bon perdu ? L'icône imprimante sur la commande le réimprime."]
            ).map((t) => (
              <li key={t} style={{ display: "flex", gap: 10, alignItems: "flex-start", ...text, fontSize: 14.5 }}>
                <span style={{ flex: "none", width: 22, height: 22, marginTop: 1, borderRadius: "50%", background: "var(--basil-50)", color: "var(--basil-600)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Check size={13} strokeWidth={3.4} />
                </span>
                {t}
              </li>
            ))}
          </ul>
          <p className={`${s.enter} ${s.d3}`} style={{ ...text, fontSize: 14, padding: "10px 14px", borderRadius: 12, background: "var(--cream-50)", border: "1px solid var(--border-hair)" }}>
            Pour ne plus cliquer du tout, active aussi le <strong>mode ticket papier</strong> juste au-dessus : le bon imprimé vaut acceptation, et la commande quitte l&apos;écran toute seule après son heure de retrait.
          </p>
          <div className={`${s.enter} ${s.d4}`} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button
              variant="outline"
              onClick={() => {
                setStep(0);
                go("guide");
              }}
            >
              Revoir les étapes
            </Button>
            <Button variant="primary" onClick={() => go(c.print && status.via ? "summary" : "choose")}>
              Terminer
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
