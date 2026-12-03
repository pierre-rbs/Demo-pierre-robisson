/**
 * Forneria — types du standard téléphonique, partagés entre le domaine
 * (prompt, outils, journal) et l'adaptateur du fournisseur de voix.
 *
 * Module PUR. Ce qu'un appel produit (PhoneCall) vit dans types.ts avec les
 * autres objets métier ; ici, le vocabulaire interne : le contexte d'un appel,
 * le résultat d'un outil, le compte rendu de fin d'appel tel que le domaine
 * l'attend — quel que soit le fournisseur qui l'a produit.
 */
import type { MenuItem, PhoneCallLine, PizzeriaConfig } from "../types";

/** Tout ce que l'agent doit savoir sur une pizzeria au moment d'un appel. */
export type StandardContext = { config: PizzeriaConfig; menu: MenuItem[] };

/**
 * Ce qu'un outil rend à l'agent vocal. `message` est la phrase française que
 * l'agent peut redire au client ; `data` porte les valeurs (créneaux, référence)
 * pour qu'il les réutilise sans les réinventer.
 */
export type ToolResult = {
  ok: boolean;
  message: string;
  code?: string;
  data?: Record<string, unknown>;
  /** Trace pour le journal de l'appel (ex. la commande en cours de validation) — jamais envoyée au modèle. */
  note?: string;
};

/** Compte rendu de fin d'appel, indépendant du fournisseur. */
export type CallReport = {
  conversationId: string;
  status: "done" | "failed";
  transcript: PhoneCallLine[];
  summary: string | null;
  durationS: number | null;
  costCredits: number | null;
  endedReason: string | null;
  startedAt: Date | null;
  /** Posé par notre webhook d'initiation, rendu par le fournisseur dans ses variables dynamiques. */
  pizzeriaId: string | null;
};
