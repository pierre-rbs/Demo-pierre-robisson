import { describe, expect, it } from "vitest";
import {
  departmentLabel,
  formatLeadOpening,
  leadImportKey,
  leadInsertRow,
  leadMatchKey,
  leadNetworkKey,
  leadSearchUrl,
  looksLikeLeadSheet,
  normalizeDismissReasonLabel,
  normalizeLeadInput,
  normalizeLeadUrl,
  parseLeadSheet,
  formatActivityAt,
  formatSocialAt,
  hasNameOnlySearch,
  lastSocialAt,
  parisDayStart,
  pendingLinkSearches,
  pendingSocialGestures,
  socialStatus,
  sourceFromSheetName,
} from "./crm-leads";
import type { ProspectLeadRow } from "./crm-leads";
import type { Sheet } from "./spreadsheet";

const PROSPECTS: Sheet = {
  name: "Prospects",
  rows: [
    ["Score", "Segment", "Détail lien", "Confiance", "Nom", "Ville", "CP", "Adresse", "Téléphone", "Site web", "Gérant", "Ouverture", "SIRET", "Facebook", "Instagram", "Statut DM", "Date DM", "Notes"],
    ["6", "Aucun site", "", "Confirmé (SIRENE)", "Le Napoli", "Albi", "81000", "38 Rue Porta, 81000 Albi", "05 63 34 56 88", "", "Arnaud Duloquin", "2026-06-08", "10616244900016", "", "https://instagram.com/le_napoli_albi", "", "", ""],
    ["", "", "", "", "", "Nulle part", "", "", "", "", "", "", "", "", "", "", "", ""],
  ],
};

/* La feuille de réserve n'a PAS la colonne Facebook : tout ce qui suit glisse
 * d'un cran. C'est la raison d'être du mapping par en-tête. */
const RESERVE: Sheet = {
  name: "Réserve à vérifier",
  rows: [
    ["Score", "Segment", "Détail lien", "Confiance", "Nom", "Ville", "CP", "Adresse", "Téléphone", "Site web", "Gérant", "Ouverture", "SIRET", "Instagram", "Statut DM", "Date DM", "Notes"],
    ["5", "Aucun site", "", "À vérifier", "La Gastonnerie", "Abeilhan", "34290", "Av. Jean Moulin", "", "", "", "", "", "https://instagram.com/gaston", "", "", ""],
  ],
};

describe("parseLeadSheet", () => {
  it("mappe par en-tête et déduit la source du nom de feuille", () => {
    const parsed = parseLeadSheet(PROSPECTS);
    expect(parsed.source).toBe("prospects");
    expect(parsed.ignoredHeaders).toEqual([]);
    expect(parsed.rows[0]).toMatchObject({
      source: "prospects",
      score: 6,
      segment: "Aucun site",
      confidence: "Confirmé (SIRENE)",
      name: "Le Napoli",
      city: "Albi",
      postalCode: "81000",
      phone: "05 63 34 56 88",
      managerName: "Arnaud Duloquin",
      openedOn: "2026-06-08",
      siret: "10616244900016",
      instagramUrl: "https://instagram.com/le_napoli_albi",
      website: null,
      facebookUrl: null,
    });
  });

  it("ignore les lignes sans nom au lieu de les insérer", () => {
    const parsed = parseLeadSheet(PROSPECTS);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.skipped).toBe(1);
  });

  it("lit l'Instagram de la réserve, dont la colonne a glissé", () => {
    const parsed = parseLeadSheet(RESERVE);
    expect(parsed.source).toBe("reserve");
    expect(parsed.rows[0]).toMatchObject({
      name: "La Gastonnerie",
      confidence: "À vérifier",
      instagramUrl: "https://instagram.com/gaston",
      siret: null,
      managerName: null,
    });
  });

  it("ne signale pas les colonnes de travail du classeur comme inconnues", () => {
    const sheet: Sheet = { name: "X", rows: [["Nom", "Statut DM", "Notes", "Lubie"], ["Chez Léo", "Repéré", "rappeler", "?"]] };
    expect(parseLeadSheet(sheet).ignoredHeaders).toEqual(["Lubie"]);
  });

  it("n'importe pas la colonne Notes — un ré-import effacerait la note de l'admin", () => {
    const sheet: Sheet = { name: "X", rows: [["Nom", "Notes"], ["Chez Léo", "rappeler lundi"]] };
    expect(Object.keys(leadInsertRow(parseLeadSheet(sheet).rows[0]))).not.toContain("notes");
  });

  it("prend la source passée en repli quand la feuille n'en dit rien (CSV)", () => {
    expect(parseLeadSheet({ name: "Feuille1", rows: [["Nom"], ["X"]] }, "reserve").source).toBe("reserve");
  });
});

