import { describe, expect, it } from "vitest";
import {
  DIRECT_SOURCE,
  EMAIL_MAX,
  NAME_MAX,
  SOURCE_MAX,
  deliveryDeadline,
  duplicateSince,
  monSiteNotes,
  normalizeSource,
  parisDateTime,
  parseMonSiteRequest,
} from "./mon-site";

const valid = { name: "Pizzeria Da Mario", email: "mario@exemple.fr", source: "depliant" };

describe("parseMonSiteRequest", () => {
  it("accepte un nom et un e-mail, et normalise l'e-mail en minuscules", () => {
    expect(parseMonSiteRequest({ ...valid, email: "  Mario@Exemple.FR " })).toEqual({
      ok: true,
      value: { name: "Pizzeria Da Mario", email: "mario@exemple.fr", source: "depliant" },
    });
  });

  it("nettoie le nom : bords, espaces répétés, retours à la ligne", () => {
    const r = parseMonSiteRequest({ ...valid, name: "  Chez\n  Luigi\t " });
    expect(r.ok && r.value.name).toBe("Chez Luigi");
  });

  it("exige un nom de 2 à 120 caractères", () => {
    for (const name of ["", " ", "A", "!!", "  —  "]) {
      const r = parseMonSiteRequest({ ...valid, name });
      expect(r.ok ? null : r.errors.name, JSON.stringify(name)).toBe("Indique le nom de ta pizzeria.");
    }
    expect(parseMonSiteRequest({ ...valid, name: "Lo" }).ok).toBe(true);
    expect(parseMonSiteRequest({ ...valid, name: "a".repeat(NAME_MAX) }).ok).toBe(true);
    const long = parseMonSiteRequest({ ...valid, name: "a".repeat(NAME_MAX + 1) });
    expect(long.ok ? null : long.errors.name).toBe("Le nom tient en 120 caractères au plus.");
  });

  it("exige un e-mail", () => {
    const r = parseMonSiteRequest({ ...valid, email: "   " });
    expect(r.ok ? null : r.errors.email).toBe("Indique ton e-mail : c'est là que ton site arrivera.");
  });

  it("refuse un e-mail invalide, ou qui glisserait une seconde adresse dans le Reply-To", () => {
    for (const email of [
      "mario",
      "mario@",
      "@exemple.fr",
      "mario@exemple",
      "mario@exemple.f",
      "ma rio@exemple.fr",
      "mario@@exemple.fr",
      "mario..rossi@exemple.fr",
      "mario@exemple.fr, pirate@exemple.fr",
      "mario@exemple.fr;pirate@exemple.fr",
      "Mario <mario@exemple.fr>",
      "mario@exemple.fr\npirate@exemple.fr",
    ]) {
      const r = parseMonSiteRequest({ ...valid, email });
      expect(r.ok ? null : r.errors.email, JSON.stringify(email)).toMatch(/^Cet e-mail ne semble pas valide/);
    }
  });

  it("borne la taille de l'e-mail", () => {
    const local = "a".repeat(EMAIL_MAX - "@exemple.fr".length);
    expect(parseMonSiteRequest({ ...valid, email: `${local}@exemple.fr` }).ok).toBe(true);
    expect(parseMonSiteRequest({ ...valid, email: `a${local}@exemple.fr` }).ok).toBe(false);
  });

  it("accepte les adresses courantes des pizzerias", () => {
    for (const email of ["contact@pizzeria-da-mario.fr", "jean_dupont+pizza@gmail.com", "luigi.rossi@orange.fr"]) {
      expect(parseMonSiteRequest({ ...valid, email }).ok, email).toBe(true);
    }
  });

  it("rend les deux erreurs à la fois, chacune sous son champ", () => {
    expect(parseMonSiteRequest({ name: "", email: "nope" })).toEqual({
      ok: false,
      errors: {
        name: "Indique le nom de ta pizzeria.",
        email: "Cet e-mail ne semble pas valide. Vérifie-le : c'est là que ton site arrivera.",
      },
    });
  });

  it("traite ce qui n'est pas une chaîne comme un champ vide", () => {
    const r = parseMonSiteRequest({ name: 42, email: { x: 1 }, source: ["depliant"] });
    expect(r.ok ? null : Object.keys(r.errors).sort()).toEqual(["email", "name"]);
  });
});

describe("normalizeSource", () => {
  it("garde une source propre telle quelle", () => {
    expect(normalizeSource("depliant")).toBe("depliant");
  });

  it("met en minuscules, translittère et retire espaces et caractères exotiques", () => {
    expect(normalizeSource("  Dépliant Paris 11e ")).toBe("depliant-paris-11e");
    expect(normalizeSource("<script>")).toBe("script");
  });

  it("vaut « direct » sans utm_source (l'adresse imprimée, tapée à la main)", () => {
    for (const raw of [undefined, null, "", "   ", "!!!", 3]) expect(normalizeSource(raw)).toBe(DIRECT_SOURCE);
  });

  it("borne la longueur", () => {
    expect(normalizeSource("x".repeat(500))).toHaveLength(SOURCE_MAX);
  });
});

describe("notes et dates", () => {
  // 12:32 UTC = 14:32 à Paris (heure d'été).
  const at = new Date("2026-10-10T12:32:00Z");

  it("date à l'heure de Paris", () => {
    expect(parisDateTime(at)).toBe("samedi 10 octobre 2026 à 14:32");
  });

  it("écrit les notes de la carte CRM au format demandé", () => {
    expect(monSiteNotes("depliant", at)).toBe(
      "Demande de site 48 h via forneria.fr/mon-site — source : depliant — samedi 10 octobre 2026 à 14:32",
    );
  });

  it("fixe la livraison 48 h après la demande", () => {
    expect(parisDateTime(deliveryDeadline(at))).toBe("lundi 12 octobre 2026 à 14:32");
  });

  it("compte 48 vraies heures quand on passe à l'heure d'hiver", () => {
    // Samedi 24 octobre 10:00 (été) ; la nuit du 25, Paris recule d'une heure.
    const before = new Date("2026-10-24T08:00:00Z");
    expect(parisDateTime(deliveryDeadline(before))).toBe("lundi 26 octobre 2026 à 09:00");
  });

  it("ouvre la fenêtre anti-doublon 24 h en arrière", () => {
    expect(duplicateSince(at)).toBe("2026-10-09T12:32:00.000Z");
  });
});
