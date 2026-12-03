"use client";
/**
 * Le panneau de l'assistant. Trois dispositions, pilotées par globals.css
 * (.assistant-*) : plein écran sur téléphone, tiroir sur tablette, ancré à
 * droite du contenu sur grand écran — le pizzaiolo voit alors la page changer
 * sous ses yeux quand il valide une carte.
 */
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ArrowUp, ExternalLink, ImagePlus, Loader2, SquarePen, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { IconButton } from "../../ui";
import { lockBodyScroll, unlockBodyScroll } from "../../scrollLock";
import { CONTACT_EMAIL } from "@/lib/forneria/marketing";
import { isSvgFile, uploadImage } from "@/lib/forneria/upload";
import { suggestionsFor } from "@/lib/forneria/assistant/suggestions";
import type { DisplayBlock } from "@/lib/forneria/assistant/types";
import type { Section } from "@/lib/forneria/sections";
import { ActionCard } from "./ActionCard";
import { AssistantText } from "./AssistantText";
import type { AssistantChat, ChatTurn } from "./useAssistantChat";

const NARROW = "(max-width: 1279px)";
const MAX_PHOTOS = 3;

type Attachment = { id: string; preview: string; url: string | null; error: boolean };

function isNarrow(): boolean {
  return typeof window !== "undefined" && window.matchMedia(NARROW).matches;
}

