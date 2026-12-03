import { describe, expect, it } from "vitest";
import { frSearchPath, keepFrType } from "./twilio-api";

describe("frSearchPath", () => {
  it("cherche toujours dans le rayon Local, le seul que l'inventaire français expose", () => {
    expect(frSearchPath("National")).toMatch(/^\/AvailablePhoneNumbers\/FR\/Local\.json\?/);
    expect(frSearchPath("Local")).toMatch(/^\/AvailablePhoneNumbers\/FR\/Local\.json\?/);
  });

  it("demande les 09 par leur préfixe pour un bundle National, rien de plus pour un Local", () => {
    expect(frSearchPath("National")).toContain("Contains=%2B339*");
    expect(frSearchPath("Local")).not.toContain("Contains=");
    for (const type of ["National", "Local"] as const) expect(frSearchPath(type)).toContain("VoiceEnabled=true");
  });
});

describe("keepFrType", () => {
  // Le stock tel que Twilio le rend : des 09 ordinaires, des NPV (09 48, 01 62), une plateforme technique (09 39), des géographiques.
  const list = ["+33973920752", "+33218940752", "+33948194738", "+33523550303", "+33939030000", "+33162290000"].map((phone_number) => ({ phone_number }));

  it("ne garde que les 09 ordinaires pour un bundle National", () => {
    expect(keepFrType(list, "National").map((n) => n.phone_number)).toEqual(["+33973920752"]);
  });

  it("ne garde que les géographiques ordinaires pour un bundle Local", () => {
    expect(keepFrType(list, "Local").map((n) => n.phone_number)).toEqual(["+33218940752", "+33523550303"]);
  });
});
