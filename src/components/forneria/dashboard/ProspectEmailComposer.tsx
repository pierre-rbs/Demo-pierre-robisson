"use client";

/**
 * Forneria — composeur d'email CRM inline + visionneuse du fil.
 *
 * InlineEmailComposer vit DANS le formulaire de contact du journal (Méthode =
 * Email, mode « Envoyer ») — plus de modale ni de bouton raccourci. L'email
 * part VRAIMENT (sendProspectEmail → outbox → Resend, from pierre@forneria.fr),
 * prérempli par le Select « Modèle » (3 angles de prospection, ou vierge avec
 * signature + désinscription déjà posées), toujours éditable dans le TipTap
 * maison (RichTextEditor). Pièces jointes en multi-fichiers (caps partagés
 * crm-email-format), copier riche et mailto conservés en secours. Après un
 * envoi, le composeur se vide (remount par key) et repasse sur « vierge ».
 *
 * EmailViewModal : consultation d'un email du fil depuis le journal. Nos
 * envois se rendent en .forn-richtext (même WYSIWYG que l'éditeur) ; les
 * emails REÇUS sont du HTML hostile — jamais de dangerouslySetInnerHTML :
 * texte brut par défaut, version HTML sur demande dans une iframe sandbox
 * vide (pas de script, pas de navigation, pas de cookies).
 */

import * as React from "react";
import { Check, Copy, ExternalLink, Loader2, Mail, Paperclip, Send, X } from "lucide-react";
import toast from "react-hot-toast";
import { Badge, Button, Input, Select } from "../ui";
import { RichTextEditor } from "./RichTextEditor";
import type { ProspectEmailRow, ProspectRow } from "@/lib/forneria/crm-stages";
import { closingHtml, prospectEmail, type ProspectEmailVariant } from "@/lib/forneria/prospect-emails";
import { PROSPECT_OFFER_MONTHS } from "@/lib/forneria/subscription";
import { platformBaseUrl, prospectUnsubscribeUrl, publicBaseUrl } from "@/lib/forneria/public-url";
import { richTextIsEmpty } from "@/lib/forneria/rich-text";
import { CRM_ATTACHMENT_MIMES, crmAttachmentProblem, emailHtmlToText } from "@/lib/forneria/crm-email-format";
import { getEmailAttachmentUrl, sendProspectEmail } from "@/lib/forneria/actions/crm-email";

export type ComposeVariant = ProspectEmailVariant | "blank";

/** Libellés du Select « Modèle » — les 3 angles de prospection + vierge. */
const VARIANT_LABELS: Record<ComposeVariant, string> = {
  blank: "Email vierge",
  chiffres: "Les chiffres",
  site: "Votre site",
  plateformes: "Les plateformes",
};

const fmtDateTime = (iso: string) =>
  `${new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })} à ${new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;

const fmtBytes = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`);

/** bodyHtml des templates (fragment à <br>) → HTML de paragraphes TipTap. */
const toEditorHtml = (fragment: string) => `<p>${fragment.replace(/(?:<br\s*\/?>\s*){2,}/gi, "</p><p>")}</p>`;

const fileToDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

const overlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 90,
  background: "rgba(20,18,16,0.5)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
};

const panelStyle = (width: number): React.CSSProperties => ({
  width: `min(${width}px, 100%)`,
  background: "var(--surface-card)",
  borderRadius: "var(--radius-lg)",
  boxShadow: "var(--shadow-lg)",
  padding: 24,
  display: "flex",
  flexDirection: "column",
  gap: 14,
  maxHeight: "90dvh",
  overflowY: "auto",
});

const modalTitleStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-display)",
  textTransform: "uppercase",
  fontSize: 18,
  color: "var(--ink-900)",
};

const closeBtnStyle: React.CSSProperties = {
  border: "none",
  background: "transparent",
  color: "var(--text-muted)",
  cursor: "pointer",
  padding: 4,
  display: "inline-flex",
};

const mutedTextStyle: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" };

