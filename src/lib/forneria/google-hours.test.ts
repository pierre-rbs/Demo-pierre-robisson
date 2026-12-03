import { describe, expect, it } from "vitest";
import { scheduleFromGoogleHours } from "./google-hours";

// Réponse réelle de SerpAPI (engine google_maps, data_cid, hl=fr) : la semaine
// commence au jour de la requête, les jours fermés sont écrits en toutes lettres.
const PLACE_HOURS = [
  { jeudi: "18:00–22:00" },
  { vendredi: "18:30–22:00" },
  { samedi: "18:30–22:00" },
  { dimanche: "Fermé" },
  { lundi: "Fermé" },
  { mardi: "18:30–22:00" },
  { mercredi: "18:30–22:00" },
];

const week = (text: string) =>
  Object.fromEntries(["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"].map((d) => [d, text]));

describe("scheduleFromGoogleHours", () => {
  it("convertit le tableau d'une fiche (place_results.hours), dans l'ordre de l'app", () => {
    const schedule = scheduleFromGoogleHours(PLACE_HOURS);
    expect(schedule).toEqual({
      lun: { closed: true, slots: [] },
      mar: { closed: false, slots: [["18:30", "22:00"]] },
      mer: { closed: false, slots: [["18:30", "22:00"]] },
      jeu: { closed: false, slots: [["18:00", "22:00"]] },
      ven: { closed: false, slots: [["18:30", "22:00"]] },
      sam: { closed: false, slots: [["18:30", "22:00"]] },
      dim: { closed: true, slots: [] },
    });
    expect(Object.keys(schedule!)).toEqual(["lun", "mar", "mer", "jeu", "ven", "sam", "dim"]);
  });

  it("lit aussi l'objet des résultats de recherche (operating_hours), service du midi et du soir", () => {
    const schedule = scheduleFromGoogleHours({
      ...week("12:00–14:30, 19:00–23:00"),
      mardi: "Fermé",
    });
    expect(schedule?.lun).toEqual({ closed: false, slots: [["12:00", "14:30"], ["19:00", "23:00"]] });
    expect(schedule?.mar).toEqual({ closed: true, slots: [] });
  });

  it("borne à 23:59 une fermeture à minuit ou après", () => {
    const schedule = scheduleFromGoogleHours({ ...week("10:30–00:00"), vendredi: "10:30–05:00", samedi: "18:30–01:00" });
    expect(schedule?.lun?.slots).toEqual([["10:30", "23:59"]]);
    expect(schedule?.ven?.slots).toEqual([["10:30", "23:59"]]);
    expect(schedule?.sam?.slots).toEqual([["18:30", "23:59"]]);
  });

  it("comprend « Ouvert 24h/24 », les heures sans zéro et un jour annoté", () => {
    const schedule = scheduleFromGoogleHours({ ...week("Ouvert 24h/24"), lundi: "9:00–14:00", "jeudi (Toussaint)": "18:00–22:00" });
    expect(schedule?.mar?.slots).toEqual([["00:00", "23:59"]]);
    expect(schedule?.lun?.slots).toEqual([["09:00", "14:00"]]);
    expect(schedule?.jeu?.slots).toEqual([["18:00", "22:00"]]);
  });

  it("rejette une semaine incomplète ou un jour illisible plutôt que de deviner", () => {
    expect(scheduleFromGoogleHours(PLACE_HOURS.slice(0, 6))).toBeNull();
    expect(scheduleFromGoogleHours({ ...week("18:00–22:00"), mercredi: "Horaires susceptibles de changer" })).toBeNull();
    expect(scheduleFromGoogleHours({ ...week("18:00–22:00"), mercredi: "25:00–26:00" })).toBeNull();
  });

  it("rend null sans horaires", () => {
    expect(scheduleFromGoogleHours(undefined)).toBeNull();
    expect(scheduleFromGoogleHours("Ouvert · Ferme à 18:00")).toBeNull();
    expect(scheduleFromGoogleHours([])).toBeNull();
  });
});
