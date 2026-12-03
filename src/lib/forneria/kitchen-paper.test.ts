import { describe, expect, it } from "vitest";
import { paperOrderIsPast } from "./kitchen-paper";

const tz = "Europe/Paris";
// 30/09/2026 20h00 à Paris (UTC+2).
const now = new Date("2026-09-30T18:00:00Z");

describe("paperOrderIsPast", () => {
  it("sort 30 min après l'heure de retrait, pas avant", () => {
    expect(paperOrderIsPast({ slot_date: "2026-9-30", slot_mins: 19 * 60 + 30, created_at: "2026-09-30T16:00:00Z" }, tz, now)).toBe(true);
    expect(paperOrderIsPast({ slot_date: "2026-9-30", slot_mins: 19 * 60 + 31, created_at: "2026-09-30T16:00:00Z" }, tz, now)).toBe(false);
  });

  it("une commande de la veille est passée, une de demain non", () => {
    expect(paperOrderIsPast({ slot_date: "2026-9-29", slot_mins: 23 * 60 + 50, created_at: "2026-09-29T16:00:00Z" }, tz, now)).toBe(true);
    expect(paperOrderIsPast({ slot_date: "2026-10-1", slot_mins: 12 * 60, created_at: "2026-09-30T16:00:00Z" }, tz, now)).toBe(false);
  });

  it("compare les dates en valeur, pas en texte (2026-9-30 contre 2026-10-1)", () => {
    const tomorrow = new Date("2026-10-01T18:00:00Z");
    expect(paperOrderIsPast({ slot_date: "2026-9-30", slot_mins: 21 * 60, created_at: "2026-09-30T16:00:00Z" }, tz, tomorrow)).toBe(true);
  });

  it("sans créneau : 45 min après la saisie", () => {
    expect(paperOrderIsPast({ slot_mins: null, created_at: "2026-09-30T17:15:00Z" }, tz, now)).toBe(true);
    expect(paperOrderIsPast({ slot_mins: null, created_at: "2026-09-30T17:20:00Z" }, tz, now)).toBe(false);
  });
});
