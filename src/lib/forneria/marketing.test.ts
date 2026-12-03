import { describe, expect, it } from "vitest";
import { CUISINES } from "./cuisines";
import { LANDING_COPY, LANDING_SLUGS, landingJsonLd, landingMetadata } from "./marketing";

describe("LANDING_COPY", () => {
  it("couvre les 5 cuisines avec des champs remplis", () => {
    for (const c of CUISINES) {
      const copy = LANDING_COPY[c];
      expect(copy.heroH1).toHaveLength(2);
      expect(copy.upsellItems).toHaveLength(3);
      expect(copy.kdsOrders).toHaveLength(3);
      expect(copy.stationSlots).toHaveLength(6);
      expect(copy.clientFavorites).toHaveLength(4);
      expect(copy.fallbackTestimonials).toHaveLength(2);
      for (const s of [copy.metaTitle, copy.metaDescription, copy.heroEyebrow, copy.featuresTitle, copy.aboutTitle, copy.aboutQuote, copy.demoSlug, copy.demoName, copy.capacityNote]) {
        expect(s.length).toBeGreaterThan(0);
      }
      expect(copy.simulator.avgTicket).toBeGreaterThan(0);
    }
  });

  it("invariant : l'entrée pizzeria reproduit la landing historique", () => {
    const p = LANDING_COPY.pizzeria;
    expect(p.heroEyebrow).toBe("La plateforme des pizzerias");
    expect(p.heroH1).toEqual(["Au téléphone, personne", "ne vend le tiramisu."]);
    expect(p.upsellBase).toEqual({ label: "2× Regina", price: 25 });
    expect(p.upsellItems.map((i) => i.label)).toEqual(["Burrata crémeuse", "Limonade artisanale", "Tiramisu de la nonna"]);
    expect(p.featuresTitle).toBe("De la vitrine au four");
    expect(p.aboutTitle).toBe("Toi la pâte, moi le code");
    expect(p.finalCtaEyebrow).toBe("Andiamo");
    expect(p.demoSlug).toBe("bella-napoli");
    expect(p.capacityNote).toBe("Capacité : 8 pizzas / 15 min — créneau plein = fermé à la commande.");
    expect(p.aiAssets).toEqual({ before: "/landing/pizza-photo.webp", after: "/landing/pizza-ia.webp" });
    expect(p.simulator).toMatchObject({ avgTicket: 22, daysUnit: "soirs d'ouverture" });
    expect(p.fallbackTestimonials[0]).toMatchObject({ author: "Pascal", pizzeria: "Amore", url: "https://forneria.fr/amore-pizza" });
  });

  it("chaque verticale pointe vers sa démo et son mockup vitrine est cohérent", () => {
    expect(LANDING_COPY.burger.demoSlug).toBe("smash-club");
    expect(LANDING_COPY.tacos.demoSlug).toBe("la-taqueria");
    expect(LANDING_COPY.asiatique.demoSlug).toBe("bao-wok");
    expect(LANDING_COPY.sain.demoSlug).toBe("racines");
    for (const c of CUISINES) {
      const copy = LANDING_COPY[c];
      // Le domaine mocké de la vitrine correspond au slug de la démo.
      expect(copy.vitrine.domain).toBe(`${copy.demoSlug}.fr`);
      expect(copy.vitrine.items).toHaveLength(2);
    }
  });

  it("le prix de base du mockup upsell vaut 2× le best-seller du menu de démo", () => {
    // Prix des best-sellers dans cuisines-content.ts (server-only, non importable ici).
    expect(LANDING_COPY.pizzeria.upsellBase.price).toBe(25); // 2× Regina 12,50
    expect(LANDING_COPY.burger.upsellBase.price).toBe(25); // 2× Classic Smash 12,50
    expect(LANDING_COPY.tacos.upsellBase.price).toBe(19); // 2× Al Pastor 9,50
    expect(LANDING_COPY.asiatique.upsellBase.price).toBe(27); // 2× Pad Thaï 13,50
    expect(LANDING_COPY.sain.upsellBase.price).toBe(29); // 2× Bowl saumon 14,50
  });

  it("le stationCap correspond au créneau « Complet » des slots", () => {
    for (const c of CUISINES) {
      const copy = LANDING_COPY[c];
      expect(Math.max(...copy.stationSlots.map((s) => s.booked))).toBe(copy.stationCap);
    }
  });

  it("seule la home pizzeria a ses visuels IA pour l'instant", () => {
    expect(LANDING_COPY.pizzeria.aiAssets).not.toBeNull();
    expect(LANDING_COPY.burger.aiAssets).toBeNull();
  });
});

describe("landingMetadata / landingJsonLd", () => {
  it("construit title, canonical et OG depuis le slug de la verticale", () => {
    const meta = landingMetadata("sain");
    expect(meta.title).toEqual({ absolute: LANDING_COPY.sain.metaTitle });
    expect(meta.alternates?.canonical).toBe("/healthy");
    expect(meta.openGraph?.url).toBe("/healthy");
  });

  it("le JSON-LD des verticales ne contient que SoftwareApplication (pas de FAQPage dupliquée)", () => {
    const schemas = landingJsonLd("burger", "https://forneria.fr") as { "@type": string; url: string }[];
    expect(schemas.map((s) => s["@type"])).toEqual(["SoftwareApplication"]);
    expect(schemas[0].url).toBe("https://forneria.fr/burger");
  });

  it("LANDING_SLUGS mappe sain vers healthy", () => {
    expect(LANDING_SLUGS.sain).toBe("healthy");
    expect(Object.keys(LANDING_SLUGS)).toHaveLength(4);
  });
});
