"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut, Monitor, Smartphone, Tablet } from "lucide-react";
import { Badge, Button, Card } from "../ui";
import { Modal } from "../Modal";
import { revokeAllOtherSessions, revokeDeviceSession } from "@/lib/forneria/actions/sessions";
import { deviceLabel, parseUserAgent } from "@/lib/forneria/user-agent";
import type { DeviceSession } from "@/lib/forneria/types";

const fmtDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

function Block({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{title}</h3>
      {desc && <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>{desc}</p>}
      {children}
    </Card>
  );
}

function DeviceIcon({ ua }: { ua: string | null }) {
  const { device } = parseUserAgent(ua);
  const Icon = device === "mobile" ? Smartphone : device === "tablet" ? Tablet : Monitor;
  return (
    <span
      style={{
        flex: "none",
        width: 40,
        height: 40,
        borderRadius: "var(--radius-sm)",
        background: "var(--cream-200)",
        border: "1px solid var(--border-hair)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--ink-900)",
      }}
    >
      <Icon size={19} />
    </span>
  );
}

function locationLabel(s: DeviceSession): string {
  const place = [s.city, s.country].filter(Boolean).join(", ");
  if (place) return s.ip ? `${place} (${s.ip})` : place;
  return s.ip ? `Localisation inconnue (${s.ip})` : "Localisation inconnue";
}

function SessionRow({
  session,
  pending,
  onRevoke,
}: {
  session: DeviceSession;
  pending: boolean;
  onRevoke?: () => void;
}) {
  const dead = !session.isActive;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "14px 0",
        borderTop: "1px solid var(--border-hair)",
        opacity: dead ? 0.6 : 1,
      }}
    >
      <DeviceIcon ua={session.userAgent} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--ink-900)" }}>
            {deviceLabel(session.userAgent) || "Appareil inconnu"}
          </span>
          {session.isCurrent && <Badge tone="basil" solid>Cet appareil</Badge>}
          {dead && <Badge tone="neutral">Déconnecté</Badge>}
        </div>
        <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", marginTop: 2 }}>
          {locationLabel(session)}
          {" · "}
          {dead && session.revokedAt
            ? `déconnecté le ${fmtDate.format(new Date(session.revokedAt))}`
            : `dernière activité le ${fmtDate.format(new Date(session.lastSeenAt))}`}
        </div>
      </div>
      {onRevoke && (
        <Button variant="ghost" size="sm" iconLeft={<LogOut size={15} />} onClick={onRevoke} disabled={pending}>
          {pending ? "…" : "Déconnecter"}
        </Button>
      )}
    </div>
  );
}

export function DevicesSettings({ sessions }: { sessions: DeviceSession[] }) {
  const router = useRouter();
  const [confirm, setConfirm] = React.useState<{ kind: "one"; session: DeviceSession } | { kind: "others" } | null>(null);
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const active = sessions.filter((s) => s.isActive);
  const recent = sessions.filter((s) => !s.isActive);

  const run = async (action: () => Promise<{ ok: boolean }>, pendingKey: string) => {
    setError(null);
    setPendingId(pendingKey);
    const res = await action();
    setPendingId(null);
    if (!res.ok) {
      setError("La déconnexion a échoué. Réessaie dans un instant.");
      return;
    }
    setConfirm(null);
    router.refresh();
  };

  return (
    <>
      <Block
        title="Appareils connectés"
        desc="Toutes les connexions actives à ce compte (caisse, écran cuisine, téléphone…). Déconnecte celles que tu ne reconnais pas — l'appareil est renvoyé vers la page de connexion à sa prochaine action (jusqu'à 1 h sur certains écrans déjà ouverts)."
      >
        <div>
          {active.map((s) => (
            <SessionRow
              key={s.id}
              session={s}
              pending={pendingId === s.id}
              onRevoke={s.isCurrent ? undefined : () => setConfirm({ kind: "one", session: s })}
            />
          ))}
          {!active.length && (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
              Aucune connexion active.
            </p>
          )}
        </div>
        {error && (
          <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>
        )}
        {active.length >= 2 && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--border-hair)" }}>
            <Button variant="outline" iconLeft={<LogOut size={15} />} onClick={() => setConfirm({ kind: "others" })} disabled={pendingId === "others"}>
              {pendingId === "others" ? "Déconnexion…" : "Déconnecter tous les autres appareils"}
            </Button>
          </div>
        )}
      </Block>

      {recent.length > 0 && (
        <Block title="Connexions récentes" desc="Sessions terminées des 60 derniers jours.">
          <div>
            {recent.map((s) => (
              <SessionRow key={s.id} session={s} pending={false} />
            ))}
          </div>
        </Block>
      )}

      {confirm && (
        <Modal
          title={confirm.kind === "one" ? "Déconnecter cet appareil ?" : "Déconnecter les autres appareils ?"}
          onClose={() => setConfirm(null)}
          width={440}
          align="center"
          fullscreenMobile={false}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Annuler
              </Button>
              <Button
                variant="primary"
                disabled={pendingId !== null}
                onClick={() =>
                  confirm.kind === "one"
                    ? run(() => revokeDeviceSession(confirm.session.id), confirm.session.id)
                    : run(() => revokeAllOtherSessions(), "others")
                }
              >
                {pendingId !== null ? "Déconnexion…" : "Déconnecter"}
              </Button>
            </div>
          }
        >
          <div style={{ padding: "18px 22px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-900)" }}>
            {confirm.kind === "one" ? (
              <>
                <strong>{deviceLabel(confirm.session.userAgent) || "Appareil inconnu"}</strong> — {locationLabel(confirm.session)}.
                <br />
                Cet appareil devra se reconnecter avec l’email et le mot de passe du compte.
              </>
            ) : (
              <>Tous les appareils sauf celui-ci devront se reconnecter avec l’email et le mot de passe du compte.</>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
