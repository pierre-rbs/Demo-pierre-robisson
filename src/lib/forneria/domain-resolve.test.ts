import { describe, expect, it } from "vitest";
import { storefrontPath } from "./domain-resolve";

describe("storefrontPath (domaine perso → vitrine)", () => {
  it("préfixe par le slug un chemin propre", () => {
    expect(storefrontPath("/", "la-planque")).toBe("/la-planque");
    expect(storefrontPath("/mentions-legales", "la-planque")).toBe("/la-planque/mentions-legales");
    expect(storefrontPath("/sitemap.xml", "la-planque")).toBe("/la-planque/sitemap.xml");
  });

  it("ne double pas le slug des liens de la vitrine, écrits /{slug}/…", () => {
    expect(storefrontPath("/la-planque", "la-planque")).toBe("/la-planque");
    expect(storefrontPath("/la-planque/mentions-legales", "la-planque")).toBe("/la-planque/mentions-legales");
  });

  it("ne confond pas un slug avec le début d'un autre segment", () => {
    expect(storefrontPath("/la-planque-2/infos", "la-planque")).toBe("/la-planque/la-planque-2/infos");
  });
});
