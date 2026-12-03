import type { Metadata } from "next";
import Link from "next/link";
import { forumPath } from "@/lib/forneria/forum-content";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/forneria/forum-seo";
import { Breadcrumbs } from "@/components/forneria/forum/Breadcrumbs";

/**
 * Forneria — la charte du comptoir. Page statique et indexable : c'est
 * aussi elle que lit un pizzaiolo avant de décider s'il pose sa question.
 */
const TITLE = "La charte du comptoir";
const DESCRIPTION =
  "Les règles du forum des pizzaiolos Forneria : on parle métier, on se respecte, pas de pub déguisée, une question par sujet, modération a posteriori.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/forum/charte" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/forum/charte" },
};

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";

const h2: React.CSSProperties = {
  margin: "34px 0 10px",
  fontFamily: "var(--font-display)",
  fontWeight: 600,
  fontSize: 20,
  lineHeight: 1.2,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  color: "var(--ink-900)",
};
const p: React.CSSProperties = { margin: "0 0 14px", fontSize: 16.5, lineHeight: 1.7, color: "var(--ink-700)" };

export default function ForumCharterPage() {
  const jsonLd = breadcrumbJsonLd(SITE_URL, [
    { name: "Forum", path: forumPath() },
    { name: TITLE, path: "/forum/charte" },
  ]);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
      <div className="forum-wrap forum-wrap--narrow" style={{ paddingTop: 28, maxWidth: 760 }}>
        <Breadcrumbs items={[{ name: "Forum", href: forumPath() }, { name: TITLE }]} />
        <p className="forum-eyebrow forum-eyebrow--accent">Le forum des pizzaiolos</p>
        <h1 className="forum-h1" style={{ fontSize: "clamp(30px, 4vw, 44px)" }}>{TITLE}</h1>
        <p className="forum-lead" style={{ marginBottom: 8 }}>
          Le comptoir, c&apos;est l&apos;endroit où les pizzaiolos de France se parlent entre eux : ceux qui ouvrent, ceux qui tournent depuis vingt ans, ceux qui roulent en camion. Quelques règles pour qu&apos;on y reste bien. Elles tiennent en une page, et on les applique.
        </p>

        <h2 style={h2}>On parle métier, on se respecte</h2>
        <p style={p}>
          On peut ne pas être d&apos;accord sur la farine, le four ou le prix de la Margherita — c&apos;est même pour ça qu&apos;on est là. On ne s&apos;attaque pas à la personne. Pas d&apos;insulte, pas de mépris pour celui qui débute ni pour celui qui fait autrement. Un pizzaiolo qui pose une question naïve a plus de courage que celui qui se moque.
        </p>

        <h2 style={h2}>Pas de pub déguisée, pas de démarchage</h2>
        <p style={p}>
          Un fournisseur, un moulin, un vendeur de fours a toute sa place ici — à condition de se présenter comme tel, dans son pseudo ou dans sa signature. Un « retour d&apos;expérience » qui vend un produit sans le dire, un message privé à chaque nouveau membre pour lui proposer ses services : c&apos;est dehors. Forneria s&apos;applique la règle : nos messages portent le badge « Équipe Forneria ».
        </p>

        <h2 style={h2}>Une question, un sujet</h2>
        <p style={p}>
          Avant d&apos;ouvrir un sujet, cherche : si la question a déjà été posée, réponds dans le fil existant plutôt que d&apos;en ouvrir un nouveau, c&apos;est là que le prochain la trouvera. Un titre qui dit la question (« Four électrique ou gaz pour 80 pizzas par soir ? »), pas « Besoin d&apos;aide ». Et dans le message, ce que tu as déjà essayé : on te répondra plus juste.
        </p>

        <h2 style={h2}>Dis d&apos;où tu tiens ce que tu avances</h2>
        <p style={p}>
          « Chez moi, avec une T00 W300 à 62 % » vaut mieux que « il faut faire comme ça ». Quand tu cites un chiffre, une norme, un texte de loi, donne la source. Le forum est lu par des gens qui vont appliquer ce qu&apos;ils y lisent dans leur cuisine, avec leur argent.
        </p>

        <h2 style={h2}>Les annonces ont leur place</h2>
        <p style={p}>
          Un four à vendre, un pétrin à donner, un fonds de commerce, un pizzaiolo à embaucher ou une place à prendre : c&apos;est dans{" "}
          <Link href="/forum/petites-annonces" className="forum-link">
            Petites annonces
          </Link>{" "}
          ou dans{" "}
          <Link href="/forum/emploi" className="forum-link">
            Emploi
          </Link>
          , pas dans les fils de discussion. Une annonce dans « Pâte, farines &amp; empâtement » sera déplacée ou retirée.
        </p>

        <h2 style={h2}>La modération vient après, pas avant</h2>
        <p style={p}>
          Rien n&apos;est relu avant publication : ton message part tout de suite. En contrepartie, chaque message a un bouton « Signaler » — sers-t&apos;en quand quelque chose ne va pas, on regarde à chaque signalement. Un message hors charte est masqué ; un compte qui insiste ne peut plus publier. On ne discute pas la modération en public : écris-nous.
        </p>

        <h2 style={h2}>Tes données</h2>
        <p style={p}>
          Ce qui se dit au comptoir est public et indexé : ne donne pas de numéro de téléphone, d&apos;adresse ou de nom de client dans un message. Les notifications par email (réponses aux sujets que tu suis) se coupent en un clic depuis chaque email ou depuis ton profil. Sur la section Emploi, les CV envoyés aux pizzerias sont effacés de nos serveurs après 90 jours. Pour tout le reste — une correction, une suppression, une question —{" "}
          <a href="mailto:pierre@forneria.fr" className="forum-link">
            pierre@forneria.fr
          </a>
          , et c&apos;est Pierre qui répond.
        </p>

        <div className="forum-nudge" style={{ marginTop: 36, justifyContent: "space-between" }}>
          <p style={{ margin: 0, fontSize: 15, color: "var(--ink-700)", flex: 1, minWidth: 240 }}>
            C&apos;est tout. Le reste, c&apos;est du bon sens de comptoir.
          </p>
          <Link href="/forum" className="forum-btn forum-btn--primary">
            Retour au forum
          </Link>
        </div>
      </div>
    </>
  );
}
