import "server-only";
/**
 * Forneria — le garde des pages du back-office.
 *
 * Chaque page RSC du dashboard commençait par « récupère la pizzeria, sinon
 * /onboarding ». Avec les comptes collaborateurs, il y a une seconde question :
 * ce compte a-t-il le droit d'être SUR CETTE PAGE ? Les deux se posent au même
 * endroit, une fois par page, ici.
 *
 * Un salarié qui tape une URL à laquelle il n'a pas droit n'est pas jeté
 * dehors : on le renvoie sur sa propre page d'accueil, celle qu'il connaît.
 * Le masquage de l'entrée de menu, lui, n'est que cosmétique — et derrière ces
 * deux couches il reste RLS, qui est la seule à faire foi.
 *
 * Troisième question, depuis la facturation : l'établissement a-t-il encore
 * accès ? Essai fini sans carte, prélèvements refusés, résiliation échue —
 * le mur (subscription.ts), derrière /dashboard/abonnement, seule page du
 * back-office qui ne passe pas par ici. Démo et admin plateforme exemptés.
 */
import { redirect } from "next/navigation";
import { getActivePizzeriaRow } from "./active-pizzeria";
import { mapPizzeria } from "./mappers";
import { landingPath, type Section } from "./sections";
import { getSubscriptionAccessFor } from "./subscription-store";
import type { Membership } from "./staff";
import type { PizzeriaConfig } from "./types";

export async function requireSection(
  section: Section,
): Promise<{ config: PizzeriaConfig; membership: Membership }> {
  const active = await getActivePizzeriaRow();
  if (!active) redirect("/onboarding");
  if (!active.membership.sections.includes(section)) redirect(landingPath(active.membership.sections));
  const { access } = await getSubscriptionAccessFor(active.row.id, !!active.row.is_demo);
  if (access.locked) redirect("/dashboard/abonnement");
  return { config: mapPizzeria(active.row), membership: active.membership };
}
