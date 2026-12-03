import { describe, expect, it } from "vitest";
import { activeClosure, closureLabel, closureOn, currentClosures, parseClosures, upcomingClosures } from "./closures";

const holidays = parseClosures([
  { id: "b", from: "2026-08-10", until: "2026-08-25", note: " Congés d'été " },
  { id: "a", from: "2026-05-01", until: "2026-05-01", note: "" },
  { from: "2026-13-01", until: "2026-13-02" },
  { from: "2026-09-10", until: "2026-09-01" },
  "n'importe quoi",
]);

describe("parseClosures", () => {
  it("garde les fermetures bien formées, triées, notes rognées", () => {
    expect(holidays).toEqual([
      { id: "a", from: "2026-05-01", until: "2026-05-01", note: "" },
      { id: "b", from: "2026-08-10", until: "2026-08-25", note: "Congés d'été" },
    ]);
    expect(parseClosures(null)).toEqual([]);
  });
});

describe("closureOn", () => {
  it("couvre les bornes incluses, quel que soit le format du dateKey", () => {
    const config = { closures: holidays };
    expect(closureOn(config, "2026-8-10")?.id).toBe("b");
    expect(closureOn(config, "2026-08-25")?.id).toBe("b");
    expect(closureOn(config, "2026-8-26")).toBeNull();
    expect(closureOn(config, "2026-5-1")?.id).toBe("a");
    expect(closureOn({}, "2026-5-1")).toBeNull();
  });

  it("lit aujourd'hui dans le fuseau de la pizzeria", () => {
    // 9 août 23h30 UTC = 10 août 1h30 à Paris : déjà en congés.
    expect(activeClosure({ closures: holidays, timezone: "Europe/Paris" }, new Date("2026-08-09T23:30:00Z"))?.id).toBe("b");
  });

  it("liste ce qui arrive, écarte ce qui est passé, et le dit en français", () => {
    const now = new Date("2026-08-01T10:00:00Z");
    expect(upcomingClosures({ closures: holidays }, now, 14).map((c) => c.id)).toEqual(["b"]);
    expect(currentClosures(holidays, "2026-5-2").map((c) => c.id)).toEqual(["b"]);
    expect(closureLabel(holidays[0])).toMatch(/^le /);
    expect(closureLabel(holidays[1])).toMatch(/^du .* au /);
  });
});
