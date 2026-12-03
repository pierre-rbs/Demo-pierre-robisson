"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronUp, ExternalLink, X } from "lucide-react";
import { Button } from "../ui";
import { lockBodyScroll, unlockBodyScroll } from "../scrollLock";
import { TOUR_CHAPTERS, TOUR_STEPS, TOUR_STEP_DETAILS as STEP_DETAILS, countDoneSteps, currentTourChapter, nextTourStep } from "@/lib/forneria/onboarding-tour";
import { completeTourStep, dismissTour } from "@/lib/forneria/actions/onboarding-tour";
import type { OnboardingTourStep, PizzeriaConfig } from "@/lib/forneria/types";

/** Auto-ouverture du guide : une seule fois (même convention que le ProspectPopup).
 * Exportée pour que la réinitialisation (Réglages) refasse ouvrir le guide. */
export const INTRO_SEEN_KEY = "forneria-tour-intro-seen";

/**
 * Guide « Bien démarrer » : barre repliée fixe (bas d'écran sur mobile, carte
 * flottante en bas à droite sur desktop) + panneau listant les 4 tâches,
 * cochées automatiquement par les server actions. Visible tant que le tuto
 * n'est pas masqué — y compris terminé (panneau 🎉), jusqu'au « Terminer ».
 */
