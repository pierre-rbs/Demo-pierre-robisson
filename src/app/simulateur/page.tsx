import type { Metadata } from "next";
import ForneriaLogo from "@/components/forneria/ForneriaLogo";
import { RoiSimulator } from "@/components/forneria/marketing/RoiSimulator";

export const metadata: Metadata = {
  title: "Simulateur de gains",
  description:
    "Estime en 30 secondes ce que la commande en ligne peut rapporter à ta pizzeria : tes commandes, ton panier moyen, ton résultat.",
  alternates: { canonical: "/simulateur" },
  openGraph: {
    title: "Combien la commande en ligne rapporte à ta pizzeria ?",
    description:
      "Estime en 30 secondes ce que la commande en ligne peut rapporter à ta pizzeria : tes commandes, ton panier moyen, ton résultat.",
    url: "/simulateur",
  },
};

/** Page autonome, ouverte sur mobile en rendez-vous : pas de header ni de
 *  footer marketing, plein écran, gros chiffres. */
export default function SimulateurPage() {
  return (
    <main
      style={{
        background: "var(--cream-100)",
        minHeight: "100dvh",
        padding: "clamp(24px, 5vw, 56px) 20px calc(48px + env(safe-area-inset-bottom))",
      }}
    >
      <div style={{ maxWidth: 720, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "center", color: "var(--ink-900)", marginBottom: 28 }}>
          <ForneriaLogo height={22} />
        </div>
        <h1
          style={{
            margin: "0 0 32px",
            textAlign: "center",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "-0.01em",
            lineHeight: 1.05,
            fontSize: "clamp(26px, 5vw, 40px)",
            color: "var(--ink-900)",
          }}
        >
          Combien ça te rapporte ?
        </h1>
        <RoiSimulator standalone />
      </div>
    </main>
  );
}
