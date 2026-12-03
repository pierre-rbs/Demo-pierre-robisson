import type { Metadata } from "next";
import Link from "next/link";
import ForneriaLogo from "@/components/forneria/ForneriaLogo";
import { MonSiteForm } from "@/components/forneria/marketing/MonSiteForm";
import { normalizeSource } from "@/lib/forneria/mon-site";

const TITLE = "Ton site prêt en 48 h, et gratuit";
const DESCRIPTION =
  "Ton site à toi, monté sur ta vraie carte, avec la commande en ligne. Tu le reçois par e-mail, tu regardes, tu décides. Sans engagement, rien à signer.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/mon-site" },
  openGraph: { title: `${TITLE}.`, description: DESCRIPTION, url: "/mon-site" },
};

/**
 * forneria.fr/mon-site — la page du QR code au dos du dépliant papier. Hors du
 * groupe (storefront) : une route statique passe avant /[slug], et « mon-site »
 * est dans RESERVED_SLUGS pour qu'aucune pizzeria ne le prenne. On y arrive
 * téléphone en main : une colonne, le formulaire au-dessus de la ligne de
 * flottaison, pas de header ni de footer marketing (comme /simulateur) — deux
 * liens discrets en pied, pour qui veut savoir qui est derrière.
 */
export default async function MonSitePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { utm_source } = await searchParams;
  const source = normalizeSource(Array.isArray(utm_source) ? utm_source[0] : utm_source);

  return (
    <main
      style={{
        minHeight: "100dvh",
        background: "radial-gradient(circle at 82% 8%, var(--cream-50) 0%, var(--cream-100) 46%, var(--cream-200) 100%)",
        padding: "clamp(22px, 6vw, 56px) 20px calc(36px + env(safe-area-inset-bottom))",
      }}
    >
      <div style={{ maxWidth: 480, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "center", color: "var(--ink-900)", marginBottom: "clamp(22px, 5vw, 36px)" }}>
          <ForneriaLogo height={22} />
        </div>

        <p
          style={{
            margin: 0,
            fontFamily: "var(--font-display)",
            textTransform: "uppercase",
            letterSpacing: "0.18em",
            fontSize: 13,
            fontWeight: 500,
            color: "var(--tomato-500)",
          }}
        >
          Sans engagement, rien à signer
        </p>
        <h1
          style={{
            margin: "10px 0 0",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "-0.01em",
            lineHeight: 1.02,
            fontSize: "clamp(34px, 10vw, 52px)",
            color: "var(--ink-900)",
          }}
        >
          Ton site prêt en 48&nbsp;h, et gratuit.
        </h1>
        <p
          style={{
            margin: "14px 0 24px",
            fontFamily: "var(--font-text)",
            fontSize: 17,
            lineHeight: 1.55,
            color: "var(--text-body)",
          }}
        >
          Ton site à toi, monté sur ta vraie carte, avec la commande en ligne. Tu le reçois par e-mail, tu regardes, tu
          décides.
        </p>

        <MonSiteForm source={source} />

        <footer
          style={{
            marginTop: 40,
            display: "flex",
            justifyContent: "center",
            gap: 18,
            fontFamily: "var(--font-text)",
            fontSize: 13,
            color: "var(--text-muted)",
          }}
        >
          <Link href="/" style={{ color: "inherit" }}>
            Découvrir Forneria
          </Link>
          <Link href="/mentions-legales" style={{ color: "inherit" }}>
            Mentions légales
          </Link>
        </footer>
      </div>
    </main>
  );
}