export function OnboardingChecklist({ config, hidden = false }: { config: PizzeriaConfig; /** Assistant ouvert : il occupe le même coin. */ hidden?: boolean }) {
  const tour = config.onboardingTour ?? null;
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const visible = !!tour && !tour.dismissed_at;
  const done = tour ? countDoneSteps(tour) : 0;
  const next = tour ? nextTourStep(tour) : null;
  const chapter = tour ? currentTourChapter(tour) : null;
  const completed = visible && next === null;

  // Première visite : le guide s'ouvre tout seul, une seule fois. Il se
  // rouvre aussi à la complétion (panneau 🎉), pour marquer le coup.
  React.useEffect(() => {
    if (!visible) return;
    try {
      if (!localStorage.getItem(INTRO_SEEN_KEY)) {
        localStorage.setItem(INTRO_SEEN_KEY, "1");
        setOpen(true);
      }
    } catch {
      /* localStorage indisponible : le guide reste replié. */
    }
  }, [visible]);
  React.useEffect(() => {
    if (completed) setOpen(true);
  }, [completed]);

  // Panneau ouvert : scroll-lock sur mobile (plein écran), fermeture sur Échap.
  React.useEffect(() => {
    if (!open) return;
    const mobile = window.matchMedia("(max-width: 768px)").matches;
    if (mobile) lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      if (mobile) unlockBodyScroll();
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Navigation libre : un chapitre cliqué se déroule (null = le chapitre
  // courant, "" = tout replié) ; une tâche cliquée montre son détail/CTA.
  const [openChapterId, setOpenChapterId] = React.useState<string | null>(null);
  const [selectedStepId, setSelectedStepId] = React.useState<OnboardingTourStep | null>(null);
  const [checking, setChecking] = React.useState<OnboardingTourStep | null>(null);

  if (!visible || !tour || hidden) return null;

  const shownChapterId = openChapterId === null ? chapter?.id : openChapterId || undefined;
  const shownStep = selectedStepId ?? next;

  const finish = async () => {
    setBusy(true);
    await dismissTour();
    setBusy(false);
    setOpen(false);
    router.refresh();
  };

  // Cochage manuel : la coche cliquée marque la tâche comme faite (le serveur
  // no-op si elle l'est déjà) — pour sauter ce qu'on connaît déjà.
  const checkStep = async (id: OnboardingTourStep) => {
    if (checking) return;
    setChecking(id);
    await completeTourStep(id);
    setChecking(null);
    // Retour au fil normal : le détail affiché redevient la prochaine tâche.
    setSelectedStepId(null);
    router.refresh();
  };

  return (
    <>
      <style>{`
        .forn-tour-bar{position:fixed;left:12px;right:12px;bottom:calc(10px + var(--safe-b));z-index:60;}
        .forn-tour-overlay{position:fixed;inset:0;background:rgba(20,18,16,0.5);z-index:65;}
        .forn-tour-sheet{position:fixed;left:0;right:0;bottom:0;z-index:66;border-radius:var(--radius-md) var(--radius-md) 0 0;padding-bottom:calc(16px + var(--safe-b));}
        .forn-tour-spacer{height:64px;}
        @media (min-width: 768px){
          .forn-tour-bar{left:auto;right:24px;bottom:24px;width:320px;}
          .forn-tour-overlay{display:none;}
          .forn-tour-sheet{left:auto;right:24px;bottom:24px;width:380px;border-radius:var(--radius-md);padding-bottom:16px;}
          .forn-tour-spacer{height:0;}
        }
      `}</style>
      <div className="forn-tour-spacer" aria-hidden />

      {!open && (
        <button
          type="button"
          className="forn-tour-bar"
          onClick={() => setOpen(true)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "13px 16px",
            border: "1px solid var(--border-hair)",
            borderRadius: "var(--radius-md)",
            background: "var(--ink-900)",
            color: "var(--cream-100)",
            cursor: "pointer",
            boxShadow: "var(--shadow-lg)",
            fontFamily: "var(--font-text)",
            fontSize: 14,
            fontWeight: 700,
            textAlign: "left",
          }}
        >
          <span aria-hidden>{completed ? "🎉" : "🍕"}</span>
          <span style={{ flex: 1 }}>Bien démarrer</span>
          <span style={{ fontWeight: 600, fontSize: 13, color: completed ? "var(--basil-500)" : "var(--stone-300)" }}>{done}/{TOUR_STEPS.length}</span>
          <ChevronUp size={16} style={{ color: "var(--stone-400)" }} />
        </button>
      )}

      {open && (
        <>
          <div className="forn-tour-overlay" onClick={() => setOpen(false)} />
          <div
            className="forn-tour-sheet"
            role="dialog"
            aria-label="Guide Bien démarrer"
            style={{
              background: "var(--cream-50)",
              border: "1px solid var(--border-hair)",
              boxShadow: "var(--shadow-lg)",
              padding: 16,
              fontFamily: "var(--font-text)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <span style={{ fontSize: 18 }} aria-hidden>{completed ? "🎉" : "🍕"}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 16, color: "var(--ink-900)" }}>
                  {completed ? "Ta carte est prête !" : "Bien démarrer"}
                </div>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  {completed ? "Les 4 étapes sont faites — bravo." : `${done}/${TOUR_STEPS.length} étapes faites — 2 minutes, promis.`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Replier le guide"
                style={{ border: "none", background: "transparent", color: "var(--stone-600)", cursor: "pointer", padding: 6, display: "inline-flex" }}
              >
                <X size={18} />
              </button>
            </div>

            {completed ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 10 }}>
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-800)" }}>
                  Ta carte, tes pages, tes réglages, ta première commande — tu maîtrises toute la boutique.
                </p>
                <div style={{ display: "flex", gap: 10 }}>
                  <Link href={`/${config.slug}`} target="_blank" rel="noopener" style={{ textDecoration: "none", flex: 1, display: "flex" }}>
                    <Button variant="outline" iconLeft={<ExternalLink size={15} />} style={{ flex: 1 }}>
                      Voir ma vitrine
                    </Button>
                  </Link>
                  <Button variant="primary" onClick={finish} disabled={busy} style={{ flex: 1 }}>
                    Terminer
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: "flex", flexDirection: "column", paddingTop: 8 }}>
                  {TOUR_CHAPTERS.map((c) => {
                    const chapterDone = c.steps.filter((s) => !!tour.steps[s.id]).length;
                    const expanded = c.id === shownChapterId;
                    return (
                      <div key={c.id}>
                        <button
                          type="button"
                          onClick={() => setOpenChapterId(expanded ? "" : c.id)}
                          aria-expanded={expanded}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            width: "100%",
                            padding: "9px 0 7px",
                            border: "none",
                            borderTop: "1px solid var(--border-hair)",
                            background: "transparent",
                            cursor: "pointer",
                            textAlign: "left",
                            fontFamily: "inherit",
                          }}
                        >
                          <span
                            style={{
                              fontFamily: "var(--font-display)",
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                              fontSize: 13,
                              color: expanded ? "var(--ink-900)" : "var(--text-muted)",
                            }}
                          >
                            {c.title}
                          </span>
                          <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, color: chapterDone === c.steps.length ? "var(--basil-600)" : "var(--text-muted)" }}>
                            {chapterDone === c.steps.length && <Check size={13} strokeWidth={3} />}
                            {chapterDone}/{c.steps.length}
                          </span>
                          <ChevronUp size={14} style={{ color: "var(--stone-400)", transform: expanded ? "none" : "rotate(180deg)", transition: "transform 120ms" }} />
                        </button>
                        {expanded &&
                          c.steps.map((s) => {
                            const stepDone = !!tour.steps[s.id];
                            const current = s.id === shownStep && !stepDone;
                            const details = STEP_DETAILS[s.id];
                            const href = details.external ? `/${config.slug}${details.href}` : details.href;
                            return (
                              <div key={s.id} style={{ display: "flex", gap: 12, padding: "5px 0 9px" }}>
                                <button
                                  type="button"
                                  onClick={() => !stepDone && checkStep(s.id)}
                                  disabled={stepDone || checking === s.id}
                                  aria-label={stepDone ? `${s.label} — fait` : `Marquer « ${s.label} » comme fait`}
                                  title={stepDone ? undefined : "Marquer comme fait"}
                                  style={{
                                    width: 22,
                                    height: 22,
                                    flex: "none",
                                    marginTop: 1,
                                    padding: 0,
                                    borderRadius: "50%",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    background: stepDone ? "var(--basil-500)" : "var(--cream-200)",
                                    border: stepDone ? "none" : `1.5px solid ${current ? "var(--tomato-600)" : "var(--border-strong)"}`,
                                    color: "var(--cream-50)",
                                    cursor: stepDone ? "default" : "pointer",
                                    opacity: checking === s.id ? 0.5 : 1,
                                    transition: "background 200ms",
                                  }}
                                >
                                  {stepDone && <Check size={13} strokeWidth={3} />}
                                </button>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedStepId(s.id)}
                                    style={{
                                      display: "block",
                                      width: "100%",
                                      padding: 0,
                                      border: "none",
                                      background: "transparent",
                                      cursor: "pointer",
                                      textAlign: "left",
                                      fontFamily: "inherit",
                                      fontSize: 14,
                                      fontWeight: current ? 700 : 600,
                                      color: stepDone ? "var(--text-muted)" : "var(--ink-900)",
                                      textDecoration: stepDone ? "line-through" : "none",
                                    }}
                                  >
                                    {s.label}
                                  </button>
                                  {current && (
                                    <>
                                      <div style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "3px 0 8px" }}>{details.sub}</div>
                                      <Link
                                        href={href}
                                        onClick={() => setOpen(false)}
                                        {...(details.external ? { target: "_blank", rel: "noopener" } : {})}
                                        style={{ textDecoration: "none", display: "inline-flex" }}
                                      >
                                        <Button variant="primary" iconLeft={details.external ? <ExternalLink size={15} /> : undefined}>
                                          {details.cta}
                                        </Button>
                                      </Link>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    );
                  })}
                </div>
                <div style={{ textAlign: "center", paddingTop: 10, borderTop: "1px solid var(--border-hair)" }}>
                  <button
                    type="button"
                    onClick={finish}
                    disabled={busy}
                    style={{ border: "none", background: "transparent", color: "var(--text-muted)", cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 12.5, textDecoration: "underline" }}
                  >
                    Masquer le guide
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