describe("normalizeLeadInput", () => {
  it("écarte une date non ISO plutôt que de faire échouer l'insert", () => {
    expect(normalizeLeadInput({ name: "X", openedOn: "12/03/2019" }, "prospects")?.openedOn).toBeNull();
    expect(normalizeLeadInput({ name: "X", openedOn: "2019-03-12" }, "prospects")?.openedOn).toBe("2019-03-12");
  });

  it("rend null sur une ligne sans nom, et compacte les espaces", () => {
    expect(normalizeLeadInput({ city: "Albi" }, "prospects")).toBeNull();
    expect(normalizeLeadInput({ name: "  Le   Napoli " }, "prospects")?.name).toBe("Le Napoli");
  });

  it("écarte un score non numérique", () => {
    expect(normalizeLeadInput({ name: "X", score: "n/a" }, "prospects")?.score).toBeNull();
  });
});

describe("clés de dédoublonnage", () => {
  it("tient la même clé malgré la casse, les accents et la ponctuation", () => {
    expect(leadImportKey("L' Atelier Pizza", "34000", "12 Rue A")).toBe(leadImportKey("l'atelier  pizza", "34000", "12 rue a"));
    expect(leadImportKey("Chez Léo", "34000", "")).toBe(leadImportKey("CHEZ LEO", "34000", null));
  });

  it("distingue deux homonymes à des adresses différentes", () => {
    expect(leadImportKey("Pizzeria", "30100", "2 Pl. des Forges")).not.toBe(leadImportKey("Pizzeria", "30100", "8 Rte du Pont"));
  });

  it("rapproche sur nom + CP seulement, l'adresse divergeant entre les sources", () => {
    expect(leadMatchKey("Le Napoli", "81000")).toBe(leadMatchKey("le napoli", "81000"));
    expect(leadMatchKey("Le Napoli", "81000")).not.toBe(leadMatchKey("Le Napoli", "34000"));
  });
});

describe("leadInsertRow", () => {
  /* La fonction SQL prospect_lead_import déclare ses colonnes une à une dans son
   * jsonb_to_recordset : un champ ajouté ici et pas là-bas serait avalé sans un
   * mot. Ce test est le rappel. */
  it("produit exactement les colonnes que la fonction d'import connaît", () => {
    const row = leadInsertRow(parseLeadSheet(PROSPECTS).rows[0]);
    expect(Object.keys(row).sort()).toEqual(
      [
        "address", "city", "confidence", "facebook_url", "import_key", "instagram_url",
        "link_detail", "manager_name", "name", "opened_on", "phone", "postal_code",
        "score", "segment", "siret", "source", "website",
      ].sort(),
    );
  });
});

describe("normalizeLeadUrl", () => {
  it("complète le schéma d'une adresse saisie à la va-vite", () => {
    expect(normalizeLeadUrl("pizzeria-du-coin.fr")).toBe("https://pizzeria-du-coin.fr/");
    expect(normalizeLeadUrl("https://deja-complet.fr/carte")).toBe("https://deja-complet.fr/carte");
  });

  it("reconstitue un lien depuis un @pseudo, selon le réseau", () => {
    expect(normalizeLeadUrl("@pizzaducoin", "instagramUrl")).toBe("https://www.instagram.com/pizzaducoin");
    expect(normalizeLeadUrl("@pizzaducoin", "facebookUrl")).toBe("https://www.facebook.com/pizzaducoin");
  });

  it("rend null sur du vide et sur une saisie illisible", () => {
    expect(normalizeLeadUrl("   ")).toBeNull();
    expect(normalizeLeadUrl(null)).toBeNull();
    expect(normalizeLeadUrl("http://")).toBeNull();
  });
});

