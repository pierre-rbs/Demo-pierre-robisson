import { describe, expect, it } from "vitest";
import { mapsEmbedUrl } from "./format";

describe("mapsEmbedUrl", () => {
  it("encode l'adresse et produit une URL d'embed sans clé", () => {
    const url = mapsEmbedUrl("Marché de Laurens, place de la Mairie");
    expect(url).toBe(
      "https://maps.google.com/maps?q=March%C3%A9%20de%20Laurens%2C%20place%20de%20la%20Mairie&z=15&hl=fr&output=embed"
    );
  });
  it("reste sur maps.google.com avec output=embed (iframe sans clé API)", () => {
    const url = new URL(mapsEmbedUrl("Autignac"));
    expect(url.hostname).toBe("maps.google.com");
    expect(url.searchParams.get("output")).toBe("embed");
    expect(url.searchParams.get("q")).toBe("Autignac");
  });
});
