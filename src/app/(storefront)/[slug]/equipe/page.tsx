import { notFound } from "next/navigation";
import { Mail } from "lucide-react";
import { Badge } from "@/components/forneria/ui";
import { TopBar } from "@/components/forneria/storefront/TopBar";
import { Footer } from "@/components/forneria/storefront/Footer";
import { PageHeader } from "@/components/forneria/storefront/PageHeader";
import { PhotoBox } from "@/components/forneria/storefront/PhotoBox";
import { DisabledPage } from "@/components/forneria/storefront/DisabledPage";
import { getPizzeriaBySlug, getTeam } from "@/lib/forneria/queries";
import { getPage } from "@/lib/forneria/format";

export default async function EquipePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  const P = getPage(config, "equipe") as Record<string, unknown>;
  if (P.enabled === false) return <DisabledPage config={config} slug={slug} active="L'équipe" />;
  const team = await getTeam(config.id);

  return (
    <>
      <TopBar config={config} slug={slug} active="L'équipe" />
      <PageHeader config={config} eyebrow={P.eyebrow as string} title={P.title as string} intro={P.intro as string} cover={config.photos?.equipeHeader} />

      <section style={{ maxWidth: 1120, margin: "0 auto", padding: "clamp(48px,7vw,80px) 20px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,260px),1fr))", gap: "clamp(20px,3vw,28px)" }}>
          {team.map((m) => (
            <div
              key={m.id}
              style={{
                background: "var(--surface-card)",
                border: "1px solid var(--border-hair)",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-sm)",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {m.photo_url ? (
                // Ratio fixe (pas de hauteur figée) : le cadrage est identique sur
                // tous les écrans ; object-position remonté pour garder les visages.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.photo_url} alt={m.name} style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", objectPosition: "center 30%" }} />
              ) : (
                <PhotoBox config={config} k={`team-${m.id}`} radius={0} initial={m.name.charAt(0)} style={{ aspectRatio: "1 / 1" }} />
              )}
              <div style={{ padding: "18px 18px 20px" }}>
                <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.01em", fontSize: 21, color: "var(--ink-900)" }}>
                  {m.name}
                </h3>
                <div style={{ marginTop: 6 }}>
                  <Badge tone="tomato">{m.role}</Badge>
                </div>
                <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-muted)" }}>{m.bio}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {P.showRecruit !== false && (
      <section style={{ background: "var(--ink-900)", color: "var(--cream-100)" }}>
        <div
          style={{
            maxWidth: 1120,
            margin: "0 auto",
            padding: "clamp(48px,7vw,80px) 20px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))",
            gap: "clamp(28px,4vw,56px)",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.18em", fontSize: 13, color: "var(--amber-400)", fontWeight: 500 }}>
              {P.recruitEyebrow as string}
            </div>
            <h2 style={{ margin: "6px 0 14px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,3.4vw,42px)", lineHeight: 1.02 }}>
              {P.recruitTitle as string}
            </h2>
            <p style={{ margin: "0 0 6px", fontFamily: "var(--font-text)", fontSize: 16.5, lineHeight: 1.65, color: "var(--stone-300)" }}>{P.recruitText as string}</p>
            <a
              href={`mailto:${config.email}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                marginTop: 14,
                color: "var(--amber-400)",
                fontFamily: "var(--font-display)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                fontWeight: 600,
                fontSize: 14,
                textDecoration: "none",
              }}
            >
              <Mail size={17} /> {config.email}
            </a>
          </div>
          <PhotoBox config={config} k="teamGroup" radius={16} style={{ height: "clamp(240px,28vw,320px)" }} />
        </div>
      </section>
      )}

      <Footer config={config} slug={slug} />
    </>
  );
}
