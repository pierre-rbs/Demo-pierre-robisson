"use client";
/**
 * Forneria — la fiche d'un membre du forum, éditée par lui-même.
 *
 * Un seul bouton « Enregistrer » persiste tout : le profil par
 * updateForumProfile, et le réglage des notifications par
 * setForumNotifications seulement s'il a changé (il vit dans une table
 * privée à part). La photo passe par /api/forum/upload dès qu'elle est
 * choisie — l'aperçu est immédiat — mais l'URL n'est écrite dans le profil
 * qu'à l'enregistrement, avec le reste.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Avatar, Button, Checkbox, Input, Textarea } from "../ui";
import { createClient } from "@/lib/supabase/client";
import { setForumNotifications, updateForumProfile } from "@/lib/forneria/actions/forum";
import { resetForumSession } from "./useForumSession";

export const BIO_MAX = 600;

/** Les colonnes de forum_member que la fiche édite (sous-ensemble de la Row). */
export type ProfileMember = {
  username: string;
  display_name: string;
  bio: string;
  city: string;
  pizzeria_name: string;
  website: string | null;
  avatar_url: string | null;
};

export function ProfileForm({ member, notify: initialNotify }: { member: ProfileMember; notify: boolean }) {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = React.useState(member.display_name);
  const [bio, setBio] = React.useState(member.bio);
  const [city, setCity] = React.useState(member.city);
  const [pizzeriaName, setPizzeriaName] = React.useState(member.pizzeria_name);
  const [website, setWebsite] = React.useState(member.website ?? "");
  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(member.avatar_url);
  const [notify, setNotify] = React.useState(initialNotify);
  const [uploading, setUploading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  const pickAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/forum/upload", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
      if (!res.ok || !json?.ok || !json.url) {
        toast.error(json?.error ?? "L'image n'a pas pu être envoyée.");
        return;
      }
      setAvatarUrl(json.url);
      toast.success("Photo ajoutée. Pense à enregistrer.");
    } catch {
      toast.error("L'image n'a pas pu être envoyée.");
    } finally {
      setUploading(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await updateForumProfile({
        displayName,
        bio,
        city,
        pizzeriaName,
        website,
        ...(avatarUrl !== member.avatar_url ? { avatarUrl } : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (notify !== initialNotify) {
        const n = await setForumNotifications(notify);
        if (!n.ok) {
          toast.error(n.error);
          return;
        }
      }
      toast.success("Profil enregistré.");
      resetForumSession();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    await createClient().auth.signOut();
    resetForumSession();
    router.push("/forum");
    router.refresh();
  };

  const label: React.CSSProperties = { fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" };
  const muted: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" };

  return (
    <>
      <p style={{ ...muted, margin: "0 0 22px" }}>
        <strong style={{ color: "var(--ink-900)" }}>@{member.username}</strong>
        {" · "}
        <Link href={`/forum/membres/${member.username}`} style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
          Voir mon profil public
        </Link>
      </p>

      <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={label}>Photo</span>
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <Avatar src={avatarUrl} name={displayName || member.username} size="xl" />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading} loading={uploading}>
                {uploading ? "Envoi…" : avatarUrl ? "Changer la photo" : "Ajouter une photo"}
              </Button>
              {avatarUrl && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setAvatarUrl(null)} disabled={uploading}>
                  Retirer
                </Button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={pickAvatar} style={{ display: "none" }} />
          </div>
          <span style={{ ...muted, fontSize: 12.5 }}>JPEG, PNG, WebP ou AVIF. Elle est recadrée en rond sur le forum.</span>
        </div>

        <Input
          label="Nom affiché"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Marco, Pizzeria Da Marco…"
          maxLength={60}
          hint="Ton prénom ou le nom de ta pizzeria, à côté de ton pseudo."
          autoComplete="name"
        />
        <Textarea
          label="Bio"
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX))}
          rows={4}
          maxLength={BIO_MAX}
          placeholder="Pizzaiolo depuis 2012, four à bois, pâte 48 h…"
          hint={`${bio.length}/${BIO_MAX}`}
        />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
          <Input label="Ville" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Lyon" maxLength={80} autoComplete="address-level2" />
          <Input label="Pizzeria" value={pizzeriaName} onChange={(e) => setPizzeriaName(e.target.value)} placeholder="Da Marco" maxLength={120} autoComplete="organization" />
        </div>
        <Input
          label="Site web"
          type="url"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="https://mapizzeria.fr"
          hint="Avec http:// ou https://."
          autoComplete="url"
          inputMode="url"
        />

        <Checkbox
          checked={notify}
          onChange={(e) => setNotify(e.target.checked)}
          label="M'avertir par email quand quelqu'un répond à un sujet que je suis"
          style={{ alignItems: "flex-start", fontSize: 14.5 }}
        />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 6 }}>
          <Button type="submit" variant="primary" size="md" disabled={saving || uploading} loading={saving}>
            {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
          <Button type="button" variant="ghost" size="md" onClick={signOut} disabled={signingOut} style={{ color: "var(--text-muted)" }}>
            {signingOut ? "À bientôt…" : "Se déconnecter"}
          </Button>
        </div>
      </form>
    </>
  );
}
