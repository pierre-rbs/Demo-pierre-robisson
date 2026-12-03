"use client";
/**
 * Réglages → Collaborateurs : le pizzaiolo ouvre un accès à ses salariés et
 * coche, une par une, les sections auxquelles chacun a droit.
 *
 * L'écran tient en une liste et une modale. La liste dit l'essentiel d'un coup
 * d'œil — qui, où il en est, ce qu'il peut faire ; la modale sert aussi bien à
 * inviter qu'à modifier, parce que c'est le même geste : cocher des cases.
 *
 * Onglet réservé au propriétaire (SettingsClient le masque, les server actions
 * le refusent) : donner les réglages à un responsable ne doit pas lui donner
 * les clés des accès de ses collègues.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { MailCheck, Pause, Play, Send, Trash2, UserPlus } from "lucide-react";
import { Badge, Button, Card, Input, Switch } from "../ui";
import { Modal } from "../Modal";
import { inviteMember, removeMember, resendMemberInvite, setMemberSuspended, updateMemberSections } from "@/lib/forneria/actions/staff";
import { SECTIONS, SECTION_HINTS, SECTION_LABELS, type Section } from "@/lib/forneria/sections";
import type { StaffMember } from "@/lib/forneria/staff";

const textStyle: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" };

const STATUS: Record<StaffMember["status"], { label: string; tone: "basil" | "amber" | "neutral" }> = {
  active: { label: "Actif", tone: "basil" },
  pending: { label: "Invitation envoyée", tone: "amber" },
  suspended: { label: "Suspendu", tone: "neutral" },
};

/** Les cases à cocher, partagées entre l'invitation et la modification. */
function SectionPicker({ value, onChange }: { value: Section[]; onChange: (next: Section[]) => void }) {
  const toggle = (s: Section, on: boolean) => onChange(on ? [...value, s] : value.filter((x) => x !== s));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {SECTIONS.map((s) => (
        <div key={s} style={{ padding: "10px 0", borderBottom: "1px solid var(--border-hair)" }}>
          <Switch checked={value.includes(s)} onChange={(on) => toggle(s, on)} label={SECTION_LABELS[s]} />
          <p style={{ margin: "4px 0 0 52px", ...textStyle, fontSize: 12.5 }}>{SECTION_HINTS[s]}</p>
        </div>
      ))}
    </div>
  );
}

export function StaffSettings({ members }: { members: StaffMember[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<StaffMember | "new" | null>(null);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [sections, setSections] = React.useState<Section[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState<string | null>(null);

  const openNew = () => {
    setEditing("new");
    setName("");
    setEmail("");
    // Le poste le plus courant : celui qui prend les commandes et les résas.
    setSections(["commandes", "reservations"]);
    setError(null);
  };

  const openEdit = (m: StaffMember) => {
    setEditing(m);
    setName(m.name);
    setEmail(m.email);
    setSections(m.sections);
    setError(null);
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    const res =
      editing === "new"
        ? await inviteMember({ name, email, sections })
        : await updateMemberSections((editing as StaffMember).id, sections);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(editing === "new" ? "Invitation envoyée." : "Droits enregistrés.");
    setEditing(null);
    router.refresh();
  };

  const run = async (key: string, fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) => {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(done);
    setConfirmRemove(null);
    router.refresh();
  };

  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>
        Collaborateurs
      </h3>
      <p style={{ margin: "0 0 18px", ...textStyle }}>
        Donne à chacun de tes salariés son propre accès, avec son email et son mot de passe. Tu choisis ce qu&apos;il
        voit : un serveur peut prendre les commandes et les réservations sans avoir accès à tes chiffres ni à tes
        réglages de paiement. Son nom signe aussi ses encaissements dans le journal de caisse.
      </p>

      {members.length === 0 ? (
        <p style={{ margin: "0 0 18px", ...textStyle }}>Personne pour l&apos;instant — tu es seul aux commandes.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
          {members.map((m) => (
            <div
              key={m.id}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 10,
                padding: "12px 14px",
                border: "1px solid var(--border-hair)",
                borderRadius: "var(--radius-sm)",
                background: "var(--cream-50)",
                opacity: m.status === "suspended" ? 0.65 : 1,
              }}
            >
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <div style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14.5, color: "var(--ink-900)" }}>
                  {m.name || m.email.split("@")[0]}
                </div>
                <div style={{ ...textStyle, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis" }}>{m.email}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                  {m.sections.map((s) => (
                    <Badge key={s}>{SECTION_LABELS[s]}</Badge>
                  ))}
                </div>
              </div>
              <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Button variant="outline" size="sm" onClick={() => openEdit(m)} disabled={busy !== null}>
                  Droits
                </Button>
                {m.status === "pending" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busy === `resend-${m.id}`}
                    disabled={busy !== null}
                    onClick={() => run(`resend-${m.id}`, () => resendMemberInvite(m.id), "Invitation renvoyée.")}
                  >
                    <Send size={14} /> Renvoyer
                  </Button>
                )}
                {m.status !== "pending" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busy === `suspend-${m.id}`}
                    disabled={busy !== null}
                    onClick={() =>
                      run(
                        `suspend-${m.id}`,
                        () => setMemberSuspended(m.id, m.status !== "suspended"),
                        m.status === "suspended" ? "Accès rouvert." : "Accès suspendu.",
                      )
                    }
                  >
                    {m.status === "suspended" ? <Play size={14} /> : <Pause size={14} />}
                    {m.status === "suspended" ? "Réactiver" : "Suspendre"}
                  </Button>
                )}
                {/* Micro-confirmation en place plutôt qu'une seconde modale :
                    retirer quelqu'un est irréversible, mais ce n'est pas une
                    cérémonie — son compte, lui, reste intact. */}
                {confirmRemove === m.id ? (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={busy === `remove-${m.id}`}
                      disabled={busy !== null}
                      onClick={() => run(`remove-${m.id}`, () => removeMember(m.id), "Collaborateur retiré.")}
                    >
                      Confirmer
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(null)} disabled={busy !== null}>
                      Annuler
                    </Button>
                  </>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(m.id)} disabled={busy !== null}>
                    <Trash2 size={14} /> Retirer
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Button variant="primary" onClick={openNew} disabled={busy !== null}>
        <UserPlus size={16} /> Inviter un collaborateur
      </Button>

      {editing && (
        <Modal
          title={editing === "new" ? "Inviter un collaborateur" : `Droits de ${editing.name || editing.email}`}
          onClose={() => setEditing(null)}
          width={520}
          fitViewport
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="ghost" onClick={() => setEditing(null)} disabled={busy !== null}>
                Annuler
              </Button>
              <Button variant="primary" onClick={save} loading={busy === "save"} disabled={busy !== null}>
                {editing === "new" ? "Envoyer l'invitation" : "Enregistrer"}
              </Button>
            </div>
          }
        >
          <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
            {editing === "new" ? (
              <>
                <Input label="Prénom" value={name} onChange={(e) => setName(e.target.value)} placeholder="Julien" />
                <Input
                  label="Email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="julien@exemple.fr"
                  hint="Il recevra un lien pour créer son mot de passe."
                />
              </>
            ) : (
              <p style={{ margin: 0, ...textStyle }}>
                <MailCheck size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                {editing.email}
              </p>
            )}
            <div>
              <div style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14, color: "var(--ink-900)", marginBottom: 2 }}>
                Ce à quoi il a accès
              </div>
              <SectionPicker value={sections} onChange={setSections} />
            </div>
            {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}
          </div>
        </Modal>
      )}
    </Card>
  );
}
