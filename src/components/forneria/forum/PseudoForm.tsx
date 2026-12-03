"use client";
/**
 * Forneria — le premier pas d'un membre du forum : son pseudo.
 *
 * Le champ arrive pré-rempli avec une suggestion libre (tirée de l'email) ;
 * ce qu'il tape est normalisé à la volée (« Éric.Dupont » → « eric-dupont »)
 * et jugé par la même règle que la base, pour que l'erreur s'affiche sous le
 * champ plutôt qu'après un aller-retour. La collision (deux inscrits qui
 * choisissent le même pseudo au même instant) reste possible : c'est la
 * server action qui la rapporte, et on l'affiche au même endroit.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "../ui";
import { createForumMember } from "@/lib/forneria/actions/forum";
import { normalizeUsername, usernameError } from "@/lib/forneria/forum-username";
import { resetForumSession } from "./useForumSession";

export function PseudoForm({ suggestion, next }: { suggestion: string; next: string }) {
  const router = useRouter();
  const [value, setValue] = React.useState(suggestion);
  const [displayName, setDisplayName] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const username = normalizeUsername(value);
  const problem = usernameError(username);
  // L'erreur de forme n'apparaît qu'une fois le champ modifié ou le
  // formulaire soumis : la suggestion est valide, inutile de crier d'emblée.
  const shownError = serverError ?? (touched || value !== suggestion ? problem : null) ?? undefined;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (problem) return;
    setPending(true);
    setServerError(null);
    const res = await createForumMember({
      username,
      displayName: displayName.trim() || undefined,
    });
    if (!res.ok) {
      setServerError(res.error);
      setPending(false);
      return;
    }
    // Le menu de session cache la fiche membre dans l'onglet : on la vide.
    resetForumSession();
    router.push(next);
    router.refresh();
  };

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Input
        label="Ton pseudo"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setServerError(null);
        }}
        onBlur={() => setTouched(true)}
        autoComplete="username"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={40}
        required
        error={shownError}
        hint={shownError ? undefined : "Lettres minuscules, chiffres, tirets. 3 à 30 caractères."}
      />
      <p style={{ margin: "-6px 0 0", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
        Tu apparaîtras comme{" "}
        <strong style={{ color: "var(--ink-900)" }}>@{username || "…"}</strong>
      </p>
      <Input
        label="Ton prénom ou le nom de ta pizzeria (optionnel)"
        value={displayName}
        onChange={(e) => setDisplayName(e.target.value)}
        placeholder="Marco, Pizzeria Da Marco…"
        maxLength={60}
        autoComplete="name"
      />
      <Button type="submit" variant="primary" size="lg" fullWidth disabled={pending || !!problem} loading={pending}>
        {pending ? "Un instant…" : "C'est parti"}
      </Button>
    </form>
  );
}