describe("leadSearchUrl", () => {
  it("cherche le nom ET la ville — le classeur compte des dizaines de « Pizzeria »", () => {
    expect(leadSearchUrl({ name: "Pizzeria", city: "Alès" })).toBe("https://www.google.com/search?q=Pizzeria%20Al%C3%A8s");
  });

  it("se rabat sur le code postal quand la ville manque", () => {
    expect(leadSearchUrl({ name: "Chez Léo", city: null, postalCode: "34000" })).toContain("Chez%20L%C3%A9o%2034000");
  });
});

describe("libellés et garde-fous", () => {
  it("nomme les départements d'Occitanie et laisse les autres en code nu", () => {
    expect(departmentLabel("34")).toBe("34 — Hérault");
    expect(departmentLabel("75")).toBe("75");
  });

  it("reconnaît une feuille de leads d'un fichier déposé par erreur", () => {
    expect(looksLikeLeadSheet(PROSPECTS)).toBe(true);
    expect(looksLikeLeadSheet({ name: "Méthode", rows: [["Forneria — prospects pizzerias"]] })).toBe(false);
  });

  it("reconnaît la réserve quel que soit l'habillage du nom de feuille", () => {
    expect(sourceFromSheetName("Réserve à vérifier")).toBe("reserve");
    expect(sourceFromSheetName("RESERVE")).toBe("reserve");
    expect(sourceFromSheetName("Prospects")).toBe("prospects");
  });
});

describe("normalizeDismissReasonLabel", () => {
  it("nettoie une étiquette tapée à la volée", () => {
    expect(normalizeDismissReasonLabel("  Chaîne   ou franchise ")).toBe("Chaîne ou franchise");
  });

  it("refuse ce qui casserait le filtre PostgREST ou la contrainte SQL", () => {
    // Virgules et accolades : le `cs.{…}` de postgrest-js ne les échappe pas.
    expect(normalizeDismissReasonLabel("Fermée, définitivement")).toBeNull();
    expect(normalizeDismissReasonLabel("{doublon}")).toBeNull();
    expect(normalizeDismissReasonLabel('Dit "non"')).toBeNull();
    expect(normalizeDismissReasonLabel("   ")).toBeNull();
    expect(normalizeDismissReasonLabel(null)).toBeNull();
    expect(normalizeDismissReasonLabel("x".repeat(81))).toBeNull();
  });
});

const lead = (patch: Partial<ProspectLeadRow>): ProspectLeadRow =>
    ({
      id: "l1",
      source: "prospects",
      score: 6,
      segment: null,
      linkDetail: null,
      confidence: null,
      name: "Le Napoli",
      city: null,
      postalCode: null,
      department: null,
      address: null,
      phone: null,
      website: null,
      managerName: null,
      openedOn: null,
      siret: null,
      facebookUrl: null,
      instagramUrl: null,
      notes: null,
      prospectId: null,
      promotedAt: null,
      dismissedAt: null,
      dismissedReasons: [],
      rejectedLinks: [],
      enrichedAt: null,
      igSearchedAt: null,
      fbSearchedAt: null,
      linkSuggestions: null,
      igFollowedAt: null,
      igLikedAt: null,
      fbFollowedAt: null,
      fbLikedAt: null,
      socialNote: null,
      ...patch,
    }) as ProspectLeadRow;

describe("pendingSocialGestures", () => {
  it("ne demande rien sur un réseau qu'on ne connaît pas", () => {
    expect(pendingSocialGestures(lead({}))).toEqual([]);
  });

  it("demande les deux gestes d'un réseau connu et jamais visité", () => {
    expect(pendingSocialGestures(lead({ instagramUrl: "https://instagram.com/le_napoli" }))).toEqual([
      "ig_follow",
      "ig_like",
    ]);
  });

  it("ne redemande pas un geste déjà daté", () => {
    const row = lead({ instagramUrl: "https://instagram.com/le_napoli", igFollowedAt: "2026-09-04T10:00:00Z" });
    expect(pendingSocialGestures(row)).toEqual(["ig_like"]);
  });

  it("traite les deux réseaux indépendamment", () => {
    const row = lead({
      instagramUrl: "https://instagram.com/le_napoli",
      igFollowedAt: "2026-09-04T10:00:00Z",
      igLikedAt: "2026-09-04T10:00:00Z",
      facebookUrl: "https://facebook.com/lenapoli",
    });
    expect(pendingSocialGestures(row)).toEqual(["fb_follow", "fb_like"]);
  });

  it("rend une file vide quand le passage est complet", () => {
    const at = "2026-09-04T10:00:00Z";
    const row = lead({
      instagramUrl: "https://instagram.com/le_napoli",
      facebookUrl: "https://facebook.com/lenapoli",
      igFollowedAt: at,
      igLikedAt: at,
      fbFollowedAt: at,
      fbLikedAt: at,
    });
    expect(pendingSocialGestures(row)).toEqual([]);
  });
});

