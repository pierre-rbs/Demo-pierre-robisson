/**
 * Forneria — le chrome commun de tout /forum : en-tête logo + Forum · Emploi ·
 * Blog + menu de session (îlot client), pied identique à celui du blog. Server
 * component : le contenu des sujets est dans le HTML initial, c'est tout
 * l'intérêt SEO du forum.
 */
import Link from "next/link";
import ForneriaLogo from "../ForneriaLogo";
import { ForumSessionMenu } from "./ForumSessionMenu";

export function ForumShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--cream-50)", color: "var(--ink-700)", display: "flex", flexDirection: "column", fontFamily: "var(--font-text)" }}>
      <header style={{ borderBottom: "1px solid var(--border-hair)", background: "var(--surface-card)" }}>
        <div className="forum-wrap forum-hdr">
          <Link href="/" aria-label="Accueil Forneria" style={{ color: "var(--ink-900)", display: "inline-flex" }}>
            <ForneriaLogo height={22} />
          </Link>
          <nav className="forum-nav" aria-label="Principale">
            <Link href="/forum">Forum</Link>
            <Link href="/forum/emploi">Emploi</Link>
            <Link href="/blog">Blog</Link>
          </nav>
          <ForumSessionMenu />
        </div>
      </header>

      <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>{children}</main>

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
            </Link>{" "}
            ·{" "}
            <Link href="/forum/charte" style={{ color: "var(--stone-300)" }}>
              Charte du forum
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
