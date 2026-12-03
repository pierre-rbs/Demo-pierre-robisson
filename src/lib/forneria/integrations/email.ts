import "server-only";
import { after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { emailEnabled, type OutboxAttachment } from "./email-transport";
import { drainEmailOutbox } from "./email-queue";
import { fmtPrice } from "../format";
import { CUISINE_META, normalizeCuisine, vocab } from "../cuisines";

/**
 * Forneria — emails transactionnels : templates + mise en file.
 *
 * sendEmail ne livre pas directement : il insère dans email_outbox puis
 * déclenche un drain après la réponse (limite Resend 2 req/s oblige à
 * centraliser tous les envois dans la file — voir email-queue.ts). ok = mis
 * en file ; la livraison et ses retries sont portés par l'outbox, le cron
 * emails draine en filet de sécurité. Ne throw jamais : les appelants
 * (server actions, cron) ne doivent pas échouer à cause de l'email.
 */

export { emailEnabled };

export type EmailContent = { subject: string; html: string; text: string };

export async function sendEmail(
  input: {
    to: string;
    replyTo?: string;
    /** Expéditeur dédié (emails CRM signés Pierre) ; défaut EMAIL_FROM. */
    from?: string;
    /** Pièces jointes : chemins du bucket privé, résolus à la livraison. */
    attachments?: OutboxAttachment[];
    /** Pas avant cet instant ISO : le cron emails le livrera à son passage suivant. */
    notBefore?: string;
  } & EmailContent
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!emailEnabled()) return { ok: false, error: "Email non configuré" };
  try {
    const svc = createServiceClient();
    const { data, error } = await svc
      .from("email_outbox")
      .insert({
        to_email: input.to,
        reply_to: input.replyTo || null,
        from_email: input.from || null,
        attachments: input.attachments ?? [],
        subject: input.subject,
        html: input.html,
        text_body: input.text,
        ...(input.notBefore ? { next_attempt_at: input.notBefore } : {}),
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: error?.message || "Mise en file impossible" };
    // Livraison quasi immédiate : draine une fois la réponse rendue.
    try {
      after(() => drainEmailOutbox());
    } catch {
      // Hors contexte de requête : le cron emails drainera.
    }
    return { ok: true, id: data.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Mise en file impossible" };
  }
}

// ----------------------------------------------------------------------------
// Templates — fonctions pures retournant { subject, html, text }
// ----------------------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * URL d'image utilisable dans un email réellement expédié (Resend) : le
 * destinataire — et les proxys d'images de Gmail/Apple Mail — doivent pouvoir
 * la charger, donc https public obligatoire ; une URL localhost (storage du
 * Supabase local) donnerait une icône cassée → on préfère le fallback.
 * En SMTP local (Mailpit), tout passe : le mail est lu depuis la même machine.
 */
function emailImageUrl(url?: string | null): string | null {
  if (!url) return null;
  if (!process.env.RESEND_API_KEY) return url;
  return /^https:\/\//i.test(url) && !/\/\/(localhost|127\.0\.0\.1)/i.test(url) ? url : null;
}

/**
 * Enveloppe HTML commune, alignée sur l'identité Forneria (même style que les
 * templates auth de supabase/templates/) : fond crème, carte blanche, logo de
 * la pizzeria en en-tête (wordmark texte à défaut), bouton tomate, footer
 * « via Forneria ».
 */
/**
 * Déclinaison par cuisine des emails clients : salutation (« Ciao », « Hola »,
 * « Salut »…), emoji signature et couleur d'accent. Pour une pizzeria, tout
 * reste strictement identique à l'historique (accent #c73a1d).
 */
function emailBits(cuisine?: string | null): { greeting: string; emoji: string; accent: string } {
  const c = normalizeCuisine(cuisine);
  const v = vocab(c);
  return { greeting: v.greeting, emoji: v.emoji, accent: c === "pizzeria" ? "#c73a1d" : CUISINE_META[c].brand.primary };
}

function layout(pizzeriaName: string, bodyHtml: string, logoUrl?: string | null, accent = "#c73a1d", footer?: string): string {
  const logo = emailImageUrl(logoUrl);
  const header = logo
    ? `<img src="${esc(logo)}" alt="${esc(pizzeriaName)}" height="64" style="display:block;height:64px;width:auto;max-width:220px;border-radius:12px;margin:0 auto 10px;" />
       <span style="font-family:Arial Black,Arial,sans-serif;font-size:13px;font-weight:900;letter-spacing:0.16em;text-transform:uppercase;color:${accent};">${esc(pizzeriaName)}</span>`
    : `<span style="font-family:Arial Black,Arial,sans-serif;font-size:19px;font-weight:900;letter-spacing:0.16em;text-transform:uppercase;color:${accent};">${esc(pizzeriaName)}</span>`;
  return `<!doctype html>
<html lang="fr"><body style="margin:0;padding:0;background-color:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#2b2018;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f6f3ee;padding:32px 16px;"><tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
      <tr><td align="center" style="padding-bottom:20px;">
        ${header}
      </td></tr>
      <tr><td style="background-color:#ffffff;border-radius:14px;padding:36px 32px;">
        ${bodyHtml}
      </td></tr>
      <tr><td align="center" style="padding-top:20px;">
        <p style="margin:0;font-size:12px;line-height:1.6;color:#8a7a6d;">${footer ? esc(footer) : `Email envoyé par ${esc(pizzeriaName)} via <strong style="color:${accent};">Forneria</strong>.`}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

function button(url: string, label: string, accent = "#c73a1d"): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px auto;"><tr><td align="center" style="border-radius:10px;background-color:${accent};">
    <a href="${esc(url)}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(label)}</a>
  </td></tr></table>`;
}

export function reviewRequestEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  cuisine?: string | null;
  clientName: string;
  url: string;
  itemNames: string[];
}): EmailContent {
  const { pizzeriaName, clientName, url, itemNames } = input;
  const { greeting, emoji, accent } = emailBits(input.cuisine);
  const first = clientName.trim().split(/\s+/)[0] || "toi";
  const itemsTxt = itemNames.length > 0 ? `, et donne une note à ${itemNames.join(" et ")}` : "";
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">${esc(greeting)} ${esc(first)} ! ${emoji}</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Merci pour ta visite. Ton retour compte énormément : dis-nous en deux clics ce que tu as pensé de ${esc(pizzeriaName)}${esc(itemsTxt)}.</p>
     ${button(url, "Donner mon avis", accent)}
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Ça prend moins d'une minute, promis.</p>`,
    input.logoUrl,
    accent
  );
  const text = `${greeting} ${first} !\n\nMerci pour ta visite. Dis-nous ce que tu as pensé de ${pizzeriaName}${itemsTxt}.\n\nDonner mon avis : ${url}\n\nÇa prend moins d'une minute, promis.`;
  return { subject: `Ton avis sur ${pizzeriaName} ?`, html, text };
}

