import { describe, expect, it } from "vitest";
import { applyView3dConvention, defaultView3d } from "./menu-conventions";

describe("convention vue 3D", () => {
  it("active par défaut partout où elle peut s'afficher : pizzas, plats, entrées, accompagnements", () => {
    expect(defaultView3d("pizza")).toBe(true);
    expect(defaultView3d("plat")).toBe(true);
    expect(defaultView3d("entree")).toBe(true);
    expect(defaultView3d("side")).toBe(true);
    expect(defaultView3d("boisson")).toBe(false);
    expect(defaultView3d("dessert")).toBe(false);
    expect(defaultView3d("supplement")).toBe(false);
  });

  it("un plat garde son choix (un burger, une salade se dessinent) ; requalifié en dessert ou en supplément, il la perd", () => {
    expect(applyView3dConvention({ type: "plat" as const, view3d_enabled: true })).toEqual({ type: "plat", view3d_enabled: true });
    expect(applyView3dConvention({ type: "entree" as const })).toEqual({ type: "entree" });
    expect(applyView3dConvention({ type: "dessert" as const, view3d_enabled: true })).toEqual({ type: "dessert", view3d_enabled: false });
    expect(applyView3dConvention({ type: "supplement" as const })).toEqual({ type: "supplement", view3d_enabled: false });
    // Sans changement de type, rien à trancher.
    expect(applyView3dConvention({ view3d_enabled: false })).toEqual({ view3d_enabled: false });
  });
});
