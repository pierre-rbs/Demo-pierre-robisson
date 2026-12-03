import { describe, expect, it } from "vitest";
import { findPlatformSupplementForName, normalizeSupplementName, pickSupplementVisual, type PlatformSupplement } from "./platform-supplements";

const sup = (id: string, name: string): PlatformSupplement => ({
  id,
  name,
  sortOrder: 0,
  imageUrl: `https://cdn/x/${id}.jpg`,
  focusX: 50,
  focusY: 50,
  hasSource: true,
  images: [],
});

describe("normalizeSupplementName", () => {
  it("ignore casse, accents, ponctuation, prix et mots « supplément »/« extra »", () => {
    expect(normalizeSupplementName("Supplément burrata +2€")).toBe("burrata");
    expect(normalizeSupplementName("SUPPL. Burrata")).toBe("burrata");
    expect(normalizeSupplementName("Extra œuf +1,50 €")).toBe("oeuf");
    expect(normalizeSupplementName("Œuf")).toBe("oeuf");
    expect(normalizeSupplementName("Burrata")).toBe("burrata");
  });

  it("garde les déclinaisons distinctes", () => {
    expect(normalizeSupplementName("Burrata fumée")).not.toBe(normalizeSupplementName("Burrata"));
    expect(normalizeSupplementName("Jambon cru")).not.toBe(normalizeSupplementName("Jambon blanc"));
  });
});

describe("findPlatformSupplementForName", () => {
  const catalog = [sup("burrata", "Burrata"), sup("oeuf", "Œuf"), sup("jambon-cru", "Jambon cru")];

  it("matche au prix et au préfixe près", () => {
    expect(findPlatformSupplementForName("Supplément burrata +2€", catalog)?.id).toBe("burrata");
    expect(findPlatformSupplementForName("extra oeuf 1,50€", catalog)?.id).toBe("oeuf");
    expect(findPlatformSupplementForName("jambon CRU", catalog)?.id).toBe("jambon-cru");
  });

  it("ne matche jamais une déclinaison différente ni un nom vide", () => {
    expect(findPlatformSupplementForName("Burrata fumée", catalog)).toBeNull();
    expect(findPlatformSupplementForName("Supplément +2€", catalog)).toBeNull();
  });
});

describe("pickSupplementVisual", () => {
  it("préfère la variante IA du style demandé, avec repli sur l'autre style", () => {
    const s: PlatformSupplement = {
      ...sup("burrata", "Burrata"),
      images: [
        { style: "top-down", status: "done", url: "https://cdn/ai/td.png", error: null },
        { style: "side-bokeh", status: "processing", url: null, error: null },
      ],
    };
    expect(pickSupplementVisual(s, "top-down")).toEqual({ url: "https://cdn/ai/td.png", style: "top-down" });
    expect(pickSupplementVisual(s, "side-bokeh")).toEqual({ url: "https://cdn/ai/td.png", style: "top-down" });
  });

  it("retombe sur la photo brute quand aucune variante n'est prête (style null)", () => {
    const s = sup("oeuf", "Œuf");
    expect(pickSupplementVisual(s, "top-down")).toEqual({ url: "https://cdn/x/oeuf.jpg", style: null });
  });
});
