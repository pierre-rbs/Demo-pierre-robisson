"use client";
/**
 * Forneria — l'aperçu papier, à l'écran.
 *
 * Trois documents sortent d'un service : le bon de cuisine (sans prix, gros
 * caractères, seulement le dernier envoi), l'addition présentée au client, et
 * le ticket de caisse. Les deux premiers se composent ici ; le troisième vient
 * du serveur tel qu'il a été scellé — un ticket ne se recompose pas après coup.
 *
 * L'aperçu n'est pas décoratif : sans imprimante branchée, c'est LA sortie, et
 * le bouton Imprimer passe par la boîte d'impression du navigateur.
 */
import * as React from "react";
import { printTextDocument } from "../../printText";
import { BtnBig } from "./primitives";
import { fmtCents, liveLines } from "@/lib/forneria/salle/ticket";
import { ticketTotalCents } from "@/lib/forneria/salle/ticket";
import { buildVatLines, rateLabel, resolveRateBp, type VatRateRow } from "@/lib/forneria/caisse/vat";
import { PAYMENT_METHOD_LABELS } from "@/lib/forneria/caisse/labels";
import type { CashItem } from "@/lib/forneria/caisse/chain";
import type { RoomTicket, RoomTicketLine } from "@/lib/forneria/types";

export type ReceiptKind = "cuisine" | "addition" | "ticket";
export type ReceiptData =
  | { kind: "cuisine"; ticket: RoomTicket; target: string; lines: RoomTicketLine[]; sendNo: number }
  | { kind: "addition"; ticket: RoomTicket; target: string }
  | { kind: "ticket"; ticket: RoomTicket; target: string; text: string | null; queued: boolean };

const mono: React.CSSProperties = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, lineHeight: 1.55 };

export function ReceiptPreview({
  data,
  shopName,
  shopAddress,
  shopPhone,
  rates,
  onClose,
}: {
  data: ReceiptData;
  shopName: string;
  shopAddress?: string;
  shopPhone?: string;
  rates: VatRateRow[];
  onClose: () => void;
}) {
  const { ticket, target } = data;
  const title = data.kind === "cuisine" ? "Bon de cuisine" : data.kind === "addition" ? "Addition" : "Ticket de caisse";
  const lines = data.kind === "cuisine" ? data.lines : liveLines(ticket);
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, "0")}h${String(now.getMinutes()).padStart(2, "0")}`;

  // La ventilation se calcule sur le panier entier, par taux — jamais ligne à
  // ligne, sous peine de dériver d'un centime dès trois articles.
  const vatLines = React.useMemo(() => {
    if (data.kind === "cuisine" || !rates.length) return [];
    const items: CashItem[] = liveLines(ticket).map((l) => ({
      label: l.label,
      qty: l.qty,
      unit_cents: l.unitCents,
      rate_bp: resolveRateBp(rates, l.vatCategory, "salle"),
    }));
    return buildVatLines(items);
  }, [data.kind, rates, ticket]);

  const total = ticketTotalCents(ticket);
  const plainText = data.kind === "ticket" ? data.text : null;

  return (
    <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(28,22,19,.5)", zIndex: 60, display: "grid", placeItems: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, width: 330, maxHeight: "92%", overflowY: "auto", padding: "20px 22px", ...mono, color: "#1c1613" }}>
        {plainText ? (
          <pre style={{ ...mono, whiteSpace: "pre-wrap", margin: 0 }}>{plainText}</pre>
        ) : (
          <>
            <div style={{ textAlign: "center", borderBottom: "1px dashed #999", paddingBottom: 10, marginBottom: 10 }}>
              <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, letterSpacing: ".04em" }}>{shopName}</div>
              {data.kind !== "cuisine" && (
                <div style={{ fontSize: 11 }}>
                  {shopAddress}
                  <br />
                  {shopPhone}
                </div>
              )}
              <div style={{ marginTop: 6, fontWeight: 700, textTransform: "uppercase" }}>
                {title}
                {data.kind === "cuisine" && data.sendNo > 1 ? ` · suite ${data.sendNo}` : ""}
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{target}</span>
              <span>{ticket.seats} cv</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span>{ticket.openedBy}</span>
              <span>
                {hm} · {ticket.publicRef}
              </span>
            </div>
            {lines.map((l) => (
              <div key={l.id} style={{ marginBottom: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>
                    {l.qty} {l.label}
                    {l.size ? ` (${l.size})` : ""}
                    {l.seat ? ` (c${l.seat})` : ""}
                  </span>
                  {data.kind !== "cuisine" && <span>{(l.unitCents * l.qty / 100).toFixed(2).replace(".", ",")}</span>}
                </div>
                {l.note && <div style={{ paddingLeft: 14, fontWeight: 700, textTransform: "uppercase", fontSize: 11.5 }}>&gt; {l.note}</div>}
              </div>
            ))}
            {data.kind !== "cuisine" && (
              <div style={{ borderTop: "1px dashed #999", marginTop: 10, paddingTop: 10 }}>
                {ticket.discountCents > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Remise{ticket.discountReason ? ` · ${ticket.discountReason}` : ""}</span>
                    <span>-{(ticket.discountCents / 100).toFixed(2).replace(".", ",")}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 700 }}>
                  <span>TOTAL</span>
                  <span>{fmtCents(total)}</span>
                </div>
                {vatLines.map((v) => (
                  <div key={v.rate_bp} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 3 }}>
                    <span>dont TVA {rateLabel(v.rate_bp)}</span>
                    <span>{(v.vat_cents / 100).toFixed(2).replace(".", ",")}</span>
                  </div>
                ))}
                {ticket.payments.map((p) => (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
                    <span>
                      {PAYMENT_METHOD_LABELS[p.method]}
                      {p.partLabel ? ` ${p.partLabel}` : ""}
                    </span>
                    <span>{(p.amountCents / 100).toFixed(2).replace(".", ",")}</span>
                  </div>
                ))}
                <div style={{ textAlign: "center", marginTop: 12, fontSize: 11 }}>Merci de ta visite ! À bientôt.</div>
              </div>
            )}
          </>
        )}

        <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
          {plainText && (
            <BtnBig tone="ghost" onClick={() => printTextDocument(plainText, `Ticket ${ticket.publicRef}`)}>
              Imprimer
            </BtnBig>
          )}
          {data.kind === "ticket" && data.queued && (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)", textAlign: "center" }}>
              Le ticket est parti à l&apos;imprimante.
            </p>
          )}
          <BtnBig tone="ink" onClick={onClose}>
            Fermer
          </BtnBig>
        </div>
      </div>
    </div>
  );
}
