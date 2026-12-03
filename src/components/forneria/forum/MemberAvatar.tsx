/**
 * Forneria — l'avatar d'un membre du forum : sa photo s'il en a une, sinon un
 * disque d'initiales dont la teinte dérive du pseudo (stable d'une page à
 * l'autre, identique serveur et navigateur). Sans "use client" : rendu dans
 * les listes serveur comme dans le menu de session.
 */
import { avatarTone, initials } from "@/lib/forneria/forum-content";
import { memberName } from "./format";

const TONES: { bg: string; fg: string }[] = [
  { bg: "var(--cream-200)", fg: "var(--ink-900)" },
  { bg: "var(--tomato-100)", fg: "var(--tomato-700)" },
  { bg: "var(--basil-100)", fg: "var(--basil-700)" },
  { bg: "var(--amber-100)", fg: "var(--ink-900)" },
  { bg: "var(--stone-200)", fg: "var(--ink-900)" },
  { bg: "var(--tomato-50)", fg: "var(--ink-900)" },
];

export function MemberAvatar({
  member,
  size = 32,
  ring = false,
  style,
}: {
  member: { username: string; display_name: string; avatar_url: string | null };
  size?: number;
  /** Liseré blanc pour les piles d'avatars. */
  ring?: boolean;
  style?: React.CSSProperties;
}) {
  const tone = TONES[avatarTone(member.username)] ?? TONES[0];
  const name = memberName(member);
  const base: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: size,
    height: size,
    borderRadius: "50%",
    flex: "none",
    overflow: "hidden",
    boxShadow: ring ? "0 0 0 2px var(--surface-card)" : undefined,
    ...style,
  };
  if (member.avatar_url) {
    return (
      <span style={base} title={name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={member.avatar_url} alt="" width={size} height={size} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </span>
    );
  }
  return (
    <span
      style={{
        ...base,
        background: tone.bg,
        color: tone.fg,
        fontFamily: "var(--font-text)",
        fontWeight: 700,
        fontSize: Math.max(8, Math.round(size * 0.38)),
        letterSpacing: "0.02em",
        lineHeight: 1,
      }}
      title={name}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
