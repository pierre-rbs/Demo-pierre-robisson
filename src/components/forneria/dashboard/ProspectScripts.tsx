"use client";
/**
 * Forneria — onglet Trames du CRM de prospection : les trames commerciales
 * orales (scripts d'appel). Une trame = un objectif (obligatoire), corps en
 * texte riche (TipTap, HTML). Création en tête de liste, édition inline à la
 * perte de focus (comme les coordonnées du panneau prospect), suppression en
 * deux clics. Consultables aussi depuis le panneau d'une carte (popup).
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Phone, Plus, Target, Trash2 } from "lucide-react";
import { Button, Card, Input } from "../ui";
import { RichTextEditor } from "./RichTextEditor";
import { createProspectScript, deleteProspectScript, updateProspectScript } from "@/lib/forneria/actions/crm";
import { plainToRichHtml } from "@/lib/forneria/rich-text";
import type { ProspectScriptRow } from "@/lib/forneria/crm-stages";

function ScriptCard({ script, onError }: { script: ProspectScriptRow; onError: (msg: string | null) => void }) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const save = async (patch: { title?: string; objective?: string; body?: string }) => {
    onError(null);
    const res = await updateProspectScript(script.id, patch);
    if (!res.ok) {
      onError(res.error);
      return;
    }
    router.refresh();
  };

  const remove = async () => {
    setDeleting(true);
    onError(null);
    const res = await deleteProspectScript(script.id);
    setDeleting(false);
    if (!res.ok) {
      onError(res.error);
      return;
    }
    router.refresh();
  };

  return (
    <Card padding="sm" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
        <Input label="Titre" defaultValue={script.title} onBlur={(e) => save({ title: e.target.value })} containerStyle={{ flex: 1, minWidth: 0 }} />
        {confirmDelete ? (
          <Button size="sm" variant="primary" iconLeft={<Trash2 size={14} />} loading={deleting} onClick={remove}>
            Confirmer
          </Button>
        ) : (
          <Button size="sm" variant="ghost" iconLeft={<Trash2 size={14} />} onClick={() => setConfirmDelete(true)}>
            Supprimer
          </Button>
        )}
      </div>
      <Input
        label="Objectif"
        iconLeft={<Target size={14} />}
        defaultValue={script.objective}
        onBlur={(e) => save({ objective: e.target.value })}
        hint="Une trame = un objectif (ex. décrocher un rendez-vous)."
      />
      <RichTextEditor label="Trame" defaultHtml={plainToRichHtml(script.body)} onBlur={(html) => save({ body: html })} />
    </Card>
  );
}

export function ProspectScripts({ scripts }: { scripts: ProspectScriptRow[] }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [body, setBody] = React.useState("");
  // Remonter un éditeur neuf après la création (TipTap n'est pas contrôlé).
  const [editorKey, setEditorKey] = React.useState(0);

  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setPending(true);
    setError(null);
    const res = await createProspectScript({
      title: String(form.get("title") ?? ""),
      objective: String(form.get("objective") ?? ""),
      body,
    });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    formEl.reset();
    setBody("");
    setEditorKey((k) => k + 1);
    router.refresh();
  };

  return (
    <div style={{ maxWidth: 720, display: "flex", flexDirection: "column", gap: 16 }}>
      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", display: "flex", gap: 6, alignItems: "baseline" }}>
        <Phone size={13} style={{ flex: "none", transform: "translateY(2px)" }} />
        Tes trames d&apos;appel : la structure à suivre à l&apos;oral. Elles s&apos;ouvrent aussi depuis une carte prospect, bouton « Trame d&apos;appel ».
      </p>

      {error && (
        <div style={{ padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "#fdeeea", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
          {error}
        </div>
      )}

      <Card padding="sm">
        <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Input name="title" label="Nouvelle trame" placeholder="Ex. Premier appel après courrier" required />
          <Input
            name="objective"
            label="Objectif"
            iconLeft={<Target size={14} />}
            placeholder="Ex. décrocher un rendez-vous de démo"
            hint="Une trame = un objectif."
            required
          />
          <RichTextEditor key={editorKey} label="Contenu" onChange={setBody} minHeight={110} />
          <div>
            <Button type="submit" size="sm" iconLeft={<Plus size={14} />} loading={pending}>
              Ajouter la trame
            </Button>
          </div>
        </form>
      </Card>

      {scripts.map((s) => (
        <ScriptCard key={s.id} script={s} onError={setError} />
      ))}
      {!scripts.length && (
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Aucune trame pour l&apos;instant.</p>
      )}
    </div>
  );
}
