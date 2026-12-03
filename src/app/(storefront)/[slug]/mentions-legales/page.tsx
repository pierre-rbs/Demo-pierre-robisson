import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/forneria/storefront/TopBar";
import { Footer } from "@/components/forneria/storefront/Footer";
import { getPizzeriaBySlug } from "@/lib/forneria/queries";
import { HOSTING_PROVIDER, LEGAL_ENTITY, formatSiret, sirenOf } from "@/lib/forneria/legal";
import { platformBaseUrl } from "@/lib/forneria/public-url";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) return { title: "Introuvable" };
  // Page obligatoire mais sans intérêt de recherche, et au texte presque
  // identique d'une vitrine à l'autre : lisible par tous, pas indexée.
  return { title: `Mentions légales — ${config.name}`, robots: { index: false, follow: !config.isDemo } };
}

/**
 * Mentions légales d'une vitrine (LCEN, art. 6 III). L'éditeur est la
 * pizzeria, qui encaisse sur son propre compte Stancer ; Forneria n'en est que
 * le prestataire technique. Rien n'est inventé : un champ vide dans les
 * réglages est une ligne absente ici, et le dashboard prévient le patron.
 * Sur un domaine perso, le middleware sert `domaine.fr/mentions-legales`.
 */
export default async function StorefrontLegalNoticePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();

  const legalName = config.legalName.trim();
  const siret = config.siret.trim();
  const vatNumber = config.vatNumber.trim();
  const address = config.address.trim();
  const phone = config.phone.trim();
  const email = config.email.trim();
  const editor = legalName || config.name;

  const h2: React.CSSProperties = { margin: "36px 0 10px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 20, lineHeight: 1.2, color: "var(--ink-900)" };
  const p: React.CSSProperties = { margin: "0 0 10px", fontFamily: "var(--font-text)", fontSize: 15.5, lineHeight: 1.7, color: "var(--text-body)" };
  const link: React.CSSProperties = { color: "var(--tomato-600)" };

  // Une ligne par information connue, séparées par des retours à la ligne.
  const editorLines: React.ReactNode[] = [];
  if (siret) editorLines.push(<>SIRET : {formatSiret(siret)}{siret.replace(/\D/g, "").length === 14 && ` (SIREN ${sirenOf(siret)})`}</>);
  if (vatNumber) editorLines.push(<>TVA intracommunautaire : {vatNumber}</>);
  if (address) editorLines.push(<>Adresse : {address}</>);
  if (phone)
    editorLines.push(
      <>
        Téléphone : <a href={`tel:${phone.replace(/\s/g, "")}`} style={link}>{phone}</a>
      </>,
    );
  if (email)
    editorLines.push(
      <>
        E-mail : <a href={`mailto:${email}`} style={link}>{email}</a>
      </>,
    );

  return (
    <>
      <TopBar config={config} slug={slug} active={null} />
      <section style={{ maxWidth: 760, margin: "0 auto", padding: "clamp(44px,7vw,72px) 20px" }}>
        <h1 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(30px,4vw,42px)", lineHeight: 1.05, color: "var(--ink-900)" }}>
          Mentions légales
        </h1>

        <h2 style={h2}>Éditeur du site</h2>
        <p style={p}>
          {legalName ? (
            <>
              Ce site est édité par <strong>{legalName}</strong>
              {legalName !== config.name && <>, sous le nom commercial {config.name}</>}.
            </>
          ) : (
            <>
              Ce site est édité par l&apos;établissement <strong>{config.name}</strong>.
            </>
          )}
        </p>
        {editorLines.length > 0 && (
          <p style={p}>
            {editorLines.map((line, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {line}
              </span>
            ))}
          </p>
        )}

        <h2 style={h2}>Directeur de la publication</h2>
        <p style={p}>Le représentant légal de {editor}.</p>

        <h2 style={h2}>Réalisation technique</h2>
        <p style={p}>
          Site fourni par {LEGAL_ENTITY.brand} ({LEGAL_ENTITY.name}), SIRET {formatSiret(LEGAL_ENTITY.siret)}, {LEGAL_ENTITY.address}.
          <br />
          E-mail : <a href={`mailto:${LEGAL_ENTITY.email}`} style={link}>{LEGAL_ENTITY.email}</a>
          <br />
          {/* Lien absolu : la vitrine peut vivre sur un domaine perso. */}
          <a href={`${platformBaseUrl()}/mentions-legales`} style={link} rel="noopener">
            Mentions légales de {LEGAL_ENTITY.brand}
          </a>
        </p>
        <p style={p}>
          {editor} reste seul responsable du contenu du site, de ses prix et de ses ventes. Les paiements en ligne, quand ils sont
          proposés, sont encaissés directement sur son compte, jamais par {LEGAL_ENTITY.brand}.
        </p>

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

        <h2 style={h2}>Données personnelles</h2>
        <p style={p}>
          Les informations saisies pour une commande ou une réservation servent à la traiter. {editor} en est responsable,{" "}
          {LEGAL_ENTITY.brand} les héberge pour son compte. Pour exercer vos droits d&apos;accès, de rectification ou d&apos;effacement, contactez l&apos;établissement
          {email ? (
            <>
              {" "}à <a href={`mailto:${email}`} style={link}>{email}</a>
            </>
          ) : phone ? (
            <> au {phone}</>
          ) : null}
          . Vous pouvez également adresser une réclamation à la CNIL (
          <a href="https://www.cnil.fr" style={link} rel="noopener">
            cnil.fr
          </a>
          ).
        </p>
      </section>
      <Footer config={config} slug={slug} />
    </>
  );
}
