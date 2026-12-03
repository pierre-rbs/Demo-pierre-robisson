import { describe, expect, it } from "vitest";
import { freeRanges, nearestFree, rangesPhrase, slotsMessage } from "./slot-phrases";

const h = (hh: number, mm = 0) => hh * 60 + mm;
/** Une soirée de 18h30 à 21h45, tous les quarts d'heure — celle de l'appel d'essai du 02/10/2026. */
const evening = Array.from({ length: 14 }, (_, i) => h(18, 30) + i * 15);

describe("freeRanges / rangesPhrase", () => {
  it("regroupe les heures qui se suivent au pas du four", () => {
    expect(freeRanges(evening, 15)).toEqual([{ from: h(18, 30), to: h(21, 45) }]);
    expect(rangesPhrase(freeRanges(evening, 15))).toBe("de 18h30 à 21h45");
  });
  it("coupe là où un créneau est complet, et dit un créneau isolé « à »", () => {
    const holes = evening.filter((m) => m !== h(20) && m !== h(20, 15) && m !== h(21, 30));
    expect(freeRanges(holes, 15)).toEqual([
      { from: h(18, 30), to: h(19, 45) },
      { from: h(20, 30), to: h(21, 15) },
      { from: h(21, 45), to: h(21, 45) },
    ]);
    expect(rangesPhrase(freeRanges(holes, 15))).toBe("de 18h30 à 19h45, de 20h30 à 21h15 et à 21h45");
  });
  it("supporte le désordre, les doublons et la liste vide", () => {
    expect(freeRanges([h(12, 30), h(12), h(12), h(19)], 30)).toEqual([
      { from: h(12), to: h(12, 30) },
      { from: h(19), to: h(19) },
    ]);
    expect(freeRanges([], 15)).toEqual([]);
  });
});

describe("nearestFree", () => {
  it("rend les heures libres les plus proches, dans l'ordre", () => {
    const free = evening.filter((m) => m !== h(19, 30));
    expect(nearestFree(free, h(19, 30), 2)).toEqual([h(19, 15), h(19, 45)]);
    expect(nearestFree(free, h(23), 2)).toEqual([h(21, 30), h(21, 45)]);
    expect(nearestFree([], h(19), 2)).toEqual([]);
  });
});

describe("slotsMessage", () => {
  const base = { dayLabel: "aujourd'hui", free: evening, step: 15, lead: 20 };

  it("dit oui à l'heure demandée quand elle est libre — 19h30 et 20h l'étaient", () => {
    expect(slotsMessage({ ...base, wanted: h(19, 30) })).toBe("19h30 est disponible aujourd'hui.");
    expect(slotsMessage({ ...base, wanted: h(20) })).toBe("20h00 est disponible aujourd'hui.");
  });
  it("sans heure demandée, donne la première heure libre puis l'étendue du jour — jamais une liste à réciter", () => {
    expect(slotsMessage({ ...base, wanted: null })).toBe("Aujourd'hui, le plus tôt : 18h30. Possible jusqu'à 21h45, tous les quarts d'heure.");
    expect(slotsMessage({ dayLabel: "demain", free: [h(19), h(12, 30), h(12), h(19, 30), h(20)], step: 30, lead: 20, wanted: null })).toBe("Demain, le plus tôt : 12h00. Possible de 12h00 à 12h30 et de 19h00 à 20h00, toutes les demi-heures.");
    expect(slotsMessage({ dayLabel: "samedi 3 octobre", free: [h(21, 45)], step: 15, lead: 20, wanted: null })).toBe("Samedi 3 octobre, il ne reste que 21h45.");
  });
  it("dit non avec la raison et les deux heures les plus proches", () => {
    const free = evening.filter((m) => m !== h(19, 30));
    expect(slotsMessage({ ...base, free, wanted: h(19, 30), wantedCode: "full" })).toBe("19h30 est complet. Aujourd'hui, le plus proche : 19h15 ou 19h45.");
    expect(slotsMessage({ ...base, wanted: h(17), wantedCode: "too_soon" })).toBe("17h00, c'est trop tôt : il faut 20 minutes de préparation. Aujourd'hui, le plus proche : 18h30 ou 18h45.");
    expect(slotsMessage({ ...base, wanted: h(23), wantedCode: "outside_hours" })).toBe("À 23h00, c'est fermé. Aujourd'hui, le plus proche : 21h30 ou 21h45.");
    expect(slotsMessage({ ...base, wanted: h(19, 20), wantedCode: "off_grid" })).toBe("19h20 ne tombe pas sur un créneau : ils vont de quart d'heure en quart d'heure. Aujourd'hui, le plus proche : 19h15 ou 19h30.");
    expect(slotsMessage({ ...base, free, wanted: h(19, 30) })).toBe("19h30 n'est pas possible. Aujourd'hui, le plus proche : 19h15 ou 19h45.");
  });
});