export type OrderEmailLine = {
  name: string;
  qty: number;
  /** Noms des suppléments de la ligne (le prix est déjà compris dans lineTotal). */
  supplements?: string[];
  /** Prix de la ligne en € (qty × prix unitaire, suppléments inclus), null si le produit n'est plus au menu. */
  lineTotal: number | null;
  imageUrl: string | null;
};

export function orderConfirmationEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  clientName: string;
  ref: string;
  modeLabel: string;
  slotLabel: string;
  paid: boolean;
  total: number;
  deliveryFee: number;
  lines: OrderEmailLine[];
  address?: string;
  phone?: string;
  notes?: string;
  cuisine?: string | null;
}): EmailContent {
  const { pizzeriaName, clientName, ref, modeLabel, slotLabel, paid, total, deliveryFee, lines, address, phone, notes } = input;
  const { greeting, emoji, accent } = emailBits(input.cuisine);
  const first = clientName.trim().split(/\s+/)[0] || "toi";

  const rowsHtml = lines
    .map((l) => {
      const imgUrl = emailImageUrl(l.imageUrl);
      const img = imgUrl
        ? `<img src="${esc(imgUrl)}" width="52" height="52" alt="${esc(l.name)}" style="display:block;width:52px;height:52px;border-radius:10px;object-fit:cover;background-color:#f6f3ee;" />`
        : `<div style="width:52px;height:52px;border-radius:10px;background-color:#f6f3ee;font-size:24px;line-height:52px;text-align:center;">${emoji}</div>`;
      return `<tr>
        <td style="padding:8px 12px 8px 0;width:52px;vertical-align:middle;border-bottom:1px solid #f0e9e0;">${img}</td>
        <td style="padding:8px 0;font-size:15px;color:#2b2018;vertical-align:middle;border-bottom:1px solid #f0e9e0;">${l.qty > 1 ? `<strong>${l.qty} ×</strong> ` : ""}${esc(l.name)}${l.supplements?.length ? `<div style="font-size:13px;color:#8a7a6d;">${l.supplements.map((s) => `+ ${esc(s)}`).join(" · ")}</div>` : ""}</td>
        <td align="right" style="padding:8px 0 8px 12px;font-size:15px;color:#2b2018;white-space:nowrap;vertical-align:middle;border-bottom:1px solid #f0e9e0;">${l.lineTotal != null ? esc(fmtPrice(l.lineTotal)) : ""}</td>
      </tr>`;
    })
    .join("");
  const feeRow =
    deliveryFee > 0
      ? `<tr><td colspan="2" style="padding:10px 0 0;font-size:14px;color:#4a3c31;">Frais de livraison</td><td align="right" style="padding:10px 0 0 12px;font-size:14px;color:#4a3c31;white-space:nowrap;">${esc(fmtPrice(deliveryFee))}</td></tr>`
      : "";
  const totalRow = `<tr><td colspan="2" style="padding:12px 0 0;font-size:16px;font-weight:bold;color:#2b2018;">Total</td><td align="right" style="padding:12px 0 0 12px;font-size:16px;font-weight:bold;color:#2b2018;white-space:nowrap;">${esc(fmtPrice(total))}</td></tr>`;

  const badge = paid
    ? `<td style="border-radius:999px;background-color:#e8f3e3;padding:7px 16px;font-size:13.5px;font-weight:bold;color:#3d7a2e;">✓ Payée en ligne</td>`
    : `<td style="border-radius:999px;background-color:#fdeee9;padding:7px 16px;font-size:13.5px;font-weight:bold;color:#c73a1d;">À régler sur place</td>`;

  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Commande ${esc(ref)} confirmée ! ${emoji}</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">${esc(greeting)} ${esc(first)} ! On s'occupe de tout. Voici le récap :</p>
     <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr>${badge}</tr></table>
     <p style="margin:0 0 6px;font-size:16px;font-weight:bold;color:#2b2018;">${esc(modeLabel)} · ${esc(slotLabel)}</p>
     ${address ? `<p style="margin:0 0 6px;font-size:14px;color:#4a3c31;">📍 ${esc(address)}</p>` : ""}
     ${notes ? `<p style="margin:0 0 6px;font-size:14px;color:#4a3c31;">📝 ${esc(notes)}</p>` : ""}
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;border-collapse:collapse;">
       ${rowsHtml}
       ${feeRow}
       ${totalRow}
     </table>
     ${phone ? `<p style="margin:22px 0 0;font-size:13px;color:#8a7a6d;">Une question sur ta commande ? Appelle-nous au ${esc(phone)}.</p>` : ""}`,
    input.logoUrl,
    accent
  );

  const linesTxt = lines
    .map(
      (l) =>
        `- ${l.qty} × ${l.name}${l.supplements?.length ? ` (+ ${l.supplements.join(", + ")})` : ""}${l.lineTotal != null ? ` — ${fmtPrice(l.lineTotal)}` : ""}`,
    )
    .join("\n");
  const text = `${greeting} ${first} !

Ta commande ${ref} chez ${pizzeriaName} est confirmée.
Paiement : ${paid ? "payée en ligne" : "à régler sur place"}
${modeLabel} · ${slotLabel}
${address ? `Adresse : ${address}\n` : ""}${notes ? `Notes : ${notes}\n` : ""}
${linesTxt}
${deliveryFee > 0 ? `Frais de livraison — ${fmtPrice(deliveryFee)}\n` : ""}Total — ${fmtPrice(total)}
${phone ? `\nUne question ? Appelle-nous au ${phone}.` : ""}`;

  return { subject: `Commande ${ref} confirmée — ${pizzeriaName}`, html, text };
}

export function reservationConfirmationEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  name: string;
  dayLabel: string;
  timeLabel: string;
  party: number;
  address?: string;
  phone?: string;
  cuisine?: string | null;
  /** L'espace souhaité (« Terrasse ») — quand le client en a choisi un. */
  zoneLabel?: string;
}): EmailContent {
  const { pizzeriaName, name, dayLabel, timeLabel, party, address, phone, zoneLabel } = input;
  const { greeting, emoji, accent } = emailBits(input.cuisine);
  const first = name.trim().split(/\s+/)[0] || name;
  const details = `${dayLabel} à ${timeLabel} · ${party} ${party > 1 ? "personnes" : "personne"}`;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Ta table est réservée ! ${emoji}</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">${esc(greeting)} ${esc(first)} ! On t'attend :</p>
     <p style="margin:0 0 16px;font-size:17px;font-weight:bold;color:#2b2018;">${esc(details)}</p>
     ${zoneLabel ? `<p style="margin:0 0 8px;font-size:14px;color:#4a3c31;">Espace : ${esc(zoneLabel)}</p>` : ""}
     ${address ? `<p style="margin:0 0 8px;font-size:14px;color:#4a3c31;">📍 ${esc(address)}</p>` : ""}
     ${phone ? `<p style="margin:0 0 8px;font-size:14px;color:#4a3c31;">Un imprévu ? Appelle-nous au ${esc(phone)}.</p>` : ""}
     <p style="margin:16px 0 0;font-size:15px;color:#4a3c31;">À très vite !</p>`,
    input.logoUrl,
    accent
  );
  const text = `${greeting} ${first} !\n\nTa table est réservée : ${details}.\n${zoneLabel ? `Espace : ${zoneLabel}\n` : ""}${address ? `Adresse : ${address}\n` : ""}${phone ? `Un imprévu ? Appelle-nous au ${phone}.\n` : ""}\nÀ très vite !`;
  return { subject: `Réservation confirmée — ${pizzeriaName}`, html, text };
}

