import { describe, it, expect } from "vitest";
import { filterSites, type FilterableSite } from "./sites-filter";

const site = (over: Partial<FilterableSite> = {}): FilterableSite => ({
  name: "Bella Napoli",
  slug: "bella-napoli",
  ownerEmail: "pierre@forneria.fr",
  isDemo: true,
  ...over,
});

const SITES: FilterableSite[] = [
  site(),
  site({ name: "Smash Club", slug: "smash-club", ownerEmail: null, isDemo: true }),
  site({ name: "Chez Gino", slug: "chez-gino", ownerEmail: "gino@gmail.com", isDemo: false }),
  site({ name: "L'Artisan Pizzaïolo", slug: "artisan-pizzaiolo", ownerEmail: "contact@artisan.fr", isDemo: false }),
];

describe("filterSites", () => {
  it("sans recherche ni pill, rend tout", () => {
    expect(filterSites(SITES, "", "all")).toEqual(SITES);
  });

  it("le pill démo/client tranche sur isDemo", () => {
    expect(filterSites(SITES, "", "demo").map((s) => s.slug)).toEqual(["bella-napoli", "smash-club"]);
    expect(filterSites(SITES, "", "client").map((s) => s.slug)).toEqual(["chez-gino", "artisan-pizzaiolo"]);
  });

  it("cherche par fragment de nom, insensible à la casse", () => {
    expect(filterSites(SITES, "SMASH", "all").map((s) => s.slug)).toEqual(["smash-club"]);
    expect(filterSites(SITES, "gIno", "all").map((s) => s.slug)).toEqual(["chez-gino"]);
  });

  it("cherche par slug et par email owner", () => {
    expect(filterSites(SITES, "bella-nap", "all").map((s) => s.slug)).toEqual(["bella-napoli"]);
    expect(filterSites(SITES, "@gmail", "all").map((s) => s.slug)).toEqual(["chez-gino"]);
  });

  it("un site sans owner ne matche pas une recherche email et ne casse pas", () => {
    expect(filterSites(SITES, "forneria.fr", "all").map((s) => s.slug)).toEqual(["bella-napoli"]);
  });

  it("combine recherche et pill", () => {
    expect(filterSites(SITES, "pierre", "client")).toEqual([]);
    expect(filterSites(SITES, "pierre", "demo").map((s) => s.slug)).toEqual(["bella-napoli"]);
  });

  it("trim la recherche (espaces = pas de restriction)", () => {
    expect(filterSites(SITES, "   ", "all")).toEqual(SITES);
    expect(filterSites(SITES, "  smash ", "all").map((s) => s.slug)).toEqual(["smash-club"]);
  });
});
