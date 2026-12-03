"use client";
/**
 * Forneria — l'assistant de rédaction d'un post Instagram, dans le panneau du
 * planning. Il relit la phrase du visuel, le découpage en slides et la légende
 * à l'aune de la doctrine (fiche du type, invariants, règles rouges), qui est
 * lue en base côté serveur.
 *
 * La conversation est ÉPHÉMÈRE : elle vit dans cet état React et disparaît
 * quand on replie le post. Ce qui compte finit dans la légende, pas dans le fil.
 * L'assistant ne modifie jamais un champ lui-même — il propose, l'auteur
 * applique.
 *
 * Pas de streaming : le repo n'a aucune infra SSE et une server action n'en
 * fait pas. L'attente est donc explicite (bouton en `loading`).
 */
import * as React from "react";
import { Check, Sparkles, Wand2 } from "lucide-react";
import { Button, Card, Textarea } from "../ui";
import { assistPost } from "@/lib/forneria/actions/content";
import { CORRECTION_PROMPT, slidesEqual } from "@/lib/forneria/content-assistant";
import type { ContentSlide } from "@/lib/forneria/content-types";

type Turn = { role: "user" | "assistant"; content: string };
type Proposal = { headline: string | null; caption: string | null; slides: ContentSlide[] | null };
/** Une bulle du fil : le texte, et pour l'assistant les propositions jointes. */
type Bubble = Turn & { proposal?: Proposal };

const bubbleTextStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  lineHeight: 1.55,
  color: "var(--ink-900)",
  whiteSpace: "pre-wrap",
};

export function PostAssistant({
  typeId,
  typeLabel,
  post,
  onApply,
}: {
  typeId: string;
  typeLabel: string;
  post: { headline: string; caption: string; visualNote: string; slides: ContentSlide[] | null };
  /** `slides: []` vaut « retour au visuel unique » — l'appelant tranche du null. */
  onApply: (patch: { headline?: string; caption?: string; slides?: ContentSlide[] }) => void;
}) {
  const [bubbles, setBubbles] = React.useState<Bubble[]>([]);
  const [input, setInput] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const endRef = React.useRef<HTMLDivElement | null>(null);

  // L'état du post est relu à l'envoi, jamais figé à l'ouverture : l'auteur
  // continue d'éditer pendant la conversation.
  const postRef = React.useRef(post);
  postRef.current = post;

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [bubbles, pending]);

  const send = async (content: string) => {
    const trimmed = content.trim();
    if (!trimmed || pending) return;

    // L'historique envoyé au modèle ne contient que les textes — les
    // propositions restent côté UI.
    const history: Turn[] = [...bubbles.map((b) => ({ role: b.role, content: b.content })), { role: "user", content: trimmed }];
    setBubbles((b) => [...b, { role: "user", content: trimmed }]);
    setInput("");
    setPending(true);
    setError(null);

    const res = await assistPost({ typeId, post: postRef.current, messages: history });
    setPending(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }
    // Un découpage renvoyé à l'identique n'est pas une proposition : Haiku
    // recopie volontiers la liste reçue plutôt que de rendre null.
    const slides = slidesEqual(res.reply.slides, postRef.current.slides) ? null : res.reply.slides;
    setBubbles((b) => [
      ...b,
      {
        role: "assistant",
        content: res.reply.reply,
        proposal:
          res.reply.headline || res.reply.caption || slides
            ? { headline: res.reply.headline, caption: res.reply.caption, slides }
            : undefined,
      },
    ]);
  };

  return (
    <Card padding="md" style={{ background: "var(--surface-card)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Sparkles size={16} style={{ color: "var(--tomato-500)" }} />
          <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
            Assistant · {typeLabel}
          </span>
        </div>
        <Button
          variant="outline"
          size="sm"
          loading={pending}
          iconLeft={<Wand2 size={14} />}
          onClick={() => void send(CORRECTION_PROMPT)}
        >
          Relire et corriger
        </Button>
      </div>

      {!bubbles.length && !pending && (
        <p style={{ margin: "0 0 12px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          Il connaît la fiche {typeId}, les invariants et les règles rouges. Demande-lui de relire, de
          raccourcir, de changer d&apos;angle, de découper le post en carrousel — il propose, tu appliques.
        </p>
      )}

      {bubbles.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 380, overflowY: "auto", marginBottom: 12 }}>
          {bubbles.map((b, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: b.role === "user" ? "flex-end" : "flex-start" }}>
              <div
                style={{
                  maxWidth: "88%",
                  padding: "9px 12px",
                  borderRadius: "var(--radius-sm)",
                  background: b.role === "user" ? "var(--cream-200)" : "var(--cream-50)",
                  border: b.role === "user" ? "none" : "1px solid var(--border-hair)",
                }}
              >
                <p style={bubbleTextStyle}>{b.content}</p>
              </div>
              {b.proposal && (
                <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
                  {b.proposal.headline && (
                    <ProposalCard
                      label="Phrase du visuel"
                      before={postRef.current.headline}
                      after={b.proposal.headline}
                      onApply={() => onApply({ headline: b.proposal!.headline! })}
                    />
                  )}
                  {b.proposal.slides && (
                    <ProposalCard
                      label={
                        b.proposal.slides.length
                          ? `Découpage · carrousel de ${b.proposal.slides.length}`
                          : "Découpage · retour au visuel unique"
                      }
                      before={formatSlides(postRef.current.slides)}
                      after={formatSlides(b.proposal.slides)}
                      strike={false}
                      onApply={() => onApply({ slides: b.proposal!.slides! })}
                    />
                  )}
                  {b.proposal.caption && (
                    <ProposalCard
                      label="Légende"
                      before={postRef.current.caption}
                      after={b.proposal.caption}
                      onApply={() => onApply({ caption: b.proposal!.caption! })}
                    />
                  )}
                </div>
              )}
            </div>
          ))}
          {pending && (
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
              L&apos;assistant relit…
            </span>
          )}
          <div ref={endRef} />
        </div>
      )}

      {error && (
        <p style={{ margin: "0 0 10px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>
      )}

      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        <Textarea
          aria-label="Message à l'assistant"
          rows={2}
          value={input}
          placeholder="Raccourcis la légende, découpe-le en carrousel de quatre…"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // Entrée envoie, Maj+Entrée passe à la ligne — la convention d'un chat.
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          containerStyle={{ flex: 1, minWidth: 0 }}
        />
        <Button size="sm" loading={pending} disabled={!input.trim()} onClick={() => void send(input)}>
          Envoyer
        </Button>
      </div>
    </Card>
  );
}

