import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Badge, Button } from "@/components/forneria/ui";
import { TopBar } from "@/components/forneria/storefront/TopBar";
import { Footer } from "@/components/forneria/storefront/Footer";
import { PageHeader } from "@/components/forneria/storefront/PageHeader";
import { PhotoBox } from "@/components/forneria/storefront/PhotoBox";
import { DisabledPage } from "@/components/forneria/storefront/DisabledPage";
import { getPizzeriaBySlug } from "@/lib/forneria/queries";
import { getPage } from "@/lib/forneria/format";

type ConceptStep = { title: string; body: string };

export default async function ConceptPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  const P = getPage(config, "concept") as Record<string, unknown>;

  if (P.enabled === false) return <DisabledPage config={config} slug={slug} active="Le concept" />;

  const steps = (P.steps as ConceptStep[]) || [];
  const s2Badges = String((P.s2Badges as string) ?? "")
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean);
  const badgeTones = ["basil", "amber", "tomato"] as const;

  return (
    <>
      <TopBar config={config} slug={slug} active="Le concept" />
      <PageHeader config={config} eyebrow={P.eyebrow as string} title={P.title as string} intro={P.intro as string} cover={config.photos?.conceptHeader} />

      {P.showStory !== false && (
        <section
          style={{
            maxWidth: 1120,
            margin: "0 auto",
            padding: "clamp(48px,7vw,80px) 20px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))",
            gap: "clamp(28px,4vw,56px)",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.18em", fontSize: 13, color: "var(--tomato-500)", fontWeight: 500 }}>
              {P.s1Eyebrow as string}
            </div>
            <h2 style={{ margin: "6px 0 14px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,3.4vw,42px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
              {P.s1Title as string}
            </h2>
            <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 16.5, lineHeight: 1.65, color: "var(--text-body)" }}>{P.s1p1 as string}</p>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 16.5, lineHeight: 1.65, color: "var(--text-body)" }}>{P.s1p2 as string}</p>
          </div>
          <PhotoBox config={config} k="conceptPate" radius={16} style={{ height: "clamp(280px,32vw,380px)" }} />
        </section>
      )}

      {P.showSteps !== false && (
        <section style={{ background: "var(--ink-900)", color: "var(--cream-100)" }}>
          <div style={{ maxWidth: 1120, margin: "0 auto", padding: "clamp(48px,7vw,80px) 20px" }}>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.18em", fontSize: 13, color: "var(--amber-400)", fontWeight: 500 }}>
              {P.stepsEyebrow as string}
            </div>
            <h2 style={{ margin: "6px 0 36px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,3.4vw,42px)", lineHeight: 1.02 }}>
              {P.stepsTitle as string}
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))", gap: "clamp(24px,3vw,40px)" }}>
              {steps.map((s, i) => (
                <div key={i} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <div style={{ flex: "none", width: 44, height: 44, borderRadius: "var(--radius-pill)", background: "var(--tomato-500)", color: "var(--cream-50)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 19 }}>
                    {i + 1}
                  </div>
                  <div>
                    <h3 style={{ margin: "4px 0 6px", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.02em", fontSize: 20, color: "var(--cream-50)" }}>{s.title}</h3>
                    <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.6, color: "var(--stone-300)" }}>{s.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {P.showMarche !== false && (
        <section
          style={{
            maxWidth: 1120,
            margin: "0 auto",
            padding: "clamp(48px,7vw,80px) 20px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))",
            gap: "clamp(28px,4vw,56px)",
            alignItems: "center",
          }}
        >
          <PhotoBox config={config} k="conceptMarche" radius={16} style={{ height: "clamp(280px,32vw,380px)" }} />
          <div>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.18em", fontSize: 13, color: "var(--tomato-500)", fontWeight: 500 }}>
              {P.s2Eyebrow as string}
            </div>
            <h2 style={{ margin: "6px 0 14px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,3.4vw,42px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
              {P.s2Title as string}
            </h2>
            <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 16.5, lineHeight: 1.65, color: "var(--text-body)" }}>{P.s2p as string}</p>
            {s2Badges.length > 0 && (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {s2Badges.map((b, i) => (
                  <Badge key={i} tone={badgeTones[i % badgeTones.length]} dot>
                    {b}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {P.showCta !== false && (
        <section style={{ background: "var(--cream-200)" }}>
          <div style={{ maxWidth: 760, margin: "0 auto", padding: "clamp(48px,7vw,80px) 20px", textAlign: "center" }}>
            <h2 style={{ margin: "0 0 14px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,3.6vw,46px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
              {P.ctaTitle as string}
            </h2>
            <p style={{ margin: "0 auto 24px", maxWidth: 480, fontFamily: "var(--font-text)", fontSize: 17, lineHeight: 1.6, color: "var(--text-body)" }}>{P.ctaText as string}</p>
            <Link href={`/${slug}#carte`} style={{ textDecoration: "none" }}>
              <Button variant="primary" size="lg" iconRight={<ArrowRight size={18} />}>
                Voir la carte
              </Button>
            </Link>
          </div>
        </section>
      )}

      <Footer config={config} slug={slug} />
    </>
  );
}
