/**
 * Forneria — chrome commun des pages publiques du blog (/blog et
 * /blog/[slug]) : header minimal logo + CTA vers la landing, footer CTA.
 * Server component pur — le contenu des articles doit être dans le HTML
 * initial (c'est tout l'intérêt SEO du blog).
 */
import Link from "next/link";
import ForneriaLogo from "../ForneriaLogo";

export function BlogShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--cream-50)", display: "flex", flexDirection: "column" }}>
      <header style={{ borderBottom: "1px solid var(--border-hair)", background: "var(--surface-card)" }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Link href="/" aria-label="Accueil Forneria" style={{ color: "var(--ink-900)", display: "inline-flex" }}>
            <ForneriaLogo height={22} />
          </Link>
          <nav style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <Link href="/forum" style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)", textDecoration: "none" }}>
              Forum
            </Link>
            <Link href="/forum/emploi" style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)", textDecoration: "none" }}>
              Emploi
            </Link>
            <Link href="/blog" style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)", textDecoration: "none" }}>
              Blog
            </Link>
            <Link
              href="/"
              style={{
                fontFamily: "var(--font-text)",
                fontSize: 14,
                fontWeight: 700,
                color: "var(--cream-50)",
                background: "var(--tomato-500)",
                border: "1px solid var(--tomato-500)",
                borderRadius: "var(--radius-sm)",
                padding: "9px 16px",
                textDecoration: "none",
              }}
            >
              Découvrir Forneria
            </Link>
          </nav>
        </div>
      </header>

      <main style={{ flex: 1 }}>{children}</main>

      <footer style={{ background: "var(--ink-900)", marginTop: 60 }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", padding: "44px 20px", textAlign: "center" }}>
          <p style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--cream-100)", lineHeight: 1.2 }}>
            Ta pizzeria mérite mieux que le téléphone
          </p>
          <p style={{ margin: "10px 0 22px", fontFamily: "var(--font-text)", fontSize: 15, color: "var(--cream-300, #d8d2c7)" }}>
            Commande en ligne, 0 % commission, site inclus — 14 jours d&apos;essai gratuit.
          </p>
          <Link
            href="/"
            style={{
              display: "inline-block",
              fontFamily: "var(--font-text)",
              fontSize: 15,
              fontWeight: 700,
              color: "var(--cream-50)",
              background: "var(--tomato-500)",
              borderRadius: "var(--radius-sm)",
              padding: "13px 26px",
              textDecoration: "none",
            }}
          >
            Créer mon site
          </Link>
          <p style={{ margin: "30px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--stone-400)" }}>
            © {new Date().getFullYear()} Forneria ·{" "}
            <Link href="/mentions-legales" style={{ color: "var(--stone-300)" }}>
              Mentions légales
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
