import "server-only";
/**
 * Forneria — le contexte des server actions du back-office, et le verrou qui
 * va avec.
 *
 * getOwnerContext() est le goulot par lequel passe chaque mutation d'un
 * établissement. Depuis les comptes collaborateurs, elle ne répond plus
 * seulement « qui est connecté et sur quel site », mais « a-t-il le droit de
 * faire CE geste-là ». D'où le paramètre OBLIGATOIRE : impossible d'écrire une
 * action sans déclarer la section dont elle relève, et une action ajoutée
 * demain ne peut pas se glisser sans droit par simple oubli.
 *
 * Le verrou d'ici est un confort d'affichage autant qu'une garde : l'étanchéité
 * qui compte est en base (policies RLS, migration 20260915120000). Une action
 * qui passerait ce test sans avoir le droit correspondant se ferait de toute
 * façon refuser par Postgres.
 */
import { getActivePizzeriaRow } from "./active-pizzeria";
import { normalizeCuisine, type Cuisine } from "./cuisines";
import type { Section } from "./sections";

export type OwnerContext = {
  userId: string;
  pizzeriaId: string;
  slug: string;
  cuisine: Cuisine;
  role: "owner" | "member";
  sections: Section[];
  /** Nom de l'opérateur, tel qu'il signe le journal de caisse. */
  operator: string;
};

/**
 * Ce qu'une action exige : une section, plusieurs (toutes requises), ou
 * "owner" pour ce qui n'appartient qu'au patron — l'argent, le domaine,
 * l'abonnement, la vente du fonds, et la gestion des collaborateurs eux-mêmes.
 *
 * `{ any: [...] }` dit « au moins une de celles-ci » : c'est le cas d'un geste
 * que plusieurs métiers font depuis leur propre écran — avancer un envoi se
 * tape aussi bien en salle, dans la file de commandes qu'en cuisine, et refuser
 * au cuisinier ce que le serveur peut faire n'aurait aucun sens.
 */
export type Requirement = Section | "owner" | readonly Section[] | { any: readonly Section[] };

/**
 * Contexte de la pizzeria active, si le compte connecté a le droit demandé.
 * Rend null sinon — les appelants répondent tous « Non autorisé. ».
 */
export async function getOwnerContext(need: Requirement): Promise<OwnerContext | null> {
  const active = await getActivePizzeriaRow();
  if (!active) return null;
  const { membership } = active;

  if (need === "owner") {
    if (membership.role !== "owner") return null;
  } else if (typeof need === "object" && !Array.isArray(need) && "any" in need) {
    if (!need.any.some((s) => membership.sections.includes(s))) return null;
  } else {
    const required = typeof need === "string" ? [need] : (need as readonly Section[]);
    if (!required.every((s) => membership.sections.includes(s))) return null;
  }

  return {
    userId: active.userId,
    pizzeriaId: active.row.id,
    slug: active.row.slug,
    cuisine: normalizeCuisine(active.row.cuisine),
    role: membership.role,
    sections: membership.sections,
    operator: membership.displayName,
  };
}