export function reservationReminderEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  name: string;
  dayLabel: string;
  timeLabel: string;
  party: number;
  address?: string;
  phone?: string;
  cuisine?: string | null;
}): EmailContent {
  const { pizzeriaName, name, dayLabel, timeLabel, party, address, phone } = input;
  const { greeting, emoji, accent } = emailBits(input.cuisine);
  const first = name.trim().split(/\s+/)[0] || name;
  const details = `${dayLabel} à ${timeLabel} · ${party} ${party > 1 ? "personnes" : "personne"}`;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">On t'attend demain ! ${emoji}</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">${esc(greeting)} ${esc(first)} ! Petit rappel de ta réservation :</p>
     <p style="margin:0 0 16px;font-size:17px;font-weight:bold;color:#2b2018;">${esc(details)}</p>
     ${address ? `<p style="margin:0 0 8px;font-size:14px;color:#4a3c31;">📍 ${esc(address)}</p>` : ""}
     ${phone ? `<p style="margin:0 0 8px;font-size:14px;color:#4a3c31;">Un imprévu ? Appelle-nous au ${esc(phone)}.</p>` : ""}`,
    input.logoUrl,
    accent
  );
  const text = `${greeting} ${first} !\n\nPetit rappel : on t'attend demain. ${details}.\n${address ? `Adresse : ${address}\n` : ""}${phone ? `Un imprévu ? Appelle-nous au ${phone}.\n` : ""}`;
  return { subject: `À demain chez ${pizzeriaName} !`, html, text };
}

/** Au pizzaiolo : la liaison Instagram a expiré ou a été révoquée. */
export function instagramDisconnectedEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  reason: string;
}): EmailContent {
  const { pizzeriaName, reason } = input;
  const settingsUrl = `${process.env.NEXT_PUBLIC_SITE_URL || ""}/dashboard/reglages`;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Ton compte Instagram est délié</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">${esc(reason)} Tes actualités déjà publiées restent visibles sur ton site, mais les nouveaux posts Instagram ne seront plus synchronisés.</p>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Pour reprendre la synchronisation, reconnecte ton compte depuis tes réglages :</p>
     ${button(settingsUrl, "Reconnecter Instagram")}
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Cela arrive notamment après un changement de mot de passe Instagram ou une révocation de l'autorisation.</p>`,
    input.logoUrl
  );
  const text = `Ton compte Instagram est délié.\n\n${reason} Tes actualités déjà publiées restent visibles sur ton site, mais les nouveaux posts Instagram ne seront plus synchronisés.\n\nReconnecte ton compte : ${settingsUrl}`;
  return { subject: `Instagram délié — ${pizzeriaName}`, html, text };
}

/**
 * Au pizzaiolo : pendant un appel, le standard a pris un message ou une
 * demande de rappel — la seule issue d'appel qui mérite un email, les
 * commandes et réservations tombant déjà dans les listes du dashboard.
 */
export function standardMessageEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  who: string;
  phone: string;
  callback: boolean;
  note: string;
  summary?: string | null;
  callsUrl: string;
}): EmailContent {
  const { pizzeriaName, who, phone, callback, note, summary, callsUrl } = input;
  const title = callback ? `${who} demande à être rappelé` : `Un message de ${who}`;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">${esc(title)}</h1>
     <p style="margin:0 0 12px;font-size:15px;line-height:1.65;color:#4a3c31;">Ton standard téléphonique a pris ce message${callback ? " et promis un rappel" : ""} :</p>
     <blockquote style="margin:0 0 16px;padding:12px 16px;border-left:3px solid #c73a1d;background:#faf5ee;font-size:15px;line-height:1.6;color:#2b2018;white-space:pre-wrap;">${esc(note || summary || "—")}</blockquote>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Numéro : <strong>${esc(phone)}</strong></p>
     ${summary && note ? `<p style="margin:0 0 16px;font-size:13.5px;line-height:1.6;color:#8a7a6d;">Résumé de l'appel : ${esc(summary)}</p>` : ""}
     ${button(callsUrl, "Voir l'appel")}`,
    input.logoUrl
  );
  const text = `${title}\n\n${note || summary || "—"}\n\nNuméro : ${phone}\n\nVoir l'appel : ${callsUrl}`;
  return { subject: `${callback ? "À rappeler" : "Message"} — ${who} · ${pizzeriaName}`, html, text };
}

/**
 * Au prospect dont le compte existait déjà : le site vient de lui être
 * transféré depuis le bandeau de prospection — il n'a plus qu'à se connecter.
 */
