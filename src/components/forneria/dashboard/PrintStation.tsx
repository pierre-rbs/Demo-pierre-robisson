"use client";
/**
 * Poste d'impression navigateur : le PC du comptoir imprime les bons sur
 * l'imprimante installée sur la machine — n'importe quelle marque, Epson USB
 * comprise, sans imprimante réseau. Monté dans le shell du tableau de bord :
 * tant qu'un onglet Forneria est ouvert sur ce PC, quelle que soit la page, les
 * bons sortent.
 *
 * Le choix est propre à la machine (localStorage), pas au compte : le patron
 * connecté sur son téléphone ne doit pas se mettre à imprimer. Il se règle dans
 * Réglages › Caisse & cuisine.
 *
 * Impression sans boîte de dialogue : Chrome (ou Edge) lancé avec
 * --kiosk-printing envoie window.print() droit à l'imprimante par défaut. Sans
 * ce réglage, chaque bon ouvre la boîte d'impression — ça marche, il faut
 * cliquer.
 *
 * Le rythme vient d'un Worker : les minuteries d'un onglet en arrière-plan sont
 * ralenties jusqu'à une fois par minute par Chrome, pas les messages d'un
 * Worker.
 */
import * as React from "react";
import Link from "next/link";
import { Printer } from "lucide-react";

const STORAGE_KEY = "forneria.printStation";
const CHANGE_EVENT = "forneria:print-station";
const POLL_MS = 4000;

function readStation(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Ce PC imprime-t-il les bons de cette pizzeria ? Réglable, synchronisé entre composants et onglets. */
export function usePrintStation(pizzeriaId: string): [boolean, (on: boolean) => void] {
  const [station, setStation] = React.useState<string | null>(null);
  React.useEffect(() => {
    const sync = () => setStation(readStation());
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(CHANGE_EVENT, sync);
    };
  }, []);
  const set = React.useCallback(
    (on: boolean) => {
      try {
        if (on) window.localStorage.setItem(STORAGE_KEY, pizzeriaId);
        else window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* stockage bloqué : le réglage ne tiendra pas, rien de plus */
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [pizzeriaId],
  );
  return [station === pizzeriaId, set];
}

/** Imprime une page HTML dans une iframe cachée ; résout quand l'impression est partie. */
function printHtml(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) {
        frame.remove();
        return reject(new Error("iframe"));
      }
      try {
        win.focus();
        // Synchrone dans Chrome : rend la main une fois le document envoyé à
        // l'imprimante (kiosk-printing) ou la boîte de dialogue refermée.
        win.print();
        resolve();
      } catch (e) {
        reject(e);
      } finally {
        setTimeout(() => frame.remove(), 3000);
      }
    };
    document.body.appendChild(frame);
    frame.srcdoc = html;
  });
}

export function PrintStation({ pizzeriaId, enabled }: { pizzeriaId: string; enabled: boolean }) {
  const [active] = usePrintStation(pizzeriaId);
  const [error, setError] = React.useState(false);
  const on = active && enabled;

  React.useEffect(() => {
    if (!on) return;
    let busy = false;
    let stopped = false;
    const tick = async () => {
      if (busy || stopped) return;
      busy = true;
      try {
        // Un bon après l'autre, jusqu'à vider la file : un coup de feu de dix
        // commandes ne doit pas attendre dix sondages.
        for (let i = 0; i < 10 && !stopped; i++) {
          const res = await fetch(`/api/dashboard/print-queue?pizzeriaId=${pizzeriaId}`, { cache: "no-store" });
          if (!res.ok) throw new Error(String(res.status));
          const { job } = (await res.json()) as { job: { id: string; html: string } | null };
          if (!job) break;
          let printed = true;
          try {
            await printHtml(job.html);
          } catch {
            printed = false;
          }
          await fetch("/api/dashboard/print-queue", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pizzeriaId, id: job.id, printed }),
          });
          if (!printed) throw new Error("print");
        }
        setError(false);
      } catch {
        setError(true);
      } finally {
        busy = false;
      }
    };

    let worker: Worker | null = null;
    let interval: ReturnType<typeof setInterval> | null = null;
    try {
      const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${POLL_MS});`], { type: "text/javascript" }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = () => void tick();
    } catch {
      interval = setInterval(() => void tick(), POLL_MS);
    }
    void tick();
    return () => {
      stopped = true;
      worker?.terminate();
      if (interval) clearInterval(interval);
    };
  }, [on, pizzeriaId]);

  if (!on) return null;
  return (
    <Link
      href="/dashboard/reglages?tab=caisse"
      className="forn-desktop-only"
      title={error ? "Le poste d'impression n'arrive pas à joindre Forneria ou l'imprimante" : "Ce PC imprime les bons de commande"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        padding: "7px 12px",
        borderRadius: "var(--radius-pill)",
        background: error ? "var(--tomato-50, #fdecea)" : "var(--basil-50)",
        color: error ? "var(--tomato-600)" : "var(--basil-600)",
        fontFamily: "var(--font-text)",
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: "nowrap",
        textDecoration: "none",
      }}
    >
      <Printer size={15} /> {error ? "Impression en panne" : "Impression"}
    </Link>
  );
}
