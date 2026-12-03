import type { Metadata } from "next";
import { PizzeriaLanding } from "@/components/forneria/marketing/PizzeriaLanding";
import { SALES_DESCRIPTION, SALES_FAQ } from "@/lib/forneria/sales-page";
import { getPublishedTestimonials } from "@/lib/forneria/testimonials";
import { listLatestPublishedPosts } from "@/lib/forneria/blog";

const DESCRIPTION = SALES_DESCRIPTION;

export const metadata: Metadata = {
  title: "Développe les ventes de ta pizzeria — Essai gratuit Forneria",
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: "Développe les ventes de ta pizzeria — Essai gratuit Forneria",
    description: DESCRIPTION,
    url: "/",
  },
};

// JSON-LD rendus côté serveur (Landing est un client component). Pas
// d'aggregateRating ni de review : rien d'inventé, la valeur est sémantique.
function jsonLd() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100";
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Forneria",
      url: site,
      logo: `${site}/Forneria_logo.svg`,
      founder: { "@type": "Person", name: "Pierre Robisson" },
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Forneria",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: site,
      description:
        "Commande en ligne, click & collect, paiement, réservation de table et site internet pour pizzeria — sans commission sur les commandes.",
      offers: {
        "@type": "Offer",
        price: "79.00",
        priceCurrency: "EUR",
        description: "Abonnement mensuel unique, sans engagement, 14 jours d'essai gratuit.",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: SALES_FAQ.map(({ q, a }) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    },
  ];
}

// Lecture en service role (pas de cookies) : la page reste statique, revalidée
// toutes les heures et invalidée par updateProspect quand un témoignage change.
export const revalidate = 3600;

export default async function HomePage() {
  const [testimonials, posts] = await Promise.all([getPublishedTestimonials(), listLatestPublishedPosts(3)]);
  return (
    <>
      {jsonLd().map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <PizzeriaLanding testimonials={testimonials} posts={posts} />
    </>
  );
}