/** Un découpage en une seule chaîne : la carte compare deux blocs de texte. */
function formatSlides(slides: ContentSlide[] | null): string {
  if (!slides?.length) return "Visuel unique — aucune slide.";
  return slides.map((s, i) => `${i + 1}. ${s.label}${s.note ? ` — ${s.note}` : ""}`).join("\n");
}

/** Une proposition : l'ancien texte, le nouveau, et un bouton pour trancher. */
function ProposalCard({
  label,
  before,
  after,
  strike = true,
  onApply,
}: {
  label: string;
  before: string;
  after: string;
  /** false sur un bloc de plusieurs lignes : cinq lignes barrées ne se lisent plus. */
  strike?: boolean;
  onApply: () => void;
}) {
  const [applied, setApplied] = React.useState(false);
  return (
    <div style={{ border: "1px solid var(--border-hair)", borderLeft: "3px solid var(--basil-500)", borderRadius: "var(--radius-sm)", padding: "10px 12px", background: "var(--surface-card)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 12.5, color: "var(--ink-800)" }}>{label}</span>
        <Button
          variant={applied ? "outline" : "olive"}
          size="sm"
          disabled={applied}
          iconLeft={applied ? <Check size={14} /> : undefined}
          onClick={() => {
            onApply();
            setApplied(true);
          }}
        >
          {applied ? "Appliqué" : "Appliquer"}
        </Button>
      </div>
      {before && (
        <p style={{ ...bubbleTextStyle, fontSize: 12.5, color: "var(--text-muted)", textDecoration: strike ? "line-through" : "none", marginBottom: 6 }}>
          {before}
        </p>
      )}
      <p style={{ ...bubbleTextStyle, fontSize: 13 }}>{after}</p>
    </div>
  );
}
