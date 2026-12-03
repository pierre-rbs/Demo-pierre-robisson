import { describe, expect, it, beforeEach } from "vitest";
import {
  buildTestimonials,
  cityFromAddress,
  type TestimonialPizzeriaRow,
  type TestimonialProspectRow,
} from "./testimonials";

const row = (over: Partial<TestimonialProspectRow> = {}): TestimonialProspectRow => ({
  name: "La Braise",
  city: "Bordeaux",
  pizzeria_id: null,
  testimonial_metric: "+ 1 900 €",
  testimonial_metric_label: "de chiffre d'affaires par mois",
  testimonial_quote: "En ligne, les clients ajoutent le tiramisu tout seuls.",
  testimonial_author: "Thomas",
  testimonial_url: null,
  testimonial_logo_url: null,
  ...over,
});

const pz = (over: Partial<TestimonialPizzeriaRow> = {}): TestimonialPizzeriaRow => ({
  id: "pz-1",
  slug: "la-braise",
  custom_domain: null,
  domain_status: null,
  published: true,
  name: "La Braise",
  address: "12 rue des Fours, 33000 Bordeaux",
  logo_url: null,
  ...over,
});

describe("buildTestimonials", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_ROOT_DOMAIN = "forneria.fr";
  });

  it("mappe une carte complète", () => {
    const [t] = buildTestimonials([row()], []);
    expect(t).toEqual({
      metric: "+ 1 900 €",
      metricLabel: "de chiffre d'affaires par mois",
      quote: "En ligne, les clients ajoutent le tiramisu tout seuls.",
      author: "Thomas",
      pizzeria: "La Braise",
      city: "Bordeaux",
      url: null,
      logo: null,
    });
  });

  it("ignore les cartes activées mais incomplètes (métrique ou citation manquante)", () => {
    expect(buildTestimonials([row({ testimonial_metric: null })], [])).toEqual([]);
    expect(buildTestimonials([row({ testimonial_quote: "  " })], [])).toEqual([]);
  });

  it("l'URL saisie prime sur le site démo lié", () => {
    const [t] = buildTestimonials([row({ testimonial_url: "https://labraise.fr", pizzeria_id: "pz-1" })], [pz()]);
    expect(t.url).toBe("https://labraise.fr");
  });

  it("sans URL saisie, replie sur le site démo lié publié", () => {
    const [t] = buildTestimonials([row({ pizzeria_id: "pz-1" })], [pz()]);
    expect(t.url).toBe("https://forneria.fr/la-braise");
  });

  it("pas de lien vers un site démo fermé", () => {
    const [t] = buildTestimonials([row({ pizzeria_id: "pz-1" })], [pz({ published: false })]);
    expect(t.url).toBeNull();
  });

  it("le site lié fait foi sur le nom, la ville et le logo", () => {
    const [t] = buildTestimonials(
      [row({ pizzeria_id: "pz-1" })],
      [pz({ name: "Smash Burger de l'Adour", address: "10 Bis Rue Pierre Mendès France, 40800 Aire-sur-l'Adour", logo_url: "https://cdn/logo.png" })],
    );
    expect(t.pizzeria).toBe("Smash Burger de l'Adour");
    expect(t.city).toBe("Aire-sur-l'Adour");
    expect(t.logo).toBe("https://cdn/logo.png");
  });

  it("site lié sans logo : pas de repli sur le logo saisi à la main", () => {
    const [t] = buildTestimonials(
      [row({ pizzeria_id: "pz-1", testimonial_logo_url: "https://cdn/pascal.png" })],
      [pz({ logo_url: null })],
    );
    expect(t.logo).toBeNull();
  });

  it("sans site lié, le logo saisi à la main s'affiche", () => {
    const [t] = buildTestimonials([row({ testimonial_logo_url: "https://cdn/pascal.png" })], []);
    expect(t.logo).toBe("https://cdn/pascal.png");
  });

  it("sans site lié, la carte CRM fournit nom et ville", () => {
    const [t] = buildTestimonials([row()], [pz()]);
    expect(t.pizzeria).toBe("La Braise");
    expect(t.city).toBe("Bordeaux");
  });

  it("site lié sans ville exploitable : la ville de la carte reprend la main", () => {
    const [t] = buildTestimonials([row({ pizzeria_id: "pz-1" })], [pz({ address: "" })]);
    expect(t.city).toBe("Bordeaux");
  });

  it("auteur et libellé optionnels", () => {
    const [t] = buildTestimonials([row({ testimonial_author: " ", testimonial_metric_label: null })], []);
    expect(t.author).toBeNull();
    expect(t.metricLabel).toBe("");
  });
});

describe("cityFromAddress", () => {
  it("prend le segment qui suit le code postal", () => {
    expect(cityFromAddress("10 Bis Rue Pierre Mendès France, 40800 Aire-sur-l'Adour")).toBe("Aire-sur-l'Adour");
    expect(cityFromAddress("24 rue d'Alsace, 83120 Sainte-Maxime, France")).toBe("Sainte-Maxime");
  });

  it("à défaut de code postal, le dernier segment", () => {
    expect(cityFromAddress("5 rue de la Platière, Lyon")).toBe("Lyon");
  });

  it("sans virgule ni adresse, rien à en tirer", () => {
    expect(cityFromAddress("12 rue du Four")).toBeNull();
    expect(cityFromAddress("")).toBeNull();
    expect(cityFromAddress(null)).toBeNull();
  });
});
