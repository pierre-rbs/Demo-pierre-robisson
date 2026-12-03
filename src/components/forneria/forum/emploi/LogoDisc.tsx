/**
 * Forneria — le disque d'une pizzeria sur une offre : son logo quand elle en
 * a un, ses initiales sur une teinte stable sinon. Module pur (ni server-only
 * ni "use client") : la carte, la fiche et l'aperçu du formulaire l'utilisent.
 * Le logo est une image d'un hôte quelconque (bucket Supabase, site de la
 * pizzeria) : <img> nu, next/image refuserait les hôtes hors liste.
 */
import { avatarTone, initials } from "@/lib/forneria/forum-content";

const TONES: { background: string; color: string }[] = [
  { background: "var(--tomato-100)", color: "var(--ink-900)" },
  { background: "var(--basil-100)", color: "var(--basil-700)" },
  { background: "var(--amber-100)", color: "var(--ink-900)" },
  { background: "var(--stone-200)", color: "var(--ink-900)" },
  { background: "var(--cream-200)", color: "var(--ink-900)" },
  { background: "var(--tomato-50)", color: "var(--tomato-700)" },
];

export function LogoDisc({ name, logoUrl, size = 36 }: { name: string; logoUrl?: string | null; size?: number }) {
  const base = {
    width: size,
    height: size,
    borderRadius: "50%",
    flex: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  } as const;
  if (logoUrl) {
    return (
      <span style={{ ...base, background: "var(--surface-card)", border: "1px solid var(--border-hair)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl} alt="" width={size} height={size} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      </span>
    );
  }
  const tone = TONES[avatarTone(name) % TONES.length];
  return (
    <span
      aria-hidden
      style={{
        ...base,
        ...tone,
        fontFamily: "var(--font-text)",
        fontWeight: 700,
        fontSize: Math.round(size * 0.36),
        letterSpacing: "0.02em",
        lineHeight: 1,
      }}
    >
      {initials(name)}
    </span>
  );
}
