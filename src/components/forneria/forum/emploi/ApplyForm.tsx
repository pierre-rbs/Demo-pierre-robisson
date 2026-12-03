"use client";
/**
 * Forneria — postuler sans compte. Le formulaire part en FormData vers
 * applyToJobOffer : nom, téléphone, email, message, CV en PDF (5 Mo au plus),
 * un pot de miel « website » que seuls les robots remplissent, et le jeton
 * Turnstile quand la clé est configurée. Le succès remplace le formulaire
 * par une carte : la candidature est partie, la pizzeria répond directement.
 */
import * as React from "react";
import toast from "react-hot-toast";
import { CheckCircle2, FileText, Upload, X } from "lucide-react";
import { applyToJobOffer } from "@/lib/forneria/actions/forum-jobs";
import { Button, Input, Textarea } from "@/components/forneria/ui";
import { TurnstileField } from "@/components/forneria/forum/TurnstileField";

const CV_MAX_BYTES = 5 * 1024 * 1024;

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

export function ApplyForm({ offerId, pizzeriaName }: { offerId: string; pizzeriaName: string }) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [cv, setCv] = React.useState<{ name: string; size: number } | null>(null);
  const [cvError, setCvError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);

  const acceptFile = (file: File | null) => {
    setCvError(null);
    if (!file) {
      setCv(null);
      return;
    }
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      setCvError("Le CV doit être un PDF.");
      if (fileRef.current) fileRef.current.value = "";
      setCv(null);
      return;
    }
    if (file.size > CV_MAX_BYTES) {
      setCvError("Le CV dépasse 5 Mo.");
      if (fileRef.current) fileRef.current.value = "";
      setCv(null);
      return;
    }
    setCv({ name: file.name, size: file.size });
  };

  const clearCv = () => {
    if (fileRef.current) fileRef.current.value = "";
    setCv(null);
    setCvError(null);
  };

  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    if (!file || !fileRef.current) return;
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      fileRef.current.files = dt.files;
    } catch {
      // Navigateur sans DataTransfer constructible : on laisse l'input tel quel.
    }
    acceptFile(file);
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending || cvError) return;
    setError(null);
    setSending(true);
    try {
      const fd = new FormData(e.currentTarget);
      const res = await applyToJobOffer(fd);
      if (res.ok) {
        setSent(true);
        toast.success("Candidature envoyée");
      } else {
        setError(res.error);
        toast.error(res.error);
      }
    } catch {
      const msg = "Impossible d'envoyer la candidature. Réessaie dans un instant.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div
        role="status"
        style={{
          background: "var(--basil-50)",
          border: "1px solid var(--basil-100)",
          borderRadius: "var(--radius-sm)",
          padding: "18px 18px",
          display: "flex",
          gap: 12,
          alignItems: "flex-start",
          color: "var(--basil-700)",
        }}
      >
        <CheckCircle2 size={22} strokeWidth={2.25} style={{ flex: "none", color: "var(--basil-600)", marginTop: 1 }} />
        <div style={{ fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.5 }}>
          <b style={{ display: "block", fontWeight: 700, fontSize: 16 }}>Ta candidature est partie.</b>
          La pizzeria te répondra directement. Tu as reçu une copie par email.
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <input type="hidden" name="offerId" value={offerId} />
      {/* Pot de miel : invisible pour un humain, rempli par un robot. */}
      <div aria-hidden style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
        <label>
          Site web
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <Input label="Prénom et nom" name="name" type="text" autoComplete="name" placeholder="Karim Benali" required maxLength={120} />
      <Input label="Téléphone" name="phone" type="tel" autoComplete="tel" placeholder="06 12 34 56 78" maxLength={30} />
      <Input label="Email" name="email" type="email" autoComplete="email" placeholder="karim@exemple.fr" required maxLength={160} />
      <Textarea
        label="Message court"
        name="message"
        rows={4}
        maxLength={4000}
        placeholder="Trois lignes : où tu as cuit, sur quel four, à partir de quand tu es dispo."
      />

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
          CV <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>(PDF, optionnel)</span>
        </span>
        {cv ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              border: "1px solid var(--border-hair)",
              background: "var(--surface-card)",
              borderRadius: "var(--radius-sm)",
              padding: "10px 12px",
              fontFamily: "var(--font-text)",
              fontSize: 13.5,
              color: "var(--ink-800)",
            }}
          >
            <FileText size={18} style={{ color: "var(--text-muted)", flex: "none" }} />
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {cv.name} <span style={{ color: "var(--text-muted)" }}>· {fmtSize(cv.size)}</span>
            </span>
            <button
              type="button"
              onClick={clearCv}
              aria-label="Retirer le CV"
              style={{ background: "none", border: 0, padding: 4, cursor: "pointer", color: "var(--text-muted)", display: "inline-flex" }}
            >
              <X size={16} />
            </button>
          </div>
        ) : null}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          style={{
            display: cv ? "none" : "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6,
            border: `1.5px dashed ${dragging ? "var(--tomato-400)" : cvError ? "var(--tomato-500)" : "var(--border-strong)"}`,
            background: dragging ? "var(--tomato-50)" : "var(--cream-100)",
            borderRadius: "var(--radius-sm)",
            padding: 16,
            textAlign: "center",
            fontFamily: "var(--font-text)",
            fontSize: 13.5,
            lineHeight: 1.45,
            color: "var(--text-muted)",
            cursor: "pointer",
            position: "relative",
          }}
        >
          <Upload size={20} />
          <span>
            Glisse ton CV ici ou <u style={{ color: "var(--ink-800)", textUnderlineOffset: 2 }}>choisis un fichier</u>
          </span>
          <span style={{ fontSize: 12 }}>PDF · 5 Mo max</span>
          <input
            ref={fileRef}
            type="file"
            name="cv"
            accept="application/pdf"
            onChange={(e) => acceptFile(e.target.files?.[0] ?? null)}
            style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
          />
        </label>
        {cvError ? (
          <span role="alert" style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>
            {cvError}
          </span>
        ) : null}
      </div>

      <TurnstileField />

      {error ? (
        <p role="alert" style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" fullWidth loading={sending}>
        Envoyer ma candidature
      </Button>
      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.45, color: "var(--text-muted)" }}>
        Ta candidature part directement à {pizzeriaName}. Aucun compte à créer.
      </p>
    </form>
  );
}
