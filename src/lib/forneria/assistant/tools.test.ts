import { describe, expect, it } from "vitest";
import { ASSISTANT_TOOLS, normalizeClock, parseAssistantArgs, toApiTools } from "./tools";

type Schema = Record<string, unknown>;

/** Parcourt un schéma et rend chaque nœud objet. */
function objects(schema: Schema): Schema[] {
  const out: Schema[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as Schema;
    if (n.type === "object") out.push(n);
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") walk(v);
    }
  };
  walk(schema);
  return out;
}

describe("ASSISTANT_TOOLS", () => {
  it("est trié, sans doublon, et chaque outil dit quand s'en servir", () => {
    const names = ASSISTANT_TOOLS.map((t) => t.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
    for (const t of ASSISTANT_TOOLS) {
      expect(t.name).toMatch(/^[a-z_]{3,64}$/);
      expect(t.description.length).toBeGreaterThan(60);
      if (t.kind !== "nav") expect(t.status).toMatch(/…$/);
    }
  });

  it("a des schémas propres : objets fermés, champs requis déclarés, aucune borne non prise en charge", () => {
    for (const t of ASSISTANT_TOOLS) {
      const json = JSON.stringify(t.input_schema);
      expect(json).not.toMatch(/"(minimum|maximum|minLength|maxLength|multipleOf)"/);
      for (const o of objects(t.input_schema)) {
        expect(o.additionalProperties).toBe(false);
        const props = Object.keys((o.properties as Schema) ?? {});
        for (const r of (o.required as string[]) ?? []) expect(props).toContain(r);
      }
    }
  });

  it("se sérialise pour l'API", () => {
    const api = toApiTools();
    expect(api).toHaveLength(ASSISTANT_TOOLS.length);
    expect(Object.keys(api[0]).sort()).toEqual(["description", "input_schema", "name"]);
  });
});

describe("parseAssistantArgs", () => {
  it("lit un changement de prix, virgule décimale comprise", () => {
    const res = parseAssistantArgs("modifier_articles", { changements: [{ article: "Margherita", prix: "11,5" }] });
    expect(res).toEqual({ ok: true, args: { changements: [{ article: "Margherita", prix: 11.5 }] } });
  });

  it("refuse en français ce qui manque ou ne veut rien dire", () => {
    const missing = parseAssistantArgs("modifier_articles", { changements: [{ prix: 11 }] });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toContain("le nom de l'article");
    const empty = parseAssistantArgs("modifier_articles", { changements: [{ article: "Reine" }] });
    if (!empty.ok) expect(empty.error).toContain("Rien à changer");
    const date = parseAssistantArgs("modifier_articles", { changements: [{ article: "Reine", pizza_du_moment: { du: "2026-02-30", au: "2026-03-02" } }] });
    if (!date.ok) expect(date.error).toContain("date impossible");
    expect(parseAssistantArgs("ouvrir_page", { page: "nulle-part" }).ok).toBe(false);
  });

  it("traduit la couleur des labels", () => {
    const res = parseAssistantArgs("modifier_articles", { changements: [{ article: "Reine", labels: [{ texte: "Végé", couleur: "vert" }] }] });
    expect(res.ok && res.args.changements[0].labels).toEqual([{ label: "Végé", tone: "basil" }]);
  });

  it("vérifie les horaires : créneaux dans l'ordre, sans chevauchement", () => {
    const okRes = parseAssistantArgs("modifier_horaires", { jours: [{ jour: "lun", ferme: false, creneaux: [{ debut: "18h", fin: "22h30" }, { debut: "11:30", fin: "14:00" }] }] });
    expect(okRes.ok && okRes.args.jours[0].creneaux).toEqual([["11:30", "14:00"], ["18:00", "22:30"]]);
    const overlap = parseAssistantArgs("modifier_horaires", { jours: [{ jour: "lun", ferme: false, creneaux: [{ debut: "11:00", fin: "15:00" }, { debut: "14:00", fin: "22:00" }] }] });
    expect(overlap.ok).toBe(false);
    expect(parseAssistantArgs("modifier_horaires", { jours: [{ jour: "lun", ferme: false }] }).ok).toBe(false);
  });

  it("exige ce qu'une réservation demande", () => {
    expect(parseAssistantArgs("gerer_reservation", { operation: "noter", nom: "Martin", personnes: 4, jour: "demain" }).ok).toBe(false);
    expect(parseAssistantArgs("gerer_reservation", { operation: "noter", nom: "Martin", personnes: 4, jour: "demain", heure: "20h" }).ok).toBe(true);
    expect(parseAssistantArgs("gerer_reservation", { operation: "annuler" }).ok).toBe(false);
  });

  it("vérifie couleurs et champs de la vitrine", () => {
    expect(parseAssistantArgs("modifier_apparence", { couleur_principale: "vert" }).ok).toBe(false);
    const col = parseAssistantArgs("modifier_apparence", { couleur_principale: "#2f5d3a" });
    expect(col.ok && col.args.couleur_principale).toBe("#2F5D3A");
    expect(parseAssistantArgs("modifier_textes_site", { textes: [{ champ: "concept.inconnu", valeur: "x" }] }).ok).toBe(false);
  });
});

describe("gerer_fermetures", () => {
  it("exige une date pour programmer, et des dates dans l'ordre", () => {
    expect(parseAssistantArgs("gerer_fermetures", { operation: "programmer" }).ok).toBe(false);
    expect(parseAssistantArgs("gerer_fermetures", { operation: "programmer", du: "2026-08-25", au: "2026-08-10" }).ok).toBe(false);
    expect(parseAssistantArgs("gerer_fermetures", { operation: "rouvrir" }).ok).toBe(true);
  });
});

describe("poser_photo", () => {
  it("exige la cible qui va avec", () => {
    expect(parseAssistantArgs("poser_photo", { photo: 1, cible: "article" }).ok).toBe(false);
    expect(parseAssistantArgs("poser_photo", { photo: 1, cible: "emplacement", emplacement: "hero" }).ok).toBe(true);
    expect(parseAssistantArgs("poser_photo", { photo: 1, cible: "emplacement", emplacement: "salon" }).ok).toBe(false);
  });
});

describe("normalizeClock", () => {
  it("accepte 18h, 18h30 et 18:30", () => {
    expect(normalizeClock("18h", "x")).toBe("18:00");
    expect(normalizeClock("9h30", "x")).toBe("09:30");
    expect(normalizeClock("18:30", "x")).toBe("18:30");
  });
});
