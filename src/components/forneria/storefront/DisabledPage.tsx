import * as React from "react";
import Link from "next/link";
import { Construction } from "lucide-react";
import { Button } from "../ui";
import { TopBar } from "./TopBar";
import { Footer } from "./Footer";
import type { PizzeriaConfig } from "@/lib/forneria/types";

export function DisabledPage({ config, slug, active }: { config: PizzeriaConfig; slug: string; active?: string }) {
  return (
    <>
      <TopBar config={config} slug={slug} active={active} />
      <section style={{ maxWidth: 640, margin: "0 auto", padding: "clamp(64px,12vw,140px) 20px", textAlign: "center" }}>
        <span
          style={{
            display: "inline-flex",
            width: 64,
            height: 64,
            borderRadius: "var(--radius-pill)",
            background: "var(--cream-200)",
            color: "var(--stone-500)",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 18,
          }}
        >
          <Construction size={30} />
        </span>
        <h1 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: "clamp(28px,4vw,42px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
          Page indisponible
        </h1>
        <p style={{ margin: "0 auto 24px", maxWidth: 420, fontFamily: "var(--font-text)", fontSize: 16.5, lineHeight: 1.6, color: "var(--text-body)" }}>
          Cette page n&apos;est pas affichée pour le moment. Reviens bientôt !
        </p>
        <Link href={`/${slug}`} style={{ textDecoration: "none" }}>
          <Button variant="primary" size="lg">
            Retour à l&apos;accueil
          </Button>
        </Link>
      </section>
      <Footer config={config} slug={slug} />
    </>
  );
}
