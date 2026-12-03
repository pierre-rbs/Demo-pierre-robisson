"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "../ui";
import { TopBar } from "./TopBar";
import { submitReview } from "@/lib/forneria/actions/reviews";
import type { PizzeriaConfig } from "@/lib/forneria/types";
import { vocab } from "@/lib/forneria/cuisines";

/** Sélecteur d'étoiles interactif (le composant Rating est en lecture seule). */
function StarPicker({ value, onChange, size = 34 }: { value: number; onChange: (v: number) => void; size?: number }) {
  const [hover, setHover] = React.useState(0);
  const shown = hover || value;
  return (
    <div style={{ display: "inline-flex", gap: 4 }} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          aria-label={`${i} étoile${i > 1 ? "s" : ""}`}
          onClick={() => onChange(i)}
          onMouseEnter={() => setHover(i)}
          style={{
            border: "none",
            background: "transparent",
            cursor: "pointer",
            padding: 2,
            fontSize: size,
            lineHeight: 1,
            color: shown >= i ? "var(--tomato-500)" : "var(--stone-300)",
            transition: "color 80ms ease-out, transform 80ms ease-out",
            transform: hover === i ? "scale(1.12)" : "none",
          }}
        >
          ★
        </button>
      ))}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)", marginBottom: 10 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

export function ReviewClient({
  config,
  slug,
  token,
  items,
  alreadySubmitted,
}: {
  config: PizzeriaConfig;
  slug: string;
  token: string;
  items: { menuItemId: string; name: string; imageUrl: string | null }[];
  alreadySubmitted: boolean;
}) {
  const [rating, setRating] = React.useState(0);
  const [itemRatings, setItemRatings] = React.useState<Record<string, number>>({});
  const [comment, setComment] = React.useState("");
  const [done, setDone] = React.useState(alreadySubmitted);
  const [pending, setPending] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const canSend = rating >= 1 && items.every((it) => (itemRatings[it.menuItemId] || 0) >= 1) && !pending;
  const send = async () => {
    setPending(true);
    setErr(null);
    const res = await submitReview({
      token,
      rating,
      itemRatings: items.map((it) => ({ menuItemId: it.menuItemId, rating: itemRatings[it.menuItemId] })),
      comment,
    });
    setPending(false);
    if (res.ok) setDone(true);
    else setErr(res.error);
  };

  return (
    <>
      <TopBar config={config} slug={slug} active="Avis" />
      <main style={{ maxWidth: 640, margin: "0 auto", padding: "clamp(36px,6vw,64px) 20px clamp(56px,8vw,88px)" }}>
        {done ? (
          <div style={{ textAlign: "center", padding: "clamp(16px,4vw,40px) 0" }}>
            <div style={{ width: 76, height: 76, margin: "0 auto 20px", borderRadius: "var(--radius-pill)", background: "var(--basil-50)", color: "var(--basil-500)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Check size={38} />
            </div>
            <h2 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,4vw,44px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
              {alreadySubmitted ? "Avis déjà enregistré" : `${vocab(config.cuisine).thanks} !`}
            </h2>
            <p style={{ margin: "0 auto 28px", maxWidth: 440, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.6, color: "var(--text-body)" }}>
              {alreadySubmitted
                ? "Ton avis a déjà été pris en compte — merci encore !"
                : "Ton avis aide toute l'équipe (et les prochains gourmands)."}
            </p>
            <Link href={`/${slug}`} style={{ textDecoration: "none" }}>
              <Button variant="primary" size="lg">
                Retour à l&apos;accueil
              </Button>
            </Link>
          </div>
        ) : (
          <>
            <h1 style={{ margin: "0 0 8px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(26px,4vw,38px)", color: "var(--ink-900)", lineHeight: 1.05 }}>
              Ton avis compte
            </h1>
            <p style={{ margin: "0 0 28px", fontFamily: "var(--font-text)", fontSize: 15.5, lineHeight: 1.6, color: "var(--text-muted)" }}>
              Une minute pour dire à {config.name} ce que tu en as pensé.
            </p>
            <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: "clamp(20px,4vw,32px)", display: "flex", flexDirection: "column", gap: 26 }}>
              <Block title={`Ta note globale pour ${config.name}`}>
                <StarPicker value={rating} onChange={setRating} />
              </Block>

              {items.map((it) => (
                <Block key={it.menuItemId} title={it.name}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    {it.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.imageUrl} alt={it.name} style={{ width: 52, height: 52, borderRadius: "var(--radius-sm)", objectFit: "cover", flex: "none" }} />
                    )}
                    <StarPicker value={itemRatings[it.menuItemId] || 0} onChange={(v) => setItemRatings((m) => ({ ...m, [it.menuItemId]: v }))} size={28} />
                  </div>
                </Block>
              ))}

              <Block title="Un mot pour l'équipe ? (optionnel)">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={4}
                  maxLength={2000}
                  placeholder={vocab(config.cuisine).reviewPlaceholder}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    resize: "vertical",
                    background: "var(--surface-card)",
                    border: "1.5px solid var(--border-strong)",
                    borderRadius: "var(--radius-sm)",
                    padding: "12px 14px",
                    fontFamily: "var(--font-text)",
                    fontSize: 15,
                    color: "var(--ink-900)",
                    outline: "none",
                  }}
                />
                <p style={{ margin: "8px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                  Ton commentaire sera publié sur la page de l&apos;établissement après validation.
                </p>
              </Block>

              {err && <p style={{ margin: 0, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 14 }}>{err}</p>}

              <Button variant="primary" size="lg" fullWidth disabled={!canSend} onClick={send} iconRight={<ArrowRight size={18} />}>
                Envoyer mon avis
              </Button>
            </div>
          </>
        )}
      </main>
    </>
  );
}
