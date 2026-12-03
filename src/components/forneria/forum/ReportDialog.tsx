"use client";
/**
 * Forneria — signaler un message : un motif, une note facultative, et la
 * modération regarde a posteriori. Une seule fois par membre et par message
 * (la base refuse le doublon, avec un mot gentil).
 */
import * as React from "react";
import toast from "react-hot-toast";
import { reportForumPost } from "@/lib/forneria/actions/forum";
import { Modal } from "../Modal";
import { Radio, Textarea } from "../ui";
import { useForumGuard } from "./forumClient";

const REASONS: { value: string; label: string; hint: string }[] = [
  { value: "spam", label: "Pub ou démarchage", hint: "Un fournisseur qui se cache, un lien qui n'a rien à faire là." },
  { value: "abuse", label: "Insulte ou attaque", hint: "On parle métier, on se respecte." },
  { value: "offtopic", label: "Hors sujet", hint: "Le message n'a pas sa place dans ce fil." },
  { value: "other", label: "Autre chose", hint: "Explique en deux lignes." },
];

export function ReportDialog({ postId, onClose }: { postId: string; onClose: () => void }) {
  const [reason, setReason] = React.useState("spam");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const { fail } = useForumGuard();

  async function send() {
    if (busy) return;
    if (reason === "other" && note.trim().length < 5) {
      toast.error("Dis-nous en deux lignes ce qui ne va pas.");
      return;
    }
    setBusy(true);
    const res = await reportForumPost({ postId, reason, note });
    setBusy(false);
    if (!res.ok) {
      fail(res);
      if (res.code !== "needs_login" && res.code !== "needs_member") return;
      onClose();
      return;
    }
    toast.success("Signalement envoyé. Merci, on regarde.");
    onClose();
  }

  return (
    <Modal
      title="Signaler ce message"
      onClose={onClose}
      width={480}
      align="center"
      fullscreenMobile={false}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="forum-btn forum-btn--ghost" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="button" className="forum-btn forum-btn--primary" onClick={send} disabled={busy}>
            {busy ? "Envoi…" : "Envoyer le signalement"}
          </button>
        </div>
      }
    >
      <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {REASONS.map((r) => (
            <div key={r.value} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Radio name="forum-report-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} label={r.label} />
              <span style={{ marginLeft: 33, fontSize: 12.5, color: "var(--stone-500)" }}>{r.hint}</span>
            </div>
          ))}
        </div>
        <Textarea
          label="Précisions (facultatif)"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ce qui t'a fait tiquer."
        />
      </div>
    </Modal>
  );
}
