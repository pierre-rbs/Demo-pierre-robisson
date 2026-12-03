"use client";
/**
 * La carte d'une modification préparée par l'assistant : ce qui va changer,
 * « avant → après », puis Valider / Annuler. Rien ne change avant le clic.
 * Après : « C'est fait » (et un lien pour aller voir), ou ce qui a bloqué.
 */
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, X } from "lucide-react";
import { Button } from "../../ui";
import type { AssistantCard } from "@/lib/forneria/assistant/types";

const MUTED: Partial<Record<AssistantCard["status"], string>> = {
  cancelled: "Annulée : rien n'a changé.",
  expired: "Cette proposition a expiré. Redemande-moi si besoin.",
  superseded: "Remplacée par la proposition suivante.",
};

export function ActionCard({ card, onConfirm, onCancel, onNavigate }: { card: AssistantCard; onConfirm: (id: string) => void; onCancel: (id: string) => void; onNavigate?: () => void }) {
  const pending = card.status === "pending";
  const executing = card.status === "executing";
  const faded = card.status === "cancelled" || card.status === "expired" || card.status === "superseded";

  return (
    <div className={`assistant-card${faded ? " is-faded" : ""}${card.danger ? " is-danger" : ""}`}>
      <div className="assistant-card__title">{card.title}</div>
      <div className="assistant-card__lines">
        {card.lines.map((l, i) => (
          <div key={i} className="assistant-card__line">
            <div className="assistant-card__label">{l.label}</div>
            <div className="assistant-card__values">
              {l.before != null && (
                <>
                  <span className="assistant-card__before">{l.before}</span>
                  <ArrowRight size={14} aria-hidden style={{ flexShrink: 0, color: "var(--text-muted)" }} />
                </>
              )}
              {l.swatch && <span className="assistant-card__swatch" style={{ background: l.swatch }} aria-hidden />}
              <span className="assistant-card__after">{l.after}</span>
            </div>
          </div>
        ))}
      </div>
      {card.image && (
        <div className="assistant-card__images">
          {card.image.before && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={card.image.before} alt="Photo actuelle" />
              <ArrowRight size={16} aria-hidden />
            </>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={card.image.after} alt="Nouvelle photo" />
        </div>
      )}
      {card.note && (pending || executing) && (
        <p className="assistant-card__note">
          {card.danger && <AlertTriangle size={14} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />}
          <span>{card.note}</span>
        </p>
      )}

      {(pending || executing) && (
        <div className="assistant-card__actions">
          <Button variant={card.danger ? "primary" : "olive"} size="md" loading={executing} disabled={executing} onClick={() => onConfirm(card.id)} iconLeft={<Check size={17} />}>
            {executing ? "Je m'en occupe…" : card.confirmLabel || "Valider"}
          </Button>
          {pending && (
            <Button variant="outline" size="md" onClick={() => onCancel(card.id)}>
              Annuler
            </Button>
          )}
        </div>
      )}
      {card.status === "done" && (
        <div className="assistant-card__result is-ok">
          <Check size={16} aria-hidden style={{ flexShrink: 0 }} />
          <span>{card.resultMessage || "C'est fait."}</span>
          {card.href && (
            <Link href={card.href} onClick={onNavigate} className="assistant-card__link">
              Voir
            </Link>
          )}
        </div>
      )}
      {card.status === "failed" && (
        <div className="assistant-card__result is-ko">
          <X size={16} aria-hidden style={{ flexShrink: 0 }} />
          <span>{card.resultMessage || "Ça n'a pas marché."}</span>
        </div>
      )}
      {MUTED[card.status] && <div className="assistant-card__result">{MUTED[card.status]}</div>}
    </div>
  );
}
