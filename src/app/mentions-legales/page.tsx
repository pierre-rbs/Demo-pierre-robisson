import type { Metadata } from "next";
import { BlogShell } from "@/components/forneria/marketing/BlogShell";
import { HOSTING_PROVIDER, LEGAL_ENTITY, formatSiret, sirenOf } from "@/lib/forneria/legal";

const TITLE = "Mentions légales — Forneria";
const DESCRIPTION = "Éditeur, hébergeur et informations légales du site Forneria.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/mentions-legales" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/mentions-legales" },
};

/**
 * Mentions légales de la plateforme (LCEN, art. 6 III) : éditeur, directeur de
 * la publication, hébergeur. Les données viennent de LEGAL_ENTITY, la même
 * source que l'émetteur des factures d'abonnement.
 */
export default function LegalNoticePage() {
  const h2: React.CSSProperties = { margin: "36px 0 10px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" };
  const p: React.CSSProperties = { margin: "0 0 10px", fontFamily: "var(--font-text)", fontSize: 15.5, lineHeight: 1.7, color: "var(--text-body)" };
  const link: React.CSSProperties = { color: "var(--tomato-600)" };

  return (
    <BlogShell>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "44px 20px 0" }}>
        <h1 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 34, lineHeight: 1.15, color: "var(--ink-900)" }}>
          Mentions légales
        </h1>

        <h2 style={h2}>Éditeur du site</h2>
        <p style={p}>
          Le site {LEGAL_ENTITY.brand} est édité par <strong>{LEGAL_ENTITY.name}</strong>, {LEGAL_ENTITY.form.toLowerCase()} exerçant sous le nom
          commercial {LEGAL_ENTITY.brand}.
        </p>
        <p style={p}>
          SIRET : {formatSiret(LEGAL_ENTITY.siret)} (SIREN {sirenOf(LEGAL_ENTITY.siret)})
          <br />
          Adresse : {LEGAL_ENTITY.address}
          <br />
          Téléphone : <a href={`tel:${LEGAL_ENTITY.phone.replace(/\s/g, "")}`} style={link}>{LEGAL_ENTITY.phone}</a>
          <br />
          E-mail : <a href={`mailto:${LEGAL_ENTITY.email}`} style={link}>{LEGAL_ENTITY.email}</a>
        </p>

        <h2 style={h2}>Directeur de la publication</h2>
        <p style={p}>Pierre Robisson.</p>

        <h2 style={h2}>Hébergement</h2>
        <p style={p}>
          {HOSTING_PROVIDER.name}
          <br />
          {HOSTING_PROVIDER.address}
          <br />
          <a href={HOSTING_PROVIDER.website} style={link} rel="noopener">
            {HOSTING_PROVIDER.website.replace("https://", "")}
          </a>
        </p>

        <h2 style={h2}>Sites des établissements</h2>
        <p style={p}>
          Les sites des restaurants propulsés par {LEGAL_ENTITY.brand} (sous forneria.fr ou sous leur propre nom de domaine) sont édités par
          chaque établissement, responsable de leur contenu, de ses prix et de ses ventes. {LEGAL_ENTITY.brand} en assure la fourniture
          technique.
        </p>

        <h2 style={h2}>Propriété intellectuelle</h2>
        <p style={p}>
          La marque, le logo, les textes et les éléments graphiques du site {LEGAL_ENTITY.brand} sont protégés. Toute reproduction sans
          autorisation écrite préalable est interdite.
        </p>

        <h2 style={h2}>Données personnelles</h2>
        <p style={p}>
          Pour exercer vos droits d&apos;accès, de rectification ou d&apos;effacement sur vos données, écrivez à{" "}
          <a href={`mailto:${LEGAL_ENTITY.email}`} style={link}>{LEGAL_ENTITY.email}</a>. Vous pouvez également adresser une réclamation à la
          CNIL (
          <a href="https://www.cnil.fr" style={link} rel="noopener">
            cnil.fr
          </a>
          ).
        </p>
      </div>
    </BlogShell>
  );
}