export function prospectTransferredEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  loginUrl: string;
  siteUrl: string;
  /** L'offre du lien d'invitation, accordée : « 14 jours gratuits », « 1 an gratuit »… */
  offer: string;
}): EmailContent {
  const { pizzeriaName, loginUrl, siteUrl, offer } = input;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Ton site est à toi ! 🍕</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Le site de <strong>${esc(pizzeriaName)}</strong> vient d'être transféré sur ton compte. Carte, photos, commandes en ligne : tout t'appartient, avec <strong>${esc(offer)}</strong> à partir d'aujourd'hui.</p>
     ${button(loginUrl, "Accéder à mon site")}
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Ton site public reste visible ici : <a href="${esc(siteUrl)}" style="color:#c73a1d;">${esc(siteUrl)}</a></p>`,
    input.logoUrl
  );
  const text = `Ton site est à toi !\n\nLe site de ${pizzeriaName} vient d'être transféré sur ton compte, avec ${offer} à partir d'aujourd'hui.\n\nConnecte-toi : ${loginUrl}\nTon site public : ${siteUrl}`;
  return { subject: `${pizzeriaName} — ton site est à toi (${offer})`, html, text };
}

/**
 * Au prospect sans compte : il doit s'inscrire avec l'email saisi dans le
 * bandeau — le transfert se fait automatiquement à sa première connexion
 * (claimPendingInvitesByEmail, correspondance sur l'email).
 */
export function prospectSignupEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  signupUrl: string;
  /** L'offre du lien d'invitation, accordée : « 14 jours gratuits », « 1 an gratuit »… */
  offer: string;
}): EmailContent {
  const { pizzeriaName, signupUrl, offer } = input;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Plus qu'une étape pour récupérer ton site 🍕</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Le site de <strong>${esc(pizzeriaName)}</strong> t'attend. Crée ton compte <strong>avec cette adresse email</strong> : le site sera transféré automatiquement à ta première connexion, avec <strong>${esc(offer)}</strong> à partir de ce jour-là.</p>
     ${button(signupUrl, "Créer mon compte")}
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Important : utilise bien cette adresse email à l'inscription, c'est elle qui déclenche le transfert.</p>`,
    input.logoUrl
  );
  const text = `Plus qu'une étape pour récupérer ton site.\n\nCrée ton compte avec cette adresse email : le site de ${pizzeriaName} sera transféré automatiquement à ta première connexion, avec ${offer} à partir de ce jour-là.\n\nInscription : ${signupUrl}`;
  return { subject: `${pizzeriaName} — récupère ton site (${offer})`, html, text };
}

// ----------------------------------------------------------------------------
// Offre « site sur-mesure » (499 € HT) — demande envoyée depuis « Mes pages ».
// ----------------------------------------------------------------------------

/** À Forneria : un pizzaiolo veut aller plus loin sur le design de sa vitrine. */
export function customSiteRequestEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  slug: string;
  ownerEmail: string;
  phone: string;
  brief: string;
  refs: string;
  siteUrl: string;
}): EmailContent {
  const { pizzeriaName, slug, ownerEmail, phone, brief, refs, siteUrl } = input;
  const line = (label: string, value: string) =>
    value ? `<p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:#4a3c31;"><strong>${esc(label)}</strong><br />${esc(value).replace(/\n/g, "<br />")}</p>` : "";
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Demande de site sur-mesure</h1>
     <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4a3c31;"><strong>${esc(pizzeriaName)}</strong> (/${esc(slug)}) veut pousser le design de sa vitrine.</p>
     ${line("Ce qu'il veut", brief)}
     ${line("Ce qu'il aime", refs)}
     ${line("Pour le rappeler", [phone, ownerEmail].filter(Boolean).join(" · "))}
     ${button(siteUrl, "Voir sa vitrine")}`,
    input.logoUrl,
  );
  const text = `Demande de site sur-mesure — ${pizzeriaName} (/${slug})

Ce qu'il veut :
${brief}
${refs ? `\nCe qu'il aime :\n${refs}\n` : ""}
Pour le rappeler : ${[phone, ownerEmail].filter(Boolean).join(" · ")}
Sa vitrine : ${siteUrl}`;
  return { subject: `Site sur-mesure — ${pizzeriaName}`, html, text };
}

/** Au pizzaiolo : sa demande est bien arrivée, on le rappelle. */
export function customSiteRequestAckEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  cuisine?: string | null;
  priceHt: number;
}): EmailContent {
  const { pizzeriaName, priceHt } = input;
  const { greeting, emoji, accent } = emailBits(input.cuisine);
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">C'est noté ${emoji}</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">${esc(greeting)} ! On a bien reçu ta demande pour le site sur-mesure de <strong>${esc(pizzeriaName)}</strong>. On te rappelle sous 48 h pour en parler de vive voix : ce que tu veux montrer, ton ambiance, tes photos.</p>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Rien ne change d'ici là : ton site tourne, tes commandes arrivent, ta carte reste la tienne. Le sur-mesure vient par-dessus, et il est à <strong>${priceHt} € HT</strong>, une seule fois.</p>
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Une précision à ajouter ? Réponds simplement à cet email.</p>`,
    input.logoUrl,
    accent,
  );
  const text = `${greeting} !

On a bien reçu ta demande pour le site sur-mesure de ${pizzeriaName}. On te rappelle sous 48 h pour en parler : ce que tu veux montrer, ton ambiance, tes photos.

Rien ne change d'ici là : ton site tourne, tes commandes arrivent, ta carte reste la tienne. Le sur-mesure vient par-dessus, à ${priceHt} € HT, une seule fois.

Une précision à ajouter ? Réponds simplement à cet email.`;
  return { subject: `Ta demande de site sur-mesure — ${pizzeriaName}`, html, text };
}

// ----------------------------------------------------------------------------
// Transfert de propriété par le pizzaiolo (vente du fonds de commerce).
// Aucune mention de gratuité : l'abonnement est inchangé, géré à la main.
// ----------------------------------------------------------------------------

