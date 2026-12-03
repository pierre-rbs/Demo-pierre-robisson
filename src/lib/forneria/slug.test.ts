import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, slugify } from "./slug";

describe("slugify", () => {
  it("met en minuscules et relie les mots par des tirets", () => {
    expect(slugify("Chez Mario")).toBe("chez-mario");
  });

  it("translittère les accents au lieu d'emporter la lettre", () => {
    expect(slugify("La pâte à pizza : le coût réel")).toBe("la-pate-a-pizza-le-cout-reel");
    expect(slugify("Réglementation & hygiène")).toBe("reglementation-hygiene");
    expect(slugify("Ça déçoit")).toBe("ca-decoit");
  });

  it("retire les tirets de tête et de queue", () => {
    expect(slugify("  — Pizza !  ")).toBe("pizza");
  });

  it("tronque à 48 caractères", () => {
    expect(slugify("a".repeat(60))).toHaveLength(48);
  });

  it("ne laisse pas de tiret quand la troncature tombe dessus", () => {
    // 47 lettres puis un séparateur : la coupe atterrit pile sur le tiret.
    expect(slugify(`${"a".repeat(47)} pizza`)).toBe("a".repeat(47));
  });

  it("rend une chaîne vide quand il ne reste rien", () => {
    expect(slugify("!!!")).toBe("");
  });

  it("protège les routes de la plateforme", () => {
    expect(RESERVED_SLUGS.has("blog")).toBe(true);
    expect(RESERVED_SLUGS.has("dashboard")).toBe(true);
    expect(RESERVED_SLUGS.has("allergenes")).toBe(true);
  });

  it("réserve la page du dépliant, même quand une pizzeria s'appelle « Mon site »", () => {
    expect(RESERVED_SLUGS.has("mon-site")).toBe(true);
    // C'est le slug que fabriquerait le nom saisi : createPizzeria le refuse donc.
    expect(RESERVED_SLUGS.has(slugify("Mon Site"))).toBe(true);
  });
});
