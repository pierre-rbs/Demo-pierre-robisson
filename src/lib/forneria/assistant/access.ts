/**
 * Forneria — l'assistant vérifie les droits AVANT de préparer une carte, avec
 * la règle même de getOwnerContext (owner.ts) : une section, toutes celles
 * d'une liste, au moins une de `{ any }`, ou « owner ». Module pur. La garde
 * qui fait foi reste celle de l'action appelée au clic, puis RLS.
 */
import { SECTION_LABELS, type Section } from "../sections";
import type { Need } from "./prepare";

export type Access = { role: "owner" | "member"; sections: readonly Section[] };

export function allows(need: Need, access: Access): boolean {
  if (need === "owner") return access.role === "owner";
  if (typeof need === "object" && !Array.isArray(need) && "any" in need) return need.any.some((s) => access.sections.includes(s));
  const required = typeof need === "string" ? [need] : (need as readonly Section[]);
  return required.every((s) => access.sections.includes(s as Section));
}

/** « tu n'as pas accès à Ma carte » — dit au modèle, qui le redit simplement. */
export function deniedMessage(need: Need): string {
  if (need === "owner") return "Ce compte n'a pas accès à ce réglage : il est réservé au propriétaire.";
  const list = typeof need === "string" ? [need] : "any" in (need as object) ? (need as { any: readonly Section[] }).any : (need as readonly Section[]);
  const labels = list.map((s) => SECTION_LABELS[s as Section] ?? s).join(" ou ");
  return `Ce compte n'a pas accès à ${labels || "cette partie"} : le propriétaire peut l'ouvrir depuis Réglages › Collaborateurs.`;
}
