/**
 * Forneria — identité légale de l'éditeur de la plateforme : mentions légales
 * du site (LCEN, art. 6 III) et émetteur des factures d'abonnement.
 * Module pur, sans "use client" : lu par des server components.
 *
 * Forneria est le nom commercial d'une entreprise individuelle ; depuis 2022
 * la mention « EI » doit suivre le nom de l'entrepreneur partout où il signe.
 */
import { CONTACT_EMAIL } from "./marketing";
import type { PizzeriaConfig } from "./types";

export const LEGAL_ENTITY = {
  brand: "Forneria",
  /** Nom de l'entrepreneur suivi de « EI », tel qu'il doit apparaître. */
  name: "Pierre Robisson EI",
  form: "Entreprise individuelle",
  siret: "12345678900011",
  /** Adresse postale complète de l'établissement, sur une ligne. */
  address: "[adresse de l'établissement], 34480 Magalas",
  phone: "06 98 76 54 32",
  email: CONTACT_EMAIL,
} as const;

/** L'hébergeur du site (Vercel). Coordonnées tirées de sa politique de confidentialité. */
export const HOSTING_PROVIDER = {
  name: "Vercel Inc.",
  address: "440 N Barranca Avenue #4133, Covina, CA 91723, États-Unis",
  website: "https://vercel.com",
} as const;

/** « 123 456 789 00011 » — SIRET lisible, groupé comme sur l'avis de situation INSEE. */
export function formatSiret(siret: string): string {
  const d = siret.replace(/\D/g, "");
  return d.length === 14 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : siret;
}

/** Le SIREN, neuf premiers chiffres du SIRET. */
export function sirenOf(siret: string): string {
  return siret.replace(/\D/g, "").slice(0, 9);
}

/**
 * Ce qui manque à une vitrine pour afficher des mentions légales complètes
 * (LCEN, art. 6 III). Chaque pizzeria encaisse sur son propre compte Stancer,
 * et Stancer contrôle ces mentions sur la vitrine avant d'ouvrir le compte.
 * Rend des libellés prêts à lister, dans l'ordre de la page ; vide = complet.
 */
export function storefrontLegalGaps(c: Pick<PizzeriaConfig, "legalName" | "siret" | "address" | "phone" | "email">): string[] {
  const gaps: string[] = [];
  if (!c.legalName.trim()) gaps.push("raison sociale");
  const siretDigits = c.siret.replace(/\D/g, "").length;
  if (siretDigits === 0) gaps.push("SIRET");
  else if (siretDigits !== 14) gaps.push("SIRET complet (14 chiffres)");
  if (!c.address.trim()) gaps.push("adresse");
  if (!c.phone.trim()) gaps.push("téléphone");
  if (!c.email.trim()) gaps.push("e-mail");
  return gaps;
}
