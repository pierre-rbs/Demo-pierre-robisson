import { describe, expect, it } from "vitest";
import { STANDARD_TOOLS, isStandardToolName, normalizeIsoDate, parseHourLabel, parseToolArgs, resolveDayWord, toIsoDate } from "./tools";

const now = new Date(Date.UTC(2026, 8, 22, 8, 0)); // mardi 22/09/2026, 10h00 à Paris

describe("contrat des outils", () => {
  it("chaque outil a un nom, une description et ses deux paramètres de contexte hors LLM", () => {
    for (const t of STANDARD_TOOLS) {
      expect(t.name).toMatch(/^standard_[a-z_]+$/);
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.params.conversation_id).toEqual({ type: "string", source: "conversation_id" });
      expect(t.params.pizzeria_id).toEqual({ type: "string", source: "pizzeria_id" });
      for (const r of t.required) expect(t.params[r]).toBeDefined();
      expect(t.timeoutSecs).toBeGreaterThan(0);
    }
    expect(isStandardToolName("standard_commander")).toBe(true);
    expect(isStandardToolName("drop_table")).toBe(false);
  });
});

describe("dates et heures", () => {
  it("normalizeIsoDate ramène au dateKey non padé", () => {
    expect(normalizeIsoDate("2026-09-03")).toBe("2026-9-3");
    expect(normalizeIsoDate("2026-9-3")).toBe("2026-9-3");
    expect(normalizeIsoDate("demain")).toBeNull();
    expect(normalizeIsoDate("2026-13-40")).toBeNull();
  });
  it("toIsoDate pade", () => {
    expect(toIsoDate("2026-9-3")).toBe("2026-09-03");
  });
  it("parseHourLabel lit 19:30, 19h30, 19h, 19", () => {
    expect(parseHourLabel("19:30")).toBe(19 * 60 + 30);
    expect(parseHourLabel("19h30")).toBe(19 * 60 + 30);
    expect(parseHourLabel("19h")).toBe(19 * 60);
    expect(parseHourLabel("19")).toBe(19 * 60);
    expect(parseHourLabel("25:00")).toBeNull();
    expect(parseHourLabel("bientôt")).toBeNull();
  });
  it("resolveDayWord : mots, jours de la semaine (prochaine occurrence, aujourd'hui compris), ISO", () => {
    expect(resolveDayWord("aujourd'hui", now, "Europe/Paris")).toBe("2026-9-22");
    expect(resolveDayWord("ce soir", now, "Europe/Paris")).toBe("2026-9-22");
    expect(resolveDayWord("Demain", now, "Europe/Paris")).toBe("2026-9-23");
    expect(resolveDayWord("après-demain", now, "Europe/Paris")).toBe("2026-9-24");
    expect(resolveDayWord("samedi", now, "Europe/Paris")).toBe("2026-9-26");
    expect(resolveDayWord("mardi", now, "Europe/Paris")).toBe("2026-9-22");
    expect(resolveDayWord("lundi", now, "Europe/Paris")).toBe("2026-9-28");
    expect(resolveDayWord("2026-10-02", now, "Europe/Paris")).toBe("2026-10-2");
    expect(resolveDayWord("la saint-glinglin", now, "Europe/Paris")).toBeNull();
  });
});

describe("parseToolArgs", () => {
  it("créneaux : exige le jour et le nombre, pas le mode, et tolère les formulations", () => {
    expect(parseToolArgs("standard_creneaux", { jour: "demain", nb_pizzas: "2", mode: "à emporter" })).toEqual({ ok: true, args: { jour: "demain", heure_souhaitee: undefined, nb_pizzas: 2, mode: "emporter" } });
    // L'heure se vérifie avant d'avoir demandé « à emporter ou en livraison ? ».
    expect(parseToolArgs("standard_creneaux", { jour: "ce soir", nb_pizzas: 2, heure_souhaitee: "19:30" })).toEqual({ ok: true, args: { jour: "ce soir", heure_souhaitee: "19:30", nb_pizzas: 2, mode: undefined } });
    expect(parseToolArgs("standard_creneaux", { jour: "demain" })).toMatchObject({ ok: false, message: expect.stringContaining("nombre") });
    expect(parseToolArgs("standard_creneaux", { nb_pizzas: 2, mode: "livraison" })).toMatchObject({ ok: false });
  });
  it("commander : normalise les articles ; le téléphone est facultatif (celui de l'appelant)", () => {
    const r = parseToolArgs("standard_commander", {
      articles: [{ nom: "Margherita", quantite: 2, supplements: ["burrata", ""], remarque: " sans oignons " }, { nom: "Tiramisu" }],
      mode: "emporter",
      date: "2026-09-23",
      heure: "19:30",
      prenom: "Marie",
      telephone: "06 12 34 56 78",
    });
    expect(r).toEqual({
      ok: true,
      args: {
        articles: [
          { nom: "Margherita", taille: undefined, quantite: 2, supplements: ["burrata"], remarque: "sans oignons" },
          { nom: "Tiramisu", taille: undefined, quantite: 1, supplements: undefined, remarque: undefined },
        ],
        mode: "emporter",
        date: "2026-09-23",
        heure: "19:30",
        prenom: "Marie",
        nom: undefined,
        telephone: "06 12 34 56 78",
        adresse: undefined,
        remarques: undefined,
      },
    });
    expect(parseToolArgs("standard_commander", { articles: [{ nom: "Margherita" }], mode: "emporter", date: "2026-09-23", heure: "19:30", prenom: "Marie" })).toMatchObject({ ok: true, args: { prenom: "Marie", telephone: undefined } });
    expect(parseToolArgs("standard_commander", { articles: [{ nom: "Margherita" }], mode: "emporter", date: "2026-09-23", heure: "19:30" })).toMatchObject({ ok: false, message: expect.stringContaining("prénom") });
    expect(parseToolArgs("standard_commander", { articles: [], mode: "emporter" })).toMatchObject({ ok: false });
  });
  it("commander : retient l'article ajouté après la proposition de boisson ou de dessert", () => {
    const r = parseToolArgs("standard_commander", { articles: [{ nom: "Reine", quantite: 1 }, { nom: "Tiramisu", quantite: 1, suggere: true }, { nom: "Limonata", suggere: "true" }, { nom: "Coca", suggere: "peut-être" }], mode: "emporter", date: "2026-09-23", heure: "19:30", prenom: "Marie" });
    expect(r.ok && r.args.articles.map((x) => x.suggere)).toEqual([undefined, true, true, undefined]);
  });
  it("réservation et message", () => {
    expect(parseToolArgs("standard_reserver", { date: "2026-09-26", heure: "20h", nb_personnes: 4, prenom_nom: "Durand", telephone: "0612345678" })).toMatchObject({ ok: true, args: { nb_personnes: 4 } });
    expect(parseToolArgs("standard_reserver", { date: "2026-09-26", heure: "20h", nb_personnes: 4, prenom_nom: "Durand" })).toMatchObject({ ok: true, args: { telephone: undefined } });
    expect(parseToolArgs("standard_reservation_creneaux", { jour: "samedi" })).toMatchObject({ ok: false });
    expect(parseToolArgs("standard_message", { motif: "Réclamation", message: "La pizza était froide." })).toEqual({ ok: true, args: { motif: "reclamation", message: "La pizza était froide.", prenom_nom: undefined, telephone: undefined } });
    expect(parseToolArgs("standard_message", { motif: "n'importe quoi", message: "x" })).toMatchObject({ ok: true, args: { motif: "autre" } });
  });
});