const errorBannerStyle: React.CSSProperties = {
  padding: "10px 14px",
  borderRadius: "var(--radius-sm)",
  background: "#fdeeea",
  color: "var(--tomato-600)",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
};

/**
 * Composeur inline du formulaire de contact : Select « Modèle » + champs.
 * Le remount par key (modèle changé ou envoi réussi) re-préremplit tout —
 * TipTap n'est pas contrôlé.
 */
export function InlineEmailComposer({
  prospect,
  onSent,
}: {
  prospect: ProspectRow;
  /** L'envoi a consigné un contact au journal : la carte doit recharger. */
  onSent: () => void;
}) {
  const [variant, setVariant] = React.useState<ComposeVariant>("blank");
  const [nonce, setNonce] = React.useState(0);
  // Les 3 angles pointent vers le site démo : sans démo liée, vierge seulement.
  const variants: ComposeVariant[] = prospect.pizzeriaSlug ? ["blank", "chiffres", "site", "plateformes"] : ["blank"];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {variants.length > 1 && (
        <Select label="Modèle" value={variant} onChange={(e) => setVariant(e.target.value as ComposeVariant)}>
          {variants.map((v) => (
            <option key={v} value={v}>
              {VARIANT_LABELS[v]}
            </option>
          ))}
        </Select>
      )}
      <ComposerFields
        key={`${variant}:${nonce}`}
        variant={variant}
        prospect={prospect}
        onSuccess={() => {
          setVariant("blank");
          setNonce((n) => n + 1);
          onSent();
        }}
      />
    </div>
  );
}

