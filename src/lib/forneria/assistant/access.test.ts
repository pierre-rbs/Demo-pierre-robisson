import { describe, expect, it } from "vitest";
import { allows, deniedMessage } from "./access";

describe("allows", () => {
  const member = { role: "member" as const, sections: ["commandes" as const, "standard" as const] };
  it("suit la règle de getOwnerContext", () => {
    expect(allows("commandes", member)).toBe(true);
    expect(allows("menu", member)).toBe(false);
    expect(allows({ any: ["menu", "standard"] }, member)).toBe(true);
    expect(allows(["commandes", "menu"], member)).toBe(false);
    expect(allows([], member)).toBe(true);
    expect(allows("owner", member)).toBe(false);
    expect(allows("owner", { role: "owner", sections: [] })).toBe(true);
  });

  it("explique le refus avec le nom de la section", () => {
    expect(deniedMessage("menu")).toContain("Ma carte");
    expect(deniedMessage({ any: ["commandes", "stats"] })).toContain("Commandes ou Statistiques");
  });
});