describe("socialStatus", () => {
  const at = "2026-09-04T10:00:00Z";

  it("dit « aucun réseau connu » quand la fiche n'a ni compte ni Page", () => {
    expect(socialStatus(lead({}))).toBe("none");
    // Une piste non validée n'est pas un compte : elle ne fait pas basculer l'état.
    expect(socialStatus(lead({ linkSuggestions: { instagramUrl: { url: "https://instagram.com/x", confidence: "faible", why: "" } } }))).toBe("none");
  });

  it("dit « à faire » tant qu'un abonnement manque — le prédicat de l'index", () => {
    expect(socialStatus(lead({ instagramUrl: "https://instagram.com/le_napoli" }))).toBe("todo");
  });

  it("distingue « abonné, reste à aimer » de « à faire »", () => {
    // Sorti de la file du MCP (on est abonné), pas encore fini pour autant. Sans
    // cet état, la colonne dirait « à faire » sur une ligne que le filtre
    // « à faire » ne ramène pas.
    expect(socialStatus(lead({ instagramUrl: "https://instagram.com/le_napoli", igFollowedAt: at }))).toBe("partial");
  });

  it("passe à « fait » quand les réseaux connus sont complets", () => {
    expect(socialStatus(lead({ instagramUrl: "https://instagram.com/le_napoli", igFollowedAt: at, igLikedAt: at }))).toBe("done");
  });

  it("n'exige rien du réseau qu'on ne connaît pas", () => {
    const row = lead({
      instagramUrl: "https://instagram.com/le_napoli",
      igFollowedAt: at,
      igLikedAt: at,
      facebookUrl: "https://facebook.com/lenapoli",
    });
    expect(socialStatus(row)).toBe("todo");
    expect(socialStatus({ ...row, fbFollowedAt: at })).toBe("partial");
    expect(socialStatus({ ...row, fbFollowedAt: at, fbLikedAt: at })).toBe("done");
  });

  it("accepte un like sans abonnement — un compte suivi de longue date", () => {
    expect(socialStatus(lead({ instagramUrl: "https://instagram.com/le_napoli", igLikedAt: at }))).toBe("todo");
  });

  it("redevient « à faire » quand on décoche l'abonnement depuis la fiche", () => {
    const done = lead({ instagramUrl: "https://instagram.com/le_napoli", igFollowedAt: at, igLikedAt: at });
    expect(socialStatus({ ...done, igFollowedAt: null })).toBe("todo");
    expect(socialStatus({ ...done, igLikedAt: null })).toBe("partial");
  });
});

describe("formatSocialAt", () => {
  it("relit un timestamptz en heure de Paris, format français", () => {
    // 21h30 UTC un 4 septembre = 23h30 à Paris le même jour (heure d'été).
    expect(formatSocialAt("2026-09-04T21:30:00Z")).toBe("04/09/2026 23:30");
    // 23h30 UTC : minuit et demi le 5 à Paris — le jour bascule.
    expect(formatSocialAt("2026-09-04T23:30:00Z")).toBe("05/09/2026 01:30");
    // En janvier, Paris n'est plus qu'à une heure d'UTC.
    expect(formatSocialAt("2026-01-15T23:30:00Z")).toBe("16/01/2026 00:30");
  });

  it("rend null sur une date absente ou illisible", () => {
    expect(formatSocialAt(null)).toBeNull();
    expect(formatSocialAt("")).toBeNull();
    expect(formatSocialAt("pas une date")).toBeNull();
  });
});