/** Au repreneur : le vendeur lui transmet son site — lien /reprise/{token}. */
export function ownerTransferInviteEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  claimUrl: string;
}): EmailContent {
  const { pizzeriaName, claimUrl } = input;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Le site de ${esc(pizzeriaName)} t'attend</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Le propriétaire actuel de <strong>${esc(pizzeriaName)}</strong> te transmet son site : carte, commandes en ligne, réservations, réglages — tout sera à toi. Clique ci-dessous, connecte-toi ou crée ton compte : le transfert se fait automatiquement.</p>
     ${button(claimUrl, "Récupérer le site")}
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Ce lien est valable 30 jours. Si tu n'es pas concerné par cette reprise, ignore simplement cet email.</p>`,
    input.logoUrl
  );
  const text = `Le site de ${pizzeriaName} t'attend.\n\nLe propriétaire actuel te transmet son site : carte, commandes en ligne, réservations, réglages — tout sera à toi. Connecte-toi ou crée ton compte, le transfert se fait automatiquement.\n\nRécupérer le site : ${claimUrl}\n\nCe lien est valable 30 jours. Si tu n'es pas concerné par cette reprise, ignore simplement cet email.`;
  return { subject: `${pizzeriaName} — le site du restaurant t'attend`, html, text };
}

/** Au repreneur, au transfert effectif : le site est sur son compte. */
export function ownerTransferCompletedEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  loginUrl: string;
  siteUrl: string;
}): EmailContent {
  const { pizzeriaName, loginUrl, siteUrl } = input;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Le site est à toi 🍕</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Le site de <strong>${esc(pizzeriaName)}</strong> vient d'être transféré sur ton compte. Carte, photos, commandes en ligne : tout t'appartient. Concernant l'abonnement, on te recontacte très vite pour la suite.</p>
     ${button(loginUrl, "Accéder à mon site")}
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Ton site public reste visible ici : <a href="${esc(siteUrl)}" style="color:#c73a1d;">${esc(siteUrl)}</a></p>`,
    input.logoUrl
  );
  const text = `Le site est à toi.\n\nLe site de ${pizzeriaName} vient d'être transféré sur ton compte. Carte, photos, commandes en ligne : tout t'appartient. Concernant l'abonnement, on te recontacte très vite pour la suite.\n\nConnecte-toi : ${loginUrl}\nTon site public : ${siteUrl}`;
  return { subject: `${pizzeriaName} — le site est à toi`, html, text };
}

/** Au vendeur, au transfert effectif : son compte n'a plus accès au site. */
export function ownerTransferSellerEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  buyerEmail: string;
}): EmailContent {
  const { pizzeriaName, buyerEmail } = input;
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">Transfert terminé</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">C'est fait : le repreneur (<strong>${esc(buyerEmail)}</strong>) a récupéré le site de <strong>${esc(pizzeriaName)}</strong>. Ton compte n'y a plus accès — carte, commandes et réglages sont désormais entre ses mains.</p>
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Ton compte Forneria reste actif : si tu ouvres un nouvel établissement un jour, il t'attend. Merci d'avoir fait un bout de chemin avec nous, et bonne route !</p>`,
    input.logoUrl
  );
  const text = `Transfert terminé.\n\nC'est fait : le repreneur (${buyerEmail}) a récupéré le site de ${pizzeriaName}. Ton compte n'y a plus accès — carte, commandes et réglages sont désormais entre ses mains.\n\nTon compte Forneria reste actif : si tu ouvres un nouvel établissement un jour, il t'attend. Merci d'avoir fait un bout de chemin avec nous, et bonne route !`;
  return { subject: `${pizzeriaName} — transfert terminé`, html, text };
}

/**
 * Au salarié invité : son patron lui ouvre un accès au back-office, limité aux
 * sections qu'il a cochées — lien /rejoindre/{token}. La liste des sections
 * est dans le mail : le salarié sait avant de cliquer ce qu'il vient faire.
 */
export function staffInviteEmail(input: {
  pizzeriaName: string;
  logoUrl?: string | null;
  cuisine?: string | null;
  sectionLabels: string[];
  joinUrl: string;
  expiryDays: number;
}): EmailContent {
  const { pizzeriaName, sectionLabels, joinUrl, expiryDays } = input;
  const { greeting, accent } = emailBits(input.cuisine);
  const list = sectionLabels.map((l) => `<li style="margin:0 0 6px;">${esc(l)}</li>`).join("");
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">${esc(greeting)} — ${esc(pizzeriaName)} t'ouvre son back-office</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Tu vas avoir ton propre accès à <strong>${esc(pizzeriaName)}</strong>, avec ton email et ton mot de passe à toi. Voilà ce que tu pourras faire :</p>
     <ul style="margin:0 0 18px;padding-left:20px;font-size:15px;line-height:1.6;color:#4a3c31;">${list}</ul>
     <p style="margin:0 0 4px;font-size:15px;line-height:1.65;color:#4a3c31;">Clique ci-dessous : tu crées ton compte en une minute, et l'accès s'ouvre tout seul.</p>
     ${button(joinUrl, "Créer mon accès", accent)}
     <p style="margin:0;font-size:13px;color:#8a7a6d;">Ce lien est valable ${expiryDays} jours et n'est valable que pour toi. Si tu ne travailles pas chez ${esc(pizzeriaName)}, ignore simplement cet email.</p>`,
    input.logoUrl,
    accent,
  );
  const text = `${greeting} — ${pizzeriaName} t'ouvre son back-office.\n\nTu vas avoir ton propre accès, avec ton email et ton mot de passe à toi. Voilà ce que tu pourras faire :\n${sectionLabels.map((l) => `- ${l}`).join("\n")}\n\nCréer mon accès : ${joinUrl}\n\nCe lien est valable ${expiryDays} jours et n'est valable que pour toi. Si tu ne travailles pas chez ${pizzeriaName}, ignore simplement cet email.`;
  return { subject: `${pizzeriaName} — ton accès au back-office`, html, text };
}

// ----------------------------------------------------------------------------
// Abonnement Forneria — emails de la PLATEFORME (l'expéditeur est Forneria,
// pas la pizzeria) : reçu, prélèvement refusé, rappel de fin d'essai, carte
// enregistrée, et la note interne pour l'admin.
// ----------------------------------------------------------------------------

