import { describe, expect, it } from "vitest";
import { adminOpenPath, adminOpenTarget, isPizzeriaId } from "./admin-open";

const ID = "bb8e8d05-672a-4981-af25-71fd27a682a7";

describe("adminOpenTarget", () => {
  it("garde un chemin du dashboard", () => {
    expect(adminOpenTarget("/dashboard/standard")).toBe("/dashboard/standard");
    expect(adminOpenTarget("/dashboard/assistant?c=12")).toBe("/dashboard/assistant?c=12");
    expect(adminOpenTarget("/dashboard")).toBe("/dashboard");
  });

  it("renvoie au dashboard tout le reste", () => {
    for (const raw of [null, undefined, "", "https://evil.example/dashboard", "//evil.example", "/dashboardx", "/forum", "/dashboard//evil.example", "/dashboard/\\evil", "/dashboard/a b", "dashboard/standard"]) {
      expect(adminOpenTarget(raw)).toBe("/dashboard");
    }
  });
});

describe("adminOpenPath", () => {
  it("ouvre le site puis la page demandée", () => {
    expect(adminOpenPath(ID, "/dashboard/standard")).toBe(`/dashboard/ouvrir/${ID}?vers=%2Fdashboard%2Fstandard`);
  });

  it("sans page, s'arrête sur le dashboard", () => {
    expect(adminOpenPath(ID)).toBe(`/dashboard/ouvrir/${ID}`);
    expect(adminOpenPath(ID, "https://evil.example")).toBe(`/dashboard/ouvrir/${ID}`);
  });
});

describe("isPizzeriaId", () => {
  it("n'accepte qu'un uuid", () => {
    expect(isPizzeriaId(ID)).toBe(true);
    expect(isPizzeriaId("pizza-power-monclar")).toBe(false);
  });
});