export function AssistantPanel({ chat, sections, setupInProgress }: { chat: AssistantChat; sections: Section[]; setupInProgress: boolean }) {
  const pathname = usePathname();
  const [draft, setDraft] = React.useState("");
  const [attachments, setAttachments] = React.useState<Attachment[]>([]);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  // Une photo : aperçu tout de suite, envoi dans le stockage en arrière-plan.
  const addFiles = (files: FileList | null) => {
    const room = MAX_PHOTOS - attachments.length;
    const picked = Array.from(files ?? []).filter((f) => f.type.startsWith("image/") && !isSvgFile(f)).slice(0, Math.max(0, room));
    for (const file of picked) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setAttachments((a) => [...a, { id, preview: URL.createObjectURL(file), url: null, error: false }]);
      uploadImage(file, "assistant", 1600)
        .then((url) => setAttachments((a) => a.map((x) => (x.id === id ? { ...x, url, error: !url } : x))))
        .catch(() => setAttachments((a) => a.map((x) => (x.id === id ? { ...x, error: true } : x))));
    }
  };
  const removeAttachment = (id: string) =>
    setAttachments((a) => {
      const gone = a.find((x) => x.id === id);
      if (gone) URL.revokeObjectURL(gone.preview);
      return a.filter((x) => x.id !== id);
    });
  const uploading = attachments.some((a) => !a.url && !a.error);
  const readyPhotos = attachments.filter((a) => a.url).map((a) => a.url!);
  const { open, setOpen } = chat;

  // Échap ferme ; en tiroir ou plein écran, la page derrière ne défile pas.
  React.useEffect(() => {
    if (!open) return;
    const narrow = isNarrow();
    if (narrow) lockBodyScroll();
    else inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      if (narrow) unlockBodyScroll();
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  // Toujours la fin de la conversation sous les yeux.
  React.useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.turns, chat.cards, chat.statusLabel, chat.loaded, open]);

  // Hauteur du champ qui suit le texte (cinq lignes au plus).
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);

  if (!open) return null;

  const submit = () => {
    const text = draft.trim();
    if ((!text && !readyPhotos.length) || chat.sending || uploading) return;
    setDraft("");
    attachments.forEach((a) => URL.revokeObjectURL(a.preview));
    setAttachments([]);
    void chat.send(text, readyPhotos);
  };
  /** En tiroir ou plein écran, aller sur une page ferme le panneau pour la montrer. */
  const onNavigate = () => {
    if (isNarrow()) setOpen(false);
  };
  const suggestions = suggestionsFor({ pathname, sections, setupInProgress });

  return (
    <>
      <div className="assistant-backdrop" onClick={() => setOpen(false)} aria-hidden />
      <aside className="assistant-panel" role="dialog" aria-label="Assistant Forneria">
        <header className="assistant-head">
          <div style={{ minWidth: 0 }}>
            <div className="assistant-head__title">Assistant</div>
            <div className="assistant-head__sub">Je t&apos;explique, ou je le fais pour toi.</div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {chat.turns.length > 0 && (
              <IconButton variant="ghost" size="sm" label="Nouvelle conversation" title="Nouvelle conversation" onClick={chat.reset} disabled={chat.sending}>
                <SquarePen size={17} />
              </IconButton>
            )}
            <IconButton variant="soft" size="sm" label="Fermer l'assistant" onClick={() => setOpen(false)}>
              <X size={18} />
            </IconButton>
          </div>
        </header>

        <div className="assistant-body" ref={bodyRef}>
          {!chat.loaded ? (
            <div className="assistant-typing" aria-label="Chargement">
              <span />
              <span />
              <span />
            </div>
          ) : chat.turns.length === 0 ? (
            <div className="assistant-welcome">
              <AssistantText text={"Bonjour ! Dis-moi ce que tu veux faire, avec tes mots : je t'explique, ou je le fais pour toi.\n\nRien ne change sans ton accord : je te montre d'abord ce que je vais faire, et tu valides."} />
              <div className="assistant-chips">
                {suggestions.map((s) => (
                  <button key={s} type="button" className="assistant-chip" onClick={() => void chat.send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            chat.turns.map((turn, i) => <TurnView key={turn.key} turn={turn} chat={chat} last={i === chat.turns.length - 1} onNavigate={onNavigate} />)
          )}
          {chat.sending && (
            <div className="assistant-status" aria-live="polite">
              <span className="assistant-typing">
                <span />
                <span />
                <span />
              </span>
              {chat.statusLabel && <span>{chat.statusLabel}</span>}
            </div>
          )}
        </div>

        {attachments.length > 0 && (
          <div className="assistant-attachments">
            {attachments.map((a) => (
              <div key={a.id} className={`assistant-attachment${a.error ? " is-error" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.preview} alt="Photo à envoyer" />
                {!a.url && !a.error && (
                  <span className="assistant-attachment__busy">
                    <Loader2 size={18} className="assistant-spin" aria-label="Envoi de la photo" />
                  </span>
                )}
                <button type="button" aria-label="Retirer la photo" onClick={() => removeAttachment(a.id)}>
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        <form
          className="assistant-composer"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <IconButton type="button" variant="soft" size="md" label="Joindre une photo" title="Joindre une photo" disabled={attachments.length >= MAX_PHOTOS || chat.sending} onClick={() => fileRef.current?.click()}>
            <ImagePlus size={19} />
          </IconButton>
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Écris ta demande… ex. « passe la margherita à 11 € »"
            aria-label="Ta demande à l'assistant"
            maxLength={2000}
          />
          <IconButton type="submit" variant="tomato" size="md" label="Envoyer" disabled={(!draft.trim() && !readyPhotos.length) || chat.sending || uploading}>
            <ArrowUp size={19} />
          </IconButton>
        </form>
        <footer className="assistant-foot">
          Tu préfères un humain ? <a href={`mailto:${CONTACT_EMAIL}`}>Écris à Pierre</a>
        </footer>
      </aside>
    </>
  );
}

function TurnView({ turn, chat, last, onNavigate }: { turn: ChatTurn; chat: AssistantChat; last: boolean; onNavigate: () => void }) {
  const finished = turn.status !== "streaming";
  const hasAnswer = turn.display.length > 0 || !!turn.notice;
  return (
    <div className="assistant-turn">
      {turn.photos.length > 0 && (
        <div className="assistant-photos">
          {turn.photos.map((url, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={url} alt={`Photo envoyée ${i + 1}`} />
          ))}
        </div>
      )}
      <div className="assistant-bubble is-user">{turn.userText}</div>
      {turn.display.map((block, i) => (
        <Block key={i} block={block} chat={chat} onNavigate={onNavigate} />
      ))}
      {turn.notice && (
        <div className="assistant-bubble is-notice">
          <AssistantText text={turn.notice.message} />
          {(turn.notice.kind === "budget" || turn.notice.kind === "disabled") && (
            <a className="assistant-nav" href={`mailto:${CONTACT_EMAIL}`}>
              Écrire à Pierre <ArrowRight size={15} aria-hidden />
            </a>
          )}
        </div>
      )}
      {turn.error && (
        <div className="assistant-error" role="alert">
          <span>{turn.error}</span>
          {last && !chat.sending && (
            <button type="button" onClick={() => void chat.send(turn.userText, turn.photos)}>
              Réessayer
            </button>
          )}
        </div>
      )}
      {finished && hasAnswer && turn.id && (
        <div className="assistant-feedback">
          <button type="button" aria-label="Réponse utile" aria-pressed={turn.feedback === 1} onClick={() => void chat.rate(turn, 1)}>
            <ThumbsUp size={14} />
          </button>
          <button type="button" aria-label="Réponse pas utile" aria-pressed={turn.feedback === -1} onClick={() => void chat.rate(turn, -1)}>
            <ThumbsDown size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function Block({ block, chat, onNavigate }: { block: DisplayBlock; chat: AssistantChat; onNavigate: () => void }) {
  if (block.type === "text") {
    if (!block.text.trim()) return null;
    return (
      <div className="assistant-bubble">
        <AssistantText text={block.text} />
      </div>
    );
  }
  if (block.type === "card") {
    const card = chat.cards[block.actionId];
    if (!card) return null;
    return <ActionCard card={card} onConfirm={(id) => void chat.confirm(id)} onCancel={(id) => void chat.cancel(id)} onNavigate={onNavigate} />;
  }
  if (block.external) {
    return (
      <a className="assistant-nav" href={block.href} target="_blank" rel="noopener">
        {block.label} <ExternalLink size={15} aria-hidden />
      </a>
    );
  }
  return (
    <Link className="assistant-nav" href={block.href} onClick={onNavigate}>
      Y aller : {block.label} <ArrowRight size={15} aria-hidden />
    </Link>
  );
}
