/**
 * Forneria — ce que l'assistant sait de la pizzeria et du moment. Module pur.
 *
 * Deux blocs, rangés selon leur fréquence de changement (le cache du modèle ne
 * sert que ce qui ne bouge pas en tête de requête) :
 *  - tenantBlock : QUI (la pizzeria, le compte, ses droits). Figé à la création
 *    de la conversation, stocké avec elle, rejoué à l'identique ;
 *  - turnContext : QUAND et OÙ (l'heure, la page ouverte, les cartes validées
 *    ou annulées depuis le dernier message). En tête de chaque message du
 *    pizzaiolo, stocké tel quel avec lui.
 */
import { describeNow } from "../standard/prompt";
import { SECTION_LABELS, SECTIONS, type Section } from "../sections";

export type TenantInfo = {
  pizzeriaName: string;
  cuisineLabel: string;
  siteUrl: string;
  published: boolean;
  userName: string;
  role: "owner" | "member";
  sections: readonly Section[];
  /** Admin plateforme sur le site d'un client (ou une démo). */
  isAdmin: boolean;
  standardEnabled: boolean;
};

export function tenantBlock(t: TenantInfo): string {
  const who = t.isAdmin
    ? "Tu parles à l'équipe Forneria, qui intervient sur ce site : toute modification validée est réelle et visible en ligne."
    : t.role === "owner"
      ? `Tu parles à ${t.userName || "la personne qui tient l'établissement"}, qui en est propriétaire : tout le tableau de bord lui est ouvert.`
      : `Tu parles à ${t.userName || "un membre de l'équipe"}, membre de l'équipe. Sections ouvertes à ce compte : ${
          SECTIONS.filter((s) => t.sections.includes(s)).map((s) => SECTION_LABELS[s]).join(", ") || "aucune"
        }. Pour tout le reste, dis-le simplement et propose d'en parler au patron.`;
  return [
    "<pizzeria>",
    `Nom : ${t.pizzeriaName} (${t.cuisineLabel.toLowerCase()})`,
    `Vitrine : ${t.siteUrl}${t.published ? "" : " — pas encore en ligne"}`,
    who,
    `Standard téléphonique : ${t.standardEnabled ? "activé" : "pas activé (il s'active sur demande, depuis la page Standard)"}`,
    "</pizzeria>",
  ].join("\n");
}

export type ResolvedCard = {
  title: string;
  status: "done" | "failed" | "cancelled" | "expired" | "superseded";
  message?: string | null;
};

const RESOLVED_WORDING: Record<ResolvedCard["status"], string> = {
  done: "validée, c'est fait",
  failed: "validée mais pas appliquée",
  cancelled: "annulée par le pizzaiolo",
  expired: "expirée sans réponse",
  superseded: "remplacée par une proposition plus récente",
};

export function turnContext(input: {
  now: Date;
  timezone?: string | null;
  page: string;
  openStatus: string;
  resolved: readonly ResolvedCard[];
  photos: readonly number[];
}): string {
  const lines = [
    "<contexte>",
    `Maintenant : ${describeNow(input.now, input.timezone)}.`,
    `Page ouverte : ${input.page}.`,
    `Vitrine : ${input.openStatus}.`,
  ];
  if (input.resolved.length) {
    lines.push("Depuis ton dernier message :");
    for (const r of input.resolved) {
      lines.push(`- carte « ${r.title} » : ${RESOLVED_WORDING[r.status]}${r.message ? ` (${r.message})` : ""}.`);
    }
  }
  if (input.photos.length) lines.push(`Photos jointes à ce message : ${input.photos.map((n) => `Photo ${n}`).join(", ")}.`);
  lines.push("</contexte>");
  return lines.join("\n");
}
