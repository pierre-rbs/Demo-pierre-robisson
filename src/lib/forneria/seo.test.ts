import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "./defaults";
import { buildSitemapEntries, sitemapXml, tenantSitemapUrls, type SitemapPizzeriaRow } from "./seo";
import type { PizzeriaConfig } from "./types";

const NOW = new Date("2026-08-03T12:00:00Z");

const pz = (over: Partial<SitemapPizzeriaRow> = {}): SitemapPizzeriaRow => ({
  slug: "la-braise",
  custom_domain: null,
  domain_status: null,
  ...over,
});

const config = (over: Partial<PizzeriaConfig> = {}): PizzeriaConfig => ({
  ...DEFAULT_CONFIG,
  id: "pz-1",
  slug: "la-braise",
  ...over,
});

const PLATFORM_URLS = [
  "https://forneria.fr",
  "https://forneria.fr/burger",
  "https://forneria.fr/tacos",
  "https://forneria.fr/asiatique",
  "https://forneria.fr/healthy",
  "https://forneria.fr/simulateur",
];

describe("buildSitemapEntries", () => {
  it("liste landing, verticales, simulateur puis les vitrines publiées", () => {
    const entries = buildSitemapEntries("https://forneria.fr", [pz()], NOW);
    expect(entries.map((e) => e.url)).toEqual([...PLATFORM_URLS, "https://forneria.fr/la-braise"]);
    expect(entries[0].priority).toBe(1);
    expect(entries[1].priority).toBe(0.8);
  });

  it("exclut les vitrines à domaine perso actif (doublon de leur domaine)", () => {
    const entries = buildSitemapEntries(
      "https://forneria.fr",
      [pz({ custom_domain: "labraise.fr", domain_status: "active" }), pz({ slug: "peppino", custom_domain: "peppino.fr", domain_status: "pending" })],
      NOW,
    );
    expect(entries.map((e) => e.url)).toEqual([...PLATFORM_URLS, "https://forneria.fr/peppino"]);
  });

  it("tolère un slash final sur SITE_URL", () => {
    const entries = buildSitemapEntries("https://forneria.fr/", [], NOW);
    expect(entries.map((e) => e.url)).toEqual(PLATFORM_URLS);
  });
});

describe("tenantSitemapUrls", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_ROOT_DOMAIN = "forneria.fr";
  });

  it("accueil + commande + pages activées, sans les ancres", () => {
    const urls = tenantSitemapUrls(config({ hasNews: true }));
    expect(urls).toContain("https://forneria.fr/la-braise");
    expect(urls).toContain("https://forneria.fr/la-braise/commande");
    expect(urls).toContain("https://forneria.fr/la-braise/allergenes");
    expect(urls).toContain("https://forneria.fr/la-braise/actualites");
    expect(urls.some((u) => u.includes("#"))).toBe(false);
  });

  it("domaine perso actif : URLs sur le domaine, sans préfixe slug", () => {
    const urls = tenantSitemapUrls(config({ customDomain: "labraise.fr", domainStatus: "active" }));
    expect(urls[0]).toBe("https://labraise.fr");
    expect(urls).toContain("https://labraise.fr/commande");
    expect(urls).toContain("https://labraise.fr/allergenes");
  });

  it("les pages désactivées disparaissent", () => {
    const urls = tenantSitemapUrls(config({ hasNews: false, reservation: { ...DEFAULT_CONFIG.reservation, enabled: false } }));
    expect(urls.some((u) => u.endsWith("/actualites"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/reserver"))).toBe(false);
  });
});

describe("sitemapXml", () => {
  it("émet un urlset valide", () => {
    const xml = sitemapXml(["https://labraise.fr", "https://labraise.fr/commande"]);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<url><loc>https://labraise.fr/commande</loc></url>");
  });
});