function ComposerFields({
  variant,
  prospect,
  onSuccess,
}: {
  variant: ComposeVariant;
  prospect: ProspectRow;
  onSuccess: () => void;
}) {
  const unsubscribeUrl = prospectUnsubscribeUrl(prospect.unsubscribeToken);
  // L'offre annoncée est celle du lien d'invitation de la carte (l'offre des liens sans lien encore créé).
  const trialMonths = prospect.inviteTrialMonths ?? PROSPECT_OFFER_MONTHS;
  // Préremplissage figé au montage (le parent remonte le composeur par key
  // au changement d'angle) — TipTap n'est pas contrôlé.
  const [initial] = React.useState(() => {
    if (variant === "blank") {
      return { subject: "", editorHtml: `<p></p>${toEditorHtml(closingHtml(unsubscribeUrl, trialMonths))}` };
    }
    const { subject, bodyHtml } = prospectEmail(variant, {
      name: prospect.name,
      siteUrl: publicBaseUrl({ slug: prospect.pizzeriaSlug ?? "" }),
      unsubscribeUrl,
      simulatorUrl: `${platformBaseUrl()}/simulateur`,
      letter: {
        ordersPerNight: prospect.letterOrdersPerNight,
        nightsPerMonth: prospect.letterNightsPerMonth,
        onlineRatio: prospect.letterOnlineRatio,
        basketUplift: prospect.letterBasketUplift,
      },
      cuisine: prospect.cuisine,
      trialMonths,
    });
    return { subject, editorHtml: toEditorHtml(bodyHtml) };
  });

  const [to, setTo] = React.useState(prospect.email ?? "");
  const [subject, setSubject] = React.useState(initial.subject);
  const [html, setHtml] = React.useState(initial.editorHtml);
  const [files, setFiles] = React.useState<File[]>([]);
  const [pending, setPending] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const unsubscribed = !!prospect.unsubscribedAt;
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setError(null);
    setFiles((current) => {
      const next = [...current];
      let total = next.reduce((sum, f) => sum + f.size, 0);
      for (const file of Array.from(list)) {
        const problem = crmAttachmentProblem({ name: file.name, type: file.type, size: file.size }, total);
        if (problem) {
          setError(problem);
          break;
        }
        next.push(file);
        total += file.size;
      }
      return next;
    });
  };

  const send = async () => {
    setError(null);
    if (richTextIsEmpty(html)) {
      setError("Le message est vide.");
      return;
    }
    setPending(true);
    try {
      const attachments = await Promise.all(
        files.map(async (file) => ({ fileName: file.name, dataUrl: await fileToDataUrl(file) }))
      );
      const res = await sendProspectEmail(prospect.id, { to, subject, html, attachments });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success("Email en route — il part dans quelques secondes.");
      onSuccess();
    } catch {
      setError("L'envoi a échoué, réessaie.");
    } finally {
      setPending(false);
    }
  };

  // Copie riche (text/html + text/plain) : le gras survit au collage Gmail.
  const copy = async () => {
    const text = emailHtmlToText(html);
    if (typeof ClipboardItem !== "undefined") {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([text], { type: "text/plain" }),
          }),
        ]);
      } catch {
        await navigator.clipboard.writeText(text);
      }
    } else {
      await navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const mailto = to ? `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailHtmlToText(html))}` : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {unsubscribed && (
          <div style={errorBannerStyle}>
            Ce prospect s&apos;est désinscrit le {fmtDateTime(prospect.unsubscribedAt!)} — l&apos;envoi est bloqué.
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)", gap: 10 }}>
          <Input label="Destinataire" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="tony@pizza.fr" />
          <Input label="Objet" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>

        <RichTextEditor label="Message" defaultHtml={initial.editorHtml} onChange={setHtml} minHeight={160} />

        {/* Pièces jointes : multi-fichiers, mêmes caps que le serveur. */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={[...CRM_ATTACHMENT_MIMES].join(",")}
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          {files.map((file, i) => (
            <div
              key={`${file.name}-${i}`}
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", background: "var(--cream-100)" }}
            >
              <Paperclip size={14} style={{ flex: "none", color: "var(--text-muted)" }} />
              <span style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--ink-900)" }}>
                {file.name}
              </span>
              <span style={mutedTextStyle}>{fmtBytes(file.size)}</span>
              <button type="button" onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} aria-label={`Retirer ${file.name}`} style={closeBtnStyle}>
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              alignSelf: "flex-start",
              padding: "8px 14px",
              border: "1.5px dashed var(--border-strong)",
              borderRadius: "var(--radius-sm)",
              background: "transparent",
              color: "var(--ink-800)",
              fontFamily: "var(--font-text)",
              fontWeight: 600,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            <Paperclip size={14} /> Joindre un fichier
            <span style={{ ...mutedTextStyle, fontWeight: 400 }}>PDF, image ou ZIP — 5 Mo max, {fmtBytes(totalBytes)} / 7 Mo</span>
          </button>
        </div>

        {error && <div style={errorBannerStyle}>{error}</div>}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {mailto && (
            <a href={mailto} style={{ textDecoration: "none", marginRight: "auto" }}>
              <Button size="sm" variant="ghost" iconLeft={<Mail size={14} />}>
                Ouvrir dans mon mail
              </Button>
            </a>
          )}
          <Button size="sm" variant="outline" iconLeft={copied ? <Check size={14} /> : <Copy size={14} />} onClick={copy}>
            {copied ? "Copié !" : "Copier le texte"}
          </Button>
          <Button size="sm" variant="primary" iconLeft={<Send size={14} />} loading={pending} disabled={unsubscribed} onClick={send}>
            Envoyer
          </Button>
        </div>
    </div>
  );
}

/* ----------------------------------------------------- Visionneuse du fil */

const DELIVERY_LABELS: Record<NonNullable<ProspectEmailRow["delivery"]>["status"], { label: string; tone: "neutral" | "basil" | "tomato" | "amber" }> = {
  pending: { label: "En file d'envoi", tone: "amber" },
  sending: { label: "Envoi en cours", tone: "amber" },
  // « Envoyé » = accepté par Resend ; « Délivré » = confirmé par le serveur
  // mail du destinataire (webhook email.delivered).
  sent: { label: "Envoyé", tone: "neutral" },
  failed: { label: "Échec d'envoi", tone: "tomato" },
  delivered: { label: "Délivré", tone: "basil" },
  bounced: { label: "Adresse en erreur", tone: "tomato" },
  complained: { label: "Plainte spam", tone: "tomato" },
};

/** Badge d'état de livraison d'un email envoyé — aussi utilisé par le journal. */
export function EmailDeliveryBadge({ delivery }: { delivery: ProspectEmailRow["delivery"] }) {
  if (!delivery) return null;
  const d = DELIVERY_LABELS[delivery.status];
  return <Badge tone={d.tone}>{d.label}</Badge>;
}

export function EmailViewModal({ email, onClose }: { email: ProspectEmailRow; onClose: () => void }) {
  const [showHtml, setShowHtml] = React.useState(false);
  const [attPending, setAttPending] = React.useState<string | null>(null);

  const openAttachment = async (attachmentId: string) => {
    setAttPending(attachmentId);
    const res = await getEmailAttachmentUrl(attachmentId);
    setAttPending(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    window.open(res.url, "_blank", "noopener");
  };

  const received = email.direction === "received";

  return (
    <div onClick={onClose} style={overlayStyle}>
      <div onClick={(e) => e.stopPropagation()} style={panelStyle(720)}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <h3 style={{ ...modalTitleStyle, fontSize: 17, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {email.subject || "(sans objet)"}
          </h3>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flex: "none" }}>
            {received ? <Badge tone="amber">Reçu</Badge> : <EmailDeliveryBadge delivery={email.delivery} />}
            <button type="button" onClick={onClose} aria-label="Fermer" style={closeBtnStyle}>
              <X size={18} />
            </button>
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={mutedTextStyle}>
            De <strong style={{ color: "var(--ink-800)" }}>{email.fromEmail}</strong> à{" "}
            <strong style={{ color: "var(--ink-800)" }}>{email.toEmail}</strong>
          </span>
          <span style={mutedTextStyle}>{fmtDateTime(email.createdAt)}</span>
        </div>

        {email.delivery && ["failed", "bounced", "complained"].includes(email.delivery.status) && email.delivery.error && (
          <div style={errorBannerStyle}>
            {DELIVERY_LABELS[email.delivery.status].label} : {email.delivery.error}
          </div>
        )}

        {received ? (
          // HTML hostile : texte brut par défaut, HTML sur demande en iframe
          // sandbox vide (aucun script, aucune navigation, aucun cookie).
          showHtml && email.html ? (
            <iframe
              sandbox=""
              srcDoc={email.html}
              title="Version HTML de l'email"
              style={{ width: "100%", height: 420, border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", background: "#fff" }}
            />
          ) : (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.55, color: "var(--ink-800)", whiteSpace: "pre-wrap" }}>
              {email.text?.trim() || "(message vide)"}
            </p>
          )
        ) : (
          <div className="forn-richtext" dangerouslySetInnerHTML={{ __html: email.html ?? "" }} />
        )}

        {received && email.html && (
          <button
            type="button"
            onClick={() => setShowHtml((v) => !v)}
            style={{ ...closeBtnStyle, alignSelf: "flex-start", padding: 0, fontFamily: "var(--font-text)", fontSize: 12.5, textDecoration: "underline" }}
          >
            {showHtml ? "Revenir au texte brut" : "Afficher la version HTML"}
          </button>
        )}

        {email.attachments.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {email.attachments.map((att) => (
              <button
                key={att.id}
                type="button"
                onClick={() => openAttachment(att.id)}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", background: "var(--cream-100)", cursor: "pointer", textAlign: "left" }}
              >
                <Paperclip size={14} style={{ flex: "none", color: "var(--text-muted)" }} />
                <span style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--ink-900)" }}>
                  {att.fileName}
                </span>
                <span style={mutedTextStyle}>{fmtBytes(att.fileSize)}</span>
                {attPending === att.id ? (
                  <Loader2 size={14} className="forn-spin" style={{ color: "var(--text-muted)" }} />
                ) : (
                  <ExternalLink size={14} style={{ color: "var(--text-muted)" }} />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
