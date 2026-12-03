import { describe, expect, it } from "vitest";
import { findPlatformDrinkForName, normalizeDrinkName, pickDrinkVariant, type PlatformDrink, type PlatformDrinkImage } from "./platform-drinks";

const img = (style: string, status: PlatformDrinkImage["status"], url: string | null = `https://cdn/x/${style}.png`): PlatformDrinkImage => ({
  style,
  status,
  url: status === "done" ? url : null,
  error: null,
});

const drink = (images: PlatformDrinkImage[]): PlatformDrink => ({
  id: "d1",
  name: "Coca-Cola 33 cl",
  sortOrder: 0,
  hasSource: true,
  images,
});

describe("pickDrinkVariant", () => {
  it("préfère la variante done du style demandé", () => {
    const d = drink([img("top-down", "done"), img("side-bokeh", "done")]);
    expect(pickDrinkVariant(d, "side-bokeh")?.style).toBe("side-bokeh");
    expect(pickDrinkVariant(d, "top-down")?.style).toBe("top-down");
  });

  it("retombe sur l'autre style quand le préféré n'est pas prêt", () => {
    const d = drink([img("top-down", "processing"), img("side-bokeh", "done")]);
    expect(pickDrinkVariant(d, "top-down")?.style).toBe("side-bokeh");
  });

  it("ignore une variante done sans url (donnée incohérente)", () => {
    const d = drink([img("top-down", "done", null), img("side-bokeh", "done")]);
    expect(pickDrinkVariant(d, "top-down")?.style).toBe("side-bokeh");
  });

  it("null quand aucune variante n'est prête", () => {
    const d = drink([img("top-down", "pending"), img("side-bokeh", "failed")]);
    expect(pickDrinkVariant(d, "top-down")).toBeNull();
  });

  it("null pour une boisson sans images", () => {
    expect(pickDrinkVariant(drink([]), "top-down")).toBeNull();
  });
});

describe("normalizeDrinkName", () => {
  it("ignore casse, accents, ponctuation et volumes", () => {
    expect(normalizeDrinkName("Coca-Cola 33 cl")).toBe("coca cola");
    expect(normalizeDrinkName("coca cola")).toBe("coca cola");
    expect(normalizeDrinkName("COCA·COLA (33cl)")).toBe("coca cola");
    expect(normalizeDrinkName("Eau pétillante 1,5 L")).toBe("eau petillante");
    expect(normalizeDrinkName("Perrier 330ml")).toBe("perrier");
  });

  it("garde les déclinaisons distinctes", () => {
    expect(normalizeDrinkName("Coca-Cola Zéro")).not.toBe(normalizeDrinkName("Coca-Cola"));
    expect(normalizeDrinkName("Oasis Tropical")).not.toBe(normalizeDrinkName("Oasis Pomme Cassis"));
  });
});

describe("findPlatformDrinkForName", () => {
  const library: PlatformDrink[] = [
    { ...drink([img("top-down", "done")]), id: "coca", name: "Coca-Cola 33 cl" },
    { ...drink([img("top-down", "done")]), id: "zero", name: "Coca-Cola Zéro" },
  ];

  it("matche au volume et à la ponctuation près", () => {
    expect(findPlatformDrinkForName("coca cola", library)?.id).toBe("coca");
    expect(findPlatformDrinkForName("Coca-Cola 1,5L", library)?.id).toBe("coca");
    expect(findPlatformDrinkForName("Coca Cola zéro 33cl", library)?.id).toBe("zero");
  });

  it("ne matche jamais une déclinaison différente ni un nom vide", () => {
    expect(findPlatformDrinkForName("Coca-Cola cerise", library)).toBeNull();
    expect(findPlatformDrinkForName("33 cl", library)).toBeNull();
  });
});