describe("formatLeadOpening", () => {
  const today = new Date(2026, 7, 27); // 27 août 2026, heure locale

  it("annonce une ouverture à venir — le lead le plus chaud du vivier", () => {
    expect(formatLeadOpening("2026-09-15", today)).toEqual({ date: "15/09/2026", age: "dans 19 jours", upcoming: true, young: true });
    expect(formatLeadOpening("2026-12-01", today)?.age).toBe("dans 3 mois");
  });

  it("compte l'ancienneté en jours, mois puis années", () => {
    expect(formatLeadOpening("2026-08-27", today)?.age).toBe("aujourd'hui");
    expect(formatLeadOpening("2026-08-26", today)?.age).toBe("il y a 1 jour");
    expect(formatLeadOpening("2026-06-08", today)?.age).toBe("il y a 2 mois");
    expect(formatLeadOpening("2024-08-27", today)?.age).toBe("il y a 2 ans");
  });

  it("marque « jeune » en deçà des 18 mois du score 6", () => {
    expect(formatLeadOpening("2025-06-01", today)?.young).toBe(true);
    expect(formatLeadOpening("2024-06-01", today)?.young).toBe(false);
  });

  it("rend null sur une date absente ou d'un format inattendu", () => {
    expect(formatLeadOpening(null, today)).toBeNull();
    expect(formatLeadOpening("12/03/2019", today)).toBeNull();
  });
});

describe("leadNetworkKey", () => {
  const ig = "https://instagram.com/le_napoli";
  const fb = "https://facebook.com/lenapoli";

  it("range une maison dans une seule case — les compteurs s'additionnent", () => {
    expect(leadNetworkKey(lead({ instagramUrl: ig }))).toBe("instagram");
    expect(leadNetworkKey(lead({ facebookUrl: fb }))).toBe("facebook");
    expect(leadNetworkKey(lead({ instagramUrl: ig, facebookUrl: fb }))).toBe("both");
    expect(leadNetworkKey(lead({}))).toBe("none");
  });

  it("ne compte pas une piste non validée comme un compte, comme le SQL", () => {
    const suggested = lead({ linkSuggestions: { instagramUrl: { url: ig, confidence: "faible", why: "" } } });
    expect(leadNetworkKey(suggested)).toBe("none");
  });
});

describe("lastSocialAt", () => {
  it("rend le plus récent des quatre gestes, comme la colonne générée", () => {
    const row = lead({ igFollowedAt: "2026-09-10T08:00:00Z", fbFollowedAt: "2026-09-14T09:30:00Z", fbLikedAt: "2026-09-14T09:29:00Z" });
    expect(lastSocialAt(row)).toBe("2026-09-14T09:30:00Z");
  });

  it("rend null tant qu'aucun geste n'est fait", () => {
    expect(lastSocialAt(lead({ instagramUrl: "https://instagram.com/le_napoli" }))).toBeNull();
  });
});

describe("parisDayStart", () => {
  it("borne à minuit Paris, pas à minuit UTC — heure d'été", () => {
    // 15/09 à 01h30 Paris = 14/09 23h30 UTC : on est déjà le 15 à Paris.
    const now = new Date("2026-09-14T23:30:00Z");
    expect(parisDayStart(0, now)).toBe("2026-09-14T22:00:00.000Z");
    expect(parisDayStart(6, now)).toBe("2026-09-08T22:00:00.000Z");
  });

  it("suit l'heure d'hiver", () => {
    expect(parisDayStart(0, new Date("2026-12-01T12:00:00Z"))).toBe("2026-11-30T23:00:00.000Z");
  });

  it("ne se décale pas d'une heure le jour du changement d'heure", () => {
    // 25/10/2026 : on passe à l'heure d'hiver à 03h Paris. Minuit était encore en été.
    expect(parisDayStart(0, new Date("2026-10-25T15:00:00Z"))).toBe("2026-10-24T22:00:00.000Z");
  });
});

