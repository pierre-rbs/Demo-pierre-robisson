"use client";
/**
 * Page /rejoindre/{token} — le salarié ouvre l'accès que son patron lui a
 * envoyé. Connecté et libre de tout établissement : rattachement immédiat.
 * Non connecté : on mémorise le token en cookie (server action) avant de
 * partir vers signup/login — le claim différé du dashboard fait le reste.
 *
 * Calque de ClaimTransferClient : mêmes états, même forme. La différence de
 * fond est qu'ici rien ne change de mains — le salarié reçoit un accès, pas
 * une propriété — et l'écran le dit en montrant ce qu'il pourra faire.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button } from "../ui";
import ForneriaLogo from "../ForneriaLogo";
import { acceptStaffInvite, rememberStaffInviteToken } from "@/lib/forneria/actions/staff";
import { SECTION_LABELS, type Section } from "@/lib/forneria/sections";

export type JoinState = "invalid" | "not_logged_in" | "already_owner" | "has_pizzeria" | "can_join";

const textStyle: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" };

export function JoinStaffClient({
  token,
  pizzeriaName,
  sections,
  state,
}: {
  token: string;
  pizzeriaName: string | null;
  sections: Section[];
  state: JoinState;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState<"join" | "signup" | "login" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const join = async () => {
    setPending("join");
    setError(null);
    const res = await acceptStaffInvite(token);
    if (!res.ok) {
      setError(res.error);
      setPending(null);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  };

  const goAuth = async (dest: "signup" | "login") => {
    setPending(dest);
    await rememberStaffInviteToken(token);
    const redirect = encodeURIComponent(`/rejoindre/${token}`);
    router.push(dest === "signup" ? `/signup?redirectTo=${redirect}` : `/login?redirectTo=${redirect}`);
  };

  const title = state === "invalid" ? "Lien non valable" : `Rejoindre ${pizzeriaName ?? "l'équipe"}`;

  const sectionList = sections.length > 0 && (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "0 0 20px" }}>
      {sections.map((s) => (
        <Badge key={s} tone="basil">
          {SECTION_LABELS[s]}
        </Badge>
      ))}
    </div>
  );

  return (
    <main style={{ minHeight: "100vh", background: "var(--cream-100)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "min(460px,100%)" }}>
        <Link href="/" aria-label="Forneria — accueil" style={{ textDecoration: "none", display: "flex", justifyContent: "center", marginBottom: 24, color: "var(--ink-900)" }}>
          <ForneriaLogo height={26} />
        </Link>
        <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(24px,4vw,32px)" }}>
          <h1 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>{title}</h1>

          {state === "invalid" && (
            <p style={{ margin: 0, ...textStyle }}>
              Cette invitation n&apos;est plus valable : elle a expiré, elle a été retirée, ou l&apos;accès a déjà été
              créé. Demande à ton responsable de te la renvoyer.
            </p>
          )}

          {state === "already_owner" && (
            <p style={{ margin: 0, ...textStyle }}>
              Cet établissement est déjà le tien : tu n&apos;as pas besoin d&apos;invitation pour y entrer. Ouvre
              simplement ton tableau de bord.
            </p>
          )}

          {state === "has_pizzeria" && (
            <p style={{ margin: 0, ...textStyle }}>
              Ce compte possède déjà son propre établissement : il ne peut pas devenir en plus le compte salarié
              d&apos;un autre. Connecte-toi avec un autre compte (ou crée-s-en un) pour rejoindre {pizzeriaName}.
            </p>
          )}

          {state === "can_join" && (
            <>
              <p style={{ margin: "0 0 14px", ...textStyle }}>
                <strong style={{ color: "var(--ink-900)" }}>{pizzeriaName}</strong> t&apos;ouvre son back-office. Voilà
                ce que tu pourras y faire :
              </p>
              {sectionList}
              {error && <p style={{ margin: "0 0 12px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}
              <Button variant="primary" onClick={join} disabled={pending !== null} style={{ width: "100%" }}>
                {pending === "join" ? "Rattachement…" : "Rejoindre l'équipe"}
              </Button>
            </>
          )}

          {state === "not_logged_in" && (
            <>
              <p style={{ margin: "0 0 14px", ...textStyle }}>
                <strong style={{ color: "var(--ink-900)" }}>{pizzeriaName}</strong> t&apos;ouvre son back-office, avec
                ton email et ton mot de passe à toi. Voilà ce que tu pourras y faire :
              </p>
              {sectionList}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <Button variant="primary" onClick={() => goAuth("signup")} disabled={pending !== null}>
                  {pending === "signup" ? "Redirection…" : "Créer mon compte"}
                </Button>
                <Button variant="outline" onClick={() => goAuth("login")} disabled={pending !== null}>
                  {pending === "login" ? "Redirection…" : "J'ai déjà un compte"}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
