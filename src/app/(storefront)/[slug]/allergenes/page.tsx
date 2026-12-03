import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Beef, Euro, TriangleAlert } from "lucide-react";
import { TopBar } from "@/components/forneria/storefront/TopBar";
import { Footer } from "@/components/forneria/storefront/Footer";
import { PageHeader } from "@/components/forneria/storefront/PageHeader";
import { AllergenMatrix, type AllergenMatrixGroup } from "@/components/forneria/storefront/AllergenMatrix";
import { getMenu, getPizzeriaBySlug } from "@/lib/forneria/queries";
import { allergenNoticeText, meatOriginLines, priceNotice } from "@/lib/forneria/allergens";
import { menuTypes, typeLabel } from "@/lib/forneria/cuisines";
import { storefrontVisibleItems } from "@/lib/forneria/menu-special";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) return { title: "Introuvable" };
  // Indexable, contrairement aux mentions légales : son contenu est propre à
  // chaque restaurant, et « sans gluten + ville » est une vraie recherche.
  return {
    title: `Allergènes & informations — ${config.name}`,
    description: `Les 14 allergènes de chaque plat de ${config.name}, l'origine des viandes et les mentions de prix.`,
  };
}

function InfoCard({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: 22 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <span style={{ display: "inline-flex", width: 36, height: 36, borderRadius: "var(--radius-pill)", background: "var(--tomato-50)", color: "var(--tomato-600)", alignItems: "center", justifyContent: "center" }}>
          {icon}
        </span>
        <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 16, color: "var(--ink-900)" }}>{label}</h2>
      </div>
      {children}
    </div>
  );
}

/**
 * « Allergènes & informations » : ce que la loi demande à une carte en ligne,
 * réuni sur une page — la mention des prix, l'origine des viandes, la mention
 * traces, puis le tableau des 14 allergènes plat par plat (règlement INCO
 * 1169/2011). Un plat que le pizzaiolo n'a pas relu ne montre rien de deviné.
 * Sur un domaine perso, le middleware sert `domaine.fr/allergenes`.
 */
export default async function StorefrontAllergensPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  const menu = await getMenu(config.id);
  const visible = storefrontVisibleItems(menu, new Date(), config.timezone);
  const groups: AllergenMatrixGroup[] = menuTypes(config.cuisine)
    .map((t) => ({ label: t.label, items: visible.filter((m) => m.type === t.value) }))
    .filter((g) => g.items.length > 0);
  // Les suppléments s'ajoutent aux plats : leurs allergènes comptent autant.
  const supplements = menu.filter((m) => m.type === "supplement" && m.dispo !== false);
  if (supplements.length) groups.push({ label: typeLabel("supplement", config.cuisine), items: supplements });
  const meats = meatOriginLines(config.meatOrigins);

  const p: React.CSSProperties = { margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.6, color: "var(--text-body)" };
  const link: React.CSSProperties = { color: "var(--tomato-600)", fontWeight: 600, textDecoration: "none" };

  return (
    <>
      <TopBar config={config} slug={slug} active={null} />
      <PageHeader
        config={config}
        eyebrow="Bon à savoir"
        title="Allergènes & informations"
        intro="Les 14 allergènes de chaque plat, l'origine de nos viandes et nos prix : tout ce qu'une carte doit dire, dit clairement."
      />

      <section style={{ maxWidth: "var(--page-max)", margin: "0 auto", padding: "clamp(40px,6vw,64px) var(--page-pad-x) 0" }}>
        <p style={{ ...p, maxWidth: 720, marginBottom: 28 }}>
          Conformément au règlement (UE) n° 1169/2011, voici les allergènes présents dans nos plats. Pour toute allergie, dis-le nous au moment de la commande — par la note de ta commande en ligne
          {config.phone.trim() && (
            <>
              {" "}ou au{" "}
              <a href={`tel:${config.phone.replace(/\s/g, "")}`} style={link}>
                {config.phone}
              </a>
            </>
          )}
          .
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))", gap: "clamp(16px,2.5vw,24px)", alignItems: "start" }}>
          <InfoCard icon={<Euro size={18} />} label="Prix">
            <p style={p}>{priceNotice(config)}.</p>
          </InfoCard>
          <InfoCard icon={<Beef size={18} />} label="Origine des viandes">
            {meats.length > 0 ? (
              <p style={p}>
                {meats.map((m, i) => (
                  <span key={m.key}>
                    {i > 0 && <br />}
                    <strong style={{ fontWeight: 600, color: "var(--ink-900)" }}>{m.label}</strong> : {m.origin}
                  </span>
                ))}
              </p>
            ) : (
              <p style={{ ...p, color: "var(--text-muted)" }}>Renseignée sur demande, au comptoir ou par téléphone.</p>
            )}
          </InfoCard>
          <InfoCard icon={<TriangleAlert size={18} />} label="Traces">
            <p style={p}>{allergenNoticeText(config)}</p>
          </InfoCard>
        </div>
      </section>

      <section style={{ maxWidth: "var(--page-max)", margin: "0 auto", padding: "clamp(40px,6vw,64px) var(--page-pad-x) clamp(48px,7vw,80px)" }}>
        <h2 style={{ margin: "0 0 16px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.02em", fontSize: "clamp(22px,2.6vw,28px)", lineHeight: 1.1, color: "var(--ink-900)" }}>
          Les 14 allergènes, plat par plat
        </h2>
        {groups.length > 0 ? (
          <>
            <AllergenMatrix groups={groups} />
            {/* Sur mobile, le tableau défile : on le dit, la colonne des plats reste collée. */}
            <p className="forn-allergen-hint" style={{ margin: "10px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-subtle)" }}>
              Fais glisser le tableau pour voir toutes les colonnes →
            </p>
            <style>{`.forn-allergen-hint{display:none} @media (max-width: 800px){ .forn-allergen-hint{display:block} }`}</style>
          </>
        ) : (
          <p style={{ ...p, color: "var(--text-muted)" }}>La carte arrive — reviens bientôt.</p>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginTop: 28, fontFamily: "var(--font-text)", fontSize: 14.5 }}>
          <Link href={`/${slug}#carte`} style={link}>
            ← Retour à la carte
          </Link>
          <Link href={`/${slug}/mentions-legales`} style={{ ...link, color: "var(--text-muted)", fontWeight: 500 }}>
            Mentions légales
          </Link>
        </div>
      </section>
      <Footer config={config} slug={slug} />
    </>
  );
}