describe("formatActivityAt", () => {
  const now = new Date("2026-09-15T14:00:00Z");

  it("dit « aujourd'hui » à l'heure de Paris", () => {
    expect(formatActivityAt("2026-09-15T08:32:00Z", now)).toEqual({ text: "aujourd'hui 10:32", today: true });
    // 00h30 à Paris le 15, mais encore le 14 en UTC.
    expect(formatActivityAt("2026-09-14T22:30:00Z", now)?.text).toBe("aujourd'hui 00:30");
  });

  it("dit « hier », puis la date seule", () => {
    expect(formatActivityAt("2026-09-14T16:05:00Z", now)).toEqual({ text: "hier 18:05", today: false });
    expect(formatActivityAt("2026-09-12T10:00:00Z", now)?.text).toBe("12/09");
    expect(formatActivityAt("2025-12-30T10:00:00Z", now)?.text).toBe("30/12/2025");
  });

  it("rend null sans date", () => {
    expect(formatActivityAt(null, now)).toBeNull();
  });
});

describe("pendingLinkSearches", () => {
  const at = "2026-09-15T09:00:00Z";

  it("demande les deux réseaux sur une fiche jamais cherchée", () => {
    expect(pendingLinkSearches(lead({}))).toEqual(["instagram", "facebook"]);
  });

  it("garde Instagram à chercher quand seule la Page Facebook est posée — le bug du 15/09", () => {
    // Avant, poser la Page sortait la fiche de la file : son Instagram n'était
    // plus jamais cherché.
    expect(pendingLinkSearches(lead({ facebookUrl: "https://facebook.com/lenapoli", fbSearchedAt: at, enrichedAt: at }))).toEqual(["instagram"]);
  });

  it("sort la fiche quand chaque réseau est trouvé ou déclaré introuvable", () => {
    expect(pendingLinkSearches(lead({ facebookUrl: "https://facebook.com/lenapoli", igSearchedAt: at }))).toEqual([]);
    expect(pendingLinkSearches(lead({ igSearchedAt: at, fbSearchedAt: at }))).toEqual([]);
  });

  it("ne compte pas une fouille ancienne, faite pour la maison entière, comme une recherche du réseau", () => {
    expect(pendingLinkSearches(lead({ enrichedAt: at }))).toEqual(["instagram", "facebook"]);
  });
});

describe("hasNameOnlySearch", () => {
  const pasta = { name: "Pasta & Focaccia", city: "Capendu", postalCode: "11700" };

  it("refuse le passage du 15/09 : la ville dans la requête, puis un handle deviné", () => {
    expect(hasNameOnlySearch(pasta, ["pasta focaccia capendu", "pastaefocaccia"])).toBe(false);
  });

  it("accepte le nom tapé seul, esperluette et casse comprises", () => {
    expect(hasNameOnlySearch(pasta, ["Pasta & Focaccia"])).toBe(true);
    expect(hasNameOnlySearch(pasta, ["pasta focaccia capendu", "pasta focaccia"])).toBe(true);
  });

  it("refuse le code postal comme la ville, et une requête sans mot du nom", () => {
    expect(hasNameOnlySearch(pasta, ["pasta focaccia 11700"])).toBe(false);
    expect(hasNameOnlySearch(pasta, ["pizzeria"])).toBe(false);
    expect(hasNameOnlySearch(pasta, [])).toBe(false);
  });

  it("ne compte pas les mots génériques du nom comme distinctifs", () => {
    const roma = { name: "Pizzeria Roma", city: "Sète", postalCode: "34200" };
    expect(hasNameOnlySearch(roma, ["pizzeria"])).toBe(false);
    expect(hasNameOnlySearch(roma, ["roma"])).toBe(true);
    expect(hasNameOnlySearch(roma, ["pizzeria roma sete"])).toBe(false);
  });

  it("ne disqualifie pas un mot de la ville qui fait partie du nom", () => {
    const stJean = { name: "Pizza Saint-Jean", city: "Saint-Jean-de-Védas", postalCode: "34430" };
    expect(hasNameOnlySearch(stJean, ["pizza saint jean"])).toBe(true);
    expect(hasNameOnlySearch(stJean, ["pizza saint jean vedas"])).toBe(false);
  });

  it("accepte toute requête sans la ville quand le nom n'a que des mots génériques", () => {
    expect(hasNameOnlySearch({ name: "La Pizzeria", city: "Albi", postalCode: "81000" }, ["la pizzeria"])).toBe(true);
  });
});
