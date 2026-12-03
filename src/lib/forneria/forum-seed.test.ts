import { describe, expect, it } from "vitest";
import { FORUM_SEED_TOPICS } from "./forum-seed";
import { sanitizeForumHtml } from "./forum-html";

const CATEGORIES = new Set([
  "presentations", "ouvrir-une-pizzeria", "camion-pizza", "pate-farines-empatement", "fours-et-materiel",
  "recettes-et-carte", "formation-et-reconversion", "gestion-et-rentabilite", "reglementation-et-hygiene",
  "commande-en-ligne-et-livraison", "communication-et-clients", "fournisseurs-et-bons-plans", "petites-annonces",
  "la-pause",
]);

describe("sujets de départ du forum", () => {
  it("ont des slugs uniques, courts, et jamais « page »", () => {
    const slugs = FORUM_SEED_TOPICS.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(slug.length).toBeLessThanOrEqual(48);
      expect(slug.startsWith("page")).toBe(false);
    }
  });

  it("visent des rubriques ouvertes (jamais le fil du blog)", () => {
    for (const t of FORUM_SEED_TOPICS) expect(CATEGORIES.has(t.category), t.slug).toBe(true);
  });

  it("ont des titres de 8 à 160 caractères", () => {
    for (const t of FORUM_SEED_TOPICS) {
      expect(t.title.length, t.slug).toBeGreaterThanOrEqual(8);
      expect(t.title.length, t.slug).toBeLessThanOrEqual(160);
    }
  });

  it("passent le sanitizer sans perte de texte (150 mots au moins)", () => {
    for (const t of FORUM_SEED_TOPICS) {
      const clean = sanitizeForumHtml(t.html);
      expect("error" in clean, t.slug).toBe(false);
      if ("error" in clean) continue;
      const words = clean.text.split(/\s+/).filter(Boolean).length;
      expect(words, t.slug).toBeGreaterThanOrEqual(150);
      // Rien d'externe qui aurait été retiré en silence : pas d'image, pas de script.
      expect(t.html).not.toMatch(/<img|<script|<h[1-6]/i);
      // Les liens internes restent sans nofollow, les externes le reçoivent.
      expect(clean.html).not.toMatch(/<a href="\/[^"]*" rel=/);
    }
  });

  it("gardent Forneria hors des rubriques techniques", () => {
    const technical = new Set(["pate-farines-empatement", "fours-et-materiel", "recettes-et-carte"]);
    for (const t of FORUM_SEED_TOPICS) {
      if (technical.has(t.category)) expect(/forneria/i.test(t.html), t.slug).toBe(false);
    }
  });
});