const PLATFORM_ACCENT = "#c73a1d";
const PLATFORM_FOOTER = "Forneria — ton abonnement se gère dans Réglages → Abonnement. Une question ? Réponds à cet email.";
const abLayout = (bodyHtml: string) => layout("Forneria", bodyHtml, null, PLATFORM_ACCENT, PLATFORM_FOOTER);
const abH1 = (text: string) => `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#2b2018;">${esc(text)}</h1>`;
const abP = (html: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#4a3c31;">${html}</p>`;
const abSmall = (html: string) => `<p style="margin:0;font-size:13px;line-height:1.6;color:#8a7a6d;">${html}</p>`;

export function subscriptionReceiptEmail(input: { pizzeriaName: string; totalLabel: string; periodLabel: string; invoiceUrl: string; cardLabel: string }): EmailContent {
  const html = abLayout(
    `${abH1("Merci — ton abonnement est réglé")}
     ${abP(`Le prélèvement de <strong>${esc(input.totalLabel)}</strong> pour <strong>${esc(input.pizzeriaName)}</strong> est passé sur ta carte (${esc(input.cardLabel)}).`)}
     ${abP(`Période couverte : ${esc(input.periodLabel)}.`)}
     ${button(input.invoiceUrl, "Voir ma facture", PLATFORM_ACCENT)}
     ${abSmall("Sans engagement : tu peux résilier à tout moment depuis Réglages → Abonnement, l'accès court jusqu'à la fin de la période payée.")}`,
  );
  const text = `Merci — ton abonnement Forneria est réglé.\n\nPrélèvement de ${input.totalLabel} pour ${input.pizzeriaName} sur ta carte (${input.cardLabel}).\nPériode couverte : ${input.periodLabel}.\n\nVoir ma facture : ${input.invoiceUrl}\n\nSans engagement : résiliable à tout moment depuis Réglages → Abonnement.`;
  return { subject: `Forneria — reçu de ${input.totalLabel} (${input.pizzeriaName})`, html, text };
}

export function subscriptionChargeFailedEmail(input: { pizzeriaName: string; totalLabel: string; retryLabel: string | null; lastAttempt: boolean; updateUrl: string }): EmailContent {
  const next = input.lastAttempt
    ? "C'était la dernière tentative : ton back-office est fermé jusqu'à ce que le mois soit réglé — la vitrine, elle, reste en ligne."
    : input.retryLabel
      ? `On réessaiera le ${input.retryLabel}. Pour ne pas attendre, mets ta carte à jour maintenant : le mois est réglé aussitôt.`
      : "Mets ta carte à jour : le mois est réglé aussitôt.";
  const html = abLayout(
    `${abH1("Le prélèvement de ton abonnement a été refusé")}
     ${abP(`Ta banque a refusé le prélèvement de <strong>${esc(input.totalLabel)}</strong> pour <strong>${esc(input.pizzeriaName)}</strong>. Ça arrive : plafond atteint, carte expirée, opposition.`)}
     ${abP(esc(next))}
     ${button(input.updateUrl, input.lastAttempt ? "Régler le mois en cours" : "Mettre ma carte à jour", PLATFORM_ACCENT)}
     ${abSmall("Rien d'autre à faire de ton côté. Si le souci persiste, réponds à cet email.")}`,
  );
  const text = `Le prélèvement de ton abonnement Forneria a été refusé.\n\nTa banque a refusé le prélèvement de ${input.totalLabel} pour ${input.pizzeriaName}.\n${next}\n\n${input.updateUrl}`;
  return { subject: `Forneria — prélèvement refusé (${input.pizzeriaName})`, html, text };
}

export function subscriptionTrialReminderEmail(input: { pizzeriaName: string; daysLeft: number; trialEndLabel: string; priceLabel: string; url: string }): EmailContent {
  const over = input.daysLeft <= 0;
  const headline = over ? "Ton essai gratuit est terminé" : `Ton essai gratuit se termine dans ${input.daysLeft} jour${input.daysLeft > 1 ? "s" : ""}`;
  const body = over
    ? `L'essai gratuit de ${input.pizzeriaName} est terminé. Ta vitrine reste en ligne, mais le back-office est fermé tant que le premier mois n'est pas réglé.`
    : `Le ${input.trialEndLabel}, l'essai gratuit de ${input.pizzeriaName} prendra fin. Pour continuer sans coupure, enregistre ta carte : rien n'est débité avant cette date.`;
  const html = abLayout(
    `${abH1(headline)}
     ${abP(esc(body))}
     ${abP(`Ensuite, c'est <strong>${esc(input.priceLabel)} par mois</strong>, sans engagement — tu arrêtes quand tu veux.`)}
     ${button(input.url, over ? "Activer mon abonnement" : "Enregistrer ma carte", PLATFORM_ACCENT)}
     ${abSmall("Tu ne veux pas continuer ? Ne fais rien : ton compte se ferme simplement, sans frais.")}`,
  );
  const text = `${headline}.\n\n${body}\nEnsuite, ${input.priceLabel} par mois, sans engagement.\n\n${input.url}\n\nTu ne veux pas continuer ? Ne fais rien : ton compte se ferme simplement, sans frais.`;
  return { subject: `Forneria — ${headline.charAt(0).toLowerCase()}${headline.slice(1)}`, html, text };
}

export function subscriptionCardSavedEmail(input: { pizzeriaName: string; cardLabel: string; firstChargeLabel: string | null; priceLabel: string; url: string }): EmailContent {
  const when = input.firstChargeLabel
    ? `Le premier prélèvement de ${input.priceLabel} partira le ${input.firstChargeLabel}, puis chaque mois à la même date.`
    : `Les prélèvements de ${input.priceLabel} partiront chaque mois sur cette carte.`;
  const html = abLayout(
    `${abH1("Ta carte est enregistrée")}
     ${abP(`Merci ! La carte <strong>${esc(input.cardLabel)}</strong> est enregistrée pour l'abonnement de <strong>${esc(input.pizzeriaName)}</strong>. Rien n'a été débité : l'empreinte de vérification est annulée aussitôt.`)}
     ${abP(esc(when))}
     ${button(input.url, "Voir mon abonnement", PLATFORM_ACCENT)}
     ${abSmall("Sans engagement : résiliable à tout moment depuis Réglages → Abonnement.")}`,
  );
  const text = `Ta carte ${input.cardLabel} est enregistrée pour l'abonnement de ${input.pizzeriaName}. Rien n'a été débité.\n${when}\n\n${input.url}`;
  return { subject: `Forneria — carte enregistrée (${input.pizzeriaName})`, html, text };
}

/** Note interne pour l'admin plateforme (encaissement, impayé). */
export function platformNoteEmail(input: { subject: string; lines: string[] }): EmailContent {
  const html = abLayout(`${abH1(input.subject)}${input.lines.map((l) => abP(esc(l))).join("")}`);
  return { subject: `[Forneria] ${input.subject}`, html, text: `${input.subject}\n\n${input.lines.join("\n")}` };
}

/**
 * À Pierre : une pizzeria a scanné le dépliant et laissé son nom et son e-mail
 * sur forneria.fr/mon-site. Le Reply-To de l'envoi est l'e-mail du prospect :
 * répondre à cette alerte lui écrit directement.
 */
export function freeSiteRequestEmail(input: {
  pizzeriaName: string;
  email: string;
  source: string;
  requestedLabel: string;
  deadlineLabel: string;
  crmUrl: string;
}): EmailContent {
  const { pizzeriaName, email, source, requestedLabel, deadlineLabel, crmUrl } = input;
  const row = (label: string, valueHtml: string) =>
    `<tr><td style="padding:6px 14px 6px 0;font-size:14px;color:#8a7a6d;white-space:nowrap;vertical-align:top;">${esc(label)}</td><td style="padding:6px 0;font-size:15px;color:#2b2018;">${valueHtml}</td></tr>`;
  const html = layout(
    "Forneria",
    `${abH1("Nouvelle demande de site")}
     ${abP(`<strong>${esc(pizzeriaName)}</strong> veut son site prêt en 48 h, depuis forneria.fr/mon-site.`)}
     <table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 6px;">
       ${row("Pizzeria", `<strong>${esc(pizzeriaName)}</strong>`)}
       ${row("E-mail", `<a href="mailto:${esc(email)}" style="color:${PLATFORM_ACCENT};">${esc(email)}</a>`)}
       ${row("Source", esc(source))}
       ${row("Demande", esc(requestedLabel))}
       ${row("À livrer avant", `<strong style="color:${PLATFORM_ACCENT};">${esc(deadlineLabel)}</strong>`)}
     </table>
     ${button(crmUrl, "Ouvrir la prospection")}
     ${abSmall(`Réponds à cet e-mail : ta réponse part directement à ${esc(email)}.`)}`,
    null,
    PLATFORM_ACCENT,
    "Forneria — demande reçue sur forneria.fr/mon-site (dépliant).",
  );
  const text = `Nouvelle demande de site : ${pizzeriaName}

Pizzeria : ${pizzeriaName}
E-mail : ${email}
Source : ${source}
Demande : ${requestedLabel}
À livrer avant : ${deadlineLabel}

La carte est dans la prospection : ${crmUrl}

Réponds à cet e-mail : ta réponse part directement à ${email}.`;
  return { subject: `Nouvelle demande de site : ${pizzeriaName}`, html, text };
}

/* ------------------------------------------------------------------ Forum */

const FORUM_FOOTER = "Forneria — le forum des pizzaiolos de France. Tu reçois cet email parce que tu suis ce sujet.";
const forumLayout = (bodyHtml: string) => layout("Forneria", bodyHtml, null, PLATFORM_ACCENT, FORUM_FOOTER);

/** « Quelqu'un a répondu à un sujet que tu suis ». */
export function forumReplyEmail(input: {
  topicTitle: string;
  authorName: string;
  excerpt: string;
  url: string;
  unfollowUrl: string;
  unsubscribeUrl: string;
}): EmailContent {
  const html = forumLayout(
    `${abH1(`${esc(input.authorName)} a répondu`)}
     ${abP(`Dans le sujet <strong>${esc(input.topicTitle)}</strong> :`)}
     <blockquote style="margin:0 0 16px;padding:10px 14px;border-left:3px solid ${PLATFORM_ACCENT};background:#faf6ee;color:#4a3c31;font-size:15px;line-height:1.6;">${esc(input.excerpt)}</blockquote>
     ${button(input.url, "Lire la réponse", PLATFORM_ACCENT)}
     ${abSmall(`<a href="${esc(input.unfollowUrl)}" style="color:#8a7a6d;">Ne plus suivre ce sujet</a> · <a href="${esc(input.unsubscribeUrl)}" style="color:#8a7a6d;">Ne plus recevoir aucune notification du forum</a>`)}`,
  );
  const text = `${input.authorName} a répondu dans « ${input.topicTitle} » :\n\n${input.excerpt}\n\nLire la réponse : ${input.url}\n\nNe plus suivre ce sujet : ${input.unfollowUrl}\nNe plus recevoir de notification du forum : ${input.unsubscribeUrl}`;
  return { subject: `${input.authorName} a répondu : ${input.topicTitle}`, html, text };
}

/* ------------------------------------------------------------------ Emploi */

const JOBS_FOOTER = "Forneria — offres d'emploi entre pizzerias et pizzaiolos, sans intermédiaire.";
const jobsLayout = (bodyHtml: string) => layout("Forneria", bodyHtml, null, PLATFORM_ACCENT, JOBS_FOOTER);

/** Au recruteur : une candidature vient d'arriver (CV en pièce jointe s'il y en a un). */
export function jobApplicationEmail(input: {
  offerTitle: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string | null;
  message: string;
  hasCv: boolean;
  manageUrl: string;
}): EmailContent {
  const contact = [esc(input.candidateEmail), input.candidatePhone ? esc(input.candidatePhone) : null].filter(Boolean).join(" · ");
  const html = jobsLayout(
    `${abH1(`Nouvelle candidature : ${esc(input.candidateName)}`)}
     ${abP(`Pour ton offre <strong>${esc(input.offerTitle)}</strong>.`)}
     ${abP(`Contact : ${contact}`)}
     ${input.message ? `<blockquote style="margin:0 0 16px;padding:10px 14px;border-left:3px solid ${PLATFORM_ACCENT};background:#faf6ee;color:#4a3c31;font-size:15px;line-height:1.6;white-space:pre-wrap;">${esc(input.message)}</blockquote>` : ""}
     ${input.hasCv ? abP("Le CV est en pièce jointe.") : abP("Pas de CV joint.")}
     ${button(input.manageUrl, "Voir mes candidatures", PLATFORM_ACCENT)}
     ${abSmall("Réponds directement à cet email pour écrire au candidat.")}`,
  );
  const text = `Nouvelle candidature de ${input.candidateName} pour « ${input.offerTitle} ».\n\nContact : ${input.candidateEmail}${input.candidatePhone ? ` · ${input.candidatePhone}` : ""}\n\n${input.message || "(pas de message)"}\n\n${input.hasCv ? "Le CV est en pièce jointe." : "Pas de CV joint."}\n\nMes candidatures : ${input.manageUrl}`;
  return { subject: `Candidature : ${input.candidateName} — ${input.offerTitle}`, html, text };
}

/** Au candidat : accusé de réception. */
export function jobApplicationAckEmail(input: { offerTitle: string; pizzeriaName: string; offerUrl: string }): EmailContent {
  const html = jobsLayout(
    `${abH1("Ta candidature est envoyée")}
     ${abP(`<strong>${esc(input.pizzeriaName)}</strong> a reçu ta candidature pour <strong>${esc(input.offerTitle)}</strong>. C'est la pizzeria qui te répondra directement, par email ou par téléphone.`)}
     ${button(input.offerUrl, "Revoir l'offre", PLATFORM_ACCENT)}
     ${abSmall("Forneria ne fait que transmettre : aucune donnée n'est vendue, ton CV est effacé de nos serveurs après 90 jours.")}`,
  );
  const text = `Ta candidature pour « ${input.offerTitle} » a bien été transmise à ${input.pizzeriaName}. C'est la pizzeria qui te répondra directement.\n\nRevoir l'offre : ${input.offerUrl}`;
  return { subject: `Candidature envoyée : ${input.offerTitle} (${input.pizzeriaName})`, html, text };
}

/** Au recruteur, 3 jours avant l'échéance de l'offre. */
export function jobExpiryReminderEmail(input: { offerTitle: string; validThroughLabel: string; renewUrl: string }): EmailContent {
  const html = jobsLayout(
    `${abH1("Ton offre expire bientôt")}
     ${abP(`<strong>${esc(input.offerTitle)}</strong> ne sera plus visible après le ${esc(input.validThroughLabel)}. Poste toujours ouvert ? Prolonge-la de 30 jours en un clic. Poste pourvu ? Marque-la comme pourvue, et bravo.`)}
     ${button(input.renewUrl, "Gérer mon offre", PLATFORM_ACCENT)}`,
  );
  const text = `Ton offre « ${input.offerTitle} » ne sera plus visible après le ${input.validThroughLabel}.\n\nProlonger ou marquer comme pourvue : ${input.renewUrl}`;
  return { subject: `Ton offre expire le ${input.validThroughLabel} : ${input.offerTitle}`, html, text };
}

// ----------------------------------------------------------------------------
// Compta — l'export mensuel envoyé au comptable de la pizzeria.
// ----------------------------------------------------------------------------

/**
 * Au cabinet comptable : le mois des ventes, en deux fichiers joints (récap par
 * jour, journal des tickets). Vouvoiement — ce n'est pas le pizzaiolo qui lit.
 * Le corps donne les totaux, pour qu'un coup d'œil suffise à rapprocher, et dit
 * ce que l'export couvre : les ventes encaissées dans Forneria, rien d'autre.
 */
export function accountantExportEmail(input: {
  pizzeriaName: string;
  legalName?: string | null;
  logoUrl?: string | null;
  /** « septembre 2026 ». */
  monthLabel: string;
  tickets: number;
  totalTtc: string;
  vatRows: { rate: string; base: string; vat: string }[];
  paymentRows: { label: string; amount: string }[];
  /** Le mois est-il clôturé (chiffres figés) ou encore ouvert (provisoire) ? */
  closed: boolean;
}): EmailContent {
  const { pizzeriaName, monthLabel } = input;
  const who = input.legalName && input.legalName !== pizzeriaName ? `${pizzeriaName} (${input.legalName})` : pizzeriaName;
  const cellStyle = "padding:6px 8px;border-bottom:1px solid #eee4d8;font-size:14px;color:#4a3c31;";
  const vat = input.vatRows
    .map((r) => `<tr><td style="${cellStyle}">${esc(r.rate)}</td><td style="${cellStyle}text-align:right;">${esc(r.base)}</td><td style="${cellStyle}text-align:right;">${esc(r.vat)}</td></tr>`)
    .join("");
  const pay = input.paymentRows.map((r) => `<tr><td style="${cellStyle}">${esc(r.label)}</td><td style="${cellStyle}text-align:right;">${esc(r.amount)}</td></tr>`).join("");
  const html = layout(
    pizzeriaName,
    `<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#2b2018;">Ventes de ${esc(monthLabel)}</h1>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a3c31;">Bonjour,<br />Voici l'export des ventes de <strong>${esc(who)}</strong> pour ${esc(monthLabel)}${input.closed ? ", période clôturée" : " — <strong>provisoire</strong> : le mois n'est pas encore clôturé"}. Deux fichiers sont joints, au format tableur (point-virgule, virgule décimale) : le récapitulatif par jour et le journal des tickets.</p>
     <p style="margin:0 0 6px;font-size:15px;color:#2b2018;"><strong>${input.tickets} ticket${input.tickets > 1 ? "s" : ""} · ${esc(input.totalTtc)} TTC</strong></p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0 18px;border-collapse:collapse;">
       <tr><td style="${cellStyle}font-weight:bold;">TVA</td><td style="${cellStyle}font-weight:bold;text-align:right;">Base HT</td><td style="${cellStyle}font-weight:bold;text-align:right;">TVA</td></tr>
       ${vat}
     </table>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:collapse;">
       <tr><td style="${cellStyle}font-weight:bold;">Règlements</td><td style="${cellStyle}font-weight:bold;text-align:right;">Montant</td></tr>
       ${pay}
     </table>
     <p style="margin:0;font-size:13px;line-height:1.6;color:#8a7a6d;">L'export couvre les ventes enregistrées dans le registre de caisse Forneria (commandes en ligne, comptoir, salle). Une vente encaissée sur une autre caisse n'y figure pas. Les paiements en ligne sont versés par Stancer, commission déduite : le relevé Stancer fait foi pour le rapprochement bancaire.</p>`,
    input.logoUrl,
  );
  const text = `Ventes de ${monthLabel} — ${who}\n\n${input.tickets} tickets, ${input.totalTtc} TTC${input.closed ? "" : " (provisoire, mois non clôturé)"}.\n\nTVA :\n${input.vatRows.map((r) => `${r.rate} : base ${r.base}, TVA ${r.vat}`).join("\n")}\n\nRèglements :\n${input.paymentRows.map((r) => `${r.label} : ${r.amount}`).join("\n")}\n\nFichiers joints : récapitulatif par jour et journal des tickets.`;
  return { subject: `${pizzeriaName} — ventes de ${monthLabel}`, html, text };
}
