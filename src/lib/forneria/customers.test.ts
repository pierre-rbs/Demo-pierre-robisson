import { describe, expect, it } from "vitest";
import {
  aggregateCustomers,
  customerKey,
  monthlyRevenue,
  normalizePhoneFR,
  phoneToE164FR,
  isFrenchMobile,
  orderCountByWeekday,
  peakOrderMoment,
  revenueByWeekday,
  splitClientName,
  toCustomersCsv,
  weeklyRevenue,
  type CustomerAgg,
  type InsightOrder,
} from "./customers";

const order = (over: Partial<InsightOrder>): InsightOrder => ({
  id: "o1",
  public_ref: "#1001",
  client_name: "Giulia Rossi",
  first_name: "Giulia",
  last_name: "Rossi",
  phone: "06 12 34 56 78",
  email: "giulia@email.fr",
  items: [{ name: "Margherita", qty: 1 }],
  total: 12,
  mode: "emporter",
  status: "remise",
  marketing_consent: true,
  created_at: "2026-07-01T18:00:00+02:00",
  ...over,
});

describe("normalizePhoneFR", () => {
  it("normalise les formats français courants vers 10 chiffres", () => {
    expect(normalizePhoneFR("06 12 34 56 78")).toBe("0612345678");
    expect(normalizePhoneFR("06.12.34-56.78")).toBe("0612345678");
    expect(normalizePhoneFR("0612345678")).toBe("0612345678");
    expect(normalizePhoneFR("+33 6 12 34 56 78")).toBe("0612345678");
    expect(normalizePhoneFR("0033612345678")).toBe("0612345678");
  });
  it("rejette ce qui n'est pas un numéro français valide", () => {
    expect(normalizePhoneFR("1234")).toBeNull();
    expect(normalizePhoneFR("")).toBeNull();
    expect(normalizePhoneFR(null)).toBeNull();
    expect(normalizePhoneFR(undefined)).toBeNull();
    expect(normalizePhoneFR("+1 415 555 0100")).toBeNull();
    expect(normalizePhoneFR("06 12 34 56")).toBeNull();
  });
});

describe("splitClientName", () => {
  it("coupe au premier espace : prénom puis reste en nom", () => {
    expect(splitClientName("Giulia Rossi")).toEqual({ firstName: "Giulia", lastName: "Rossi" });
    expect(splitClientName("Jean de La Fontaine")).toEqual({ firstName: "Jean", lastName: "de La Fontaine" });
  });
  it("token unique = prénom seul, vide = rien", () => {
    expect(splitClientName("Giulia")).toEqual({ firstName: "Giulia", lastName: "" });
    expect(splitClientName("  ")).toEqual({ firstName: "", lastName: "" });
    expect(splitClientName(null)).toEqual({ firstName: "", lastName: "" });
  });
});

describe("customerKey", () => {
  it("préfère le téléphone normalisé, insensible au format", () => {
    expect(customerKey("+33 6 12 34 56 78", "a@b.fr")).toBe("p:0612345678");
    expect(customerKey("06 12 34 56 78", null)).toBe("p:0612345678");
  });
  it("numéro étranger : chiffres bruts (identité stable quand même)", () => {
    expect(customerKey("+1 415 555 0100", null)).toBe("p:14155550100");
  });
  it("retombe sur l'email en minuscules, sinon null", () => {
    expect(customerKey(null, "Giulia@Email.FR")).toBe("e:giulia@email.fr");
    expect(customerKey("12", "pas-un-email")).toBeNull();
    expect(customerKey(null, null)).toBeNull();
  });
});

describe("aggregateCustomers", () => {
  it("fusionne un même téléphone écrit différemment", () => {
    const out = aggregateCustomers([
      order({ id: "a", phone: "06 12 34 56 78", total: 10 }),
      order({ id: "b", phone: "+33612345678", total: 15, created_at: "2026-07-02T19:00:00+02:00" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].orderCount).toBe(2);
    expect(out[0].totalSpent).toBe(25);
    expect(out[0].avgBasket).toBe(12.5);
    expect(out[0].phone).toBe("0612345678");
    expect(out[0].lastOrderAt).toBe("2026-07-02T19:00:00+02:00");
  });

  it("exclut les commandes annulées des montants mais garde leurs coordonnées", () => {
    const out = aggregateCustomers([order({ id: "a", status: "annulee", total: 99 })]);
    expect(out).toHaveLength(1);
    expect(out[0].orderCount).toBe(0);
    expect(out[0].totalSpent).toBe(0);
    expect(out[0].orders).toHaveLength(0);
    expect(out[0].firstName).toBe("Giulia");
  });

  it("le dernier consentement non-null gagne, null ne l'écrase pas", () => {
    const out = aggregateCustomers([
      order({ id: "a", marketing_consent: true, created_at: "2026-06-01T18:00:00+02:00" }),
      order({ id: "b", marketing_consent: false, created_at: "2026-06-10T18:00:00+02:00" }),
      order({ id: "c", marketing_consent: null, created_at: "2026-06-20T18:00:00+02:00" }),
    ]);
    expect(out[0].marketingConsent).toBe(false);
  });

  it("pizza préférée = quantité cumulée maximale", () => {
    const out = aggregateCustomers([
      order({ id: "a", items: [{ name: "Margherita", qty: 1 }, { name: "Regina", qty: 2 }] }),
      order({ id: "b", items: [{ name: "Margherita", qty: 3 }], created_at: "2026-07-02T18:00:00+02:00" }),
    ]);
    expect(out[0].favoriteItem).toBe("Margherita");
  });

  it("commande legacy sans first_name : le nom est splitté depuis client_name", () => {
    const out = aggregateCustomers([order({ first_name: null, last_name: null, client_name: "Marco Bianchi" })]);
    expect(out[0].firstName).toBe("Marco");
    expect(out[0].lastName).toBe("Bianchi");
  });

  it("les réservations comptent en réservations, pas en dépenses, et comblent l'email", () => {
    const out = aggregateCustomers(
      [order({ email: null })],
      [{ name: "Giulia Rossi", phone: "0612345678", email: "resa@email.fr", created_at: "2026-07-03T12:00:00+02:00" }],
    );
    expect(out).toHaveLength(1);
    expect(out[0].reservationCount).toBe(1);
    expect(out[0].totalSpent).toBe(12);
    expect(out[0].email).toBe("resa@email.fr");
  });

  it("un client sans téléphone exploitable ni email est exclu du carnet", () => {
    const out = aggregateCustomers([order({ phone: "12", email: null })]);
    expect(out).toHaveLength(0);
  });

  it("trie par total dépensé décroissant", () => {
    const out = aggregateCustomers([
      order({ id: "a", phone: "0611111111", total: 10 }),
      order({ id: "b", phone: "0622222222", total: 50 }),
    ]);
    expect(out.map((c) => c.totalSpent)).toEqual([50, 10]);
  });
});

describe("toCustomersCsv", () => {
  const row: CustomerAgg = {
    key: "p:0612345678",
    firstName: "Giulia",
    lastName: "Rossi",
    phone: "0612345678",
    email: "giulia@email.fr",
    marketingConsent: true,
    orderCount: 3,
    totalSpent: 45.5,
    avgBasket: 45.5 / 3,
    lastOrderAt: "2026-07-02T19:00:00+02:00",
    reservationCount: 0,
    favoriteItem: "Margherita",
    orders: [],
  };

  it("BOM UTF-8, séparateur ; et montants à virgule (Excel FR)", () => {
    const csv = toCustomersCsv([row]);
    expect(csv.startsWith("﻿")).toBe(true);
    const [header, line] = csv.slice(1).split("\n");
    expect(header).toBe("prenom;nom;telephone;email;nb_commandes;total_depense;panier_moyen;derniere_commande;pizza_preferee;consentement_marketing");
    expect(line).toBe("Giulia;Rossi;0612345678;giulia@email.fr;3;45,50;15,17;02/07/2026;Margherita;oui");
  });

  it("échappe les valeurs contenant ; ou guillemets", () => {
    const csv = toCustomersCsv([{ ...row, lastName: 'Rossi; dite "Giu"', favoriteItem: null }]);
    expect(csv).toContain('"Rossi; dite ""Giu"""');
  });

  it("consentement : oui / non / inconnu", () => {
    const mk = (v: boolean | null) => toCustomersCsv([{ ...row, marketingConsent: v }]).trim().split("\n")[1].split(";").pop();
    expect(mk(true)).toBe("oui");
    expect(mk(false)).toBe("non");
    expect(mk(null)).toBe("inconnu");
  });
});

describe("séries temporelles", () => {
  const now = new Date("2026-07-24T12:00:00+02:00"); // vendredi
  const orders = [
    order({ total: 100, created_at: "2026-07-20T19:00:00+02:00" }), // lundi, semaine courante
    order({ total: 50, created_at: "2026-07-13T19:00:00+02:00" }), // semaine précédente
    order({ total: 30, created_at: "2026-06-05T19:00:00+02:00" }), // juin
    order({ total: 999, status: "annulee", created_at: "2026-07-20T20:00:00+02:00" }), // ignorée
  ];

  it("weeklyRevenue : n semaines lundi→dimanche, annulées exclues", () => {
    const weeks = weeklyRevenue(orders, 8, now);
    expect(weeks).toHaveLength(8);
    expect(weeks[7]).toEqual({ label: "20/07", total: 100 });
    expect(weeks[6]).toEqual({ label: "13/07", total: 50 });
  });

  it("monthlyRevenue : n mois, mois courant inclus", () => {
    const months = monthlyRevenue(orders, 6, now);
    expect(months).toHaveLength(6);
    expect(months[5].total).toBe(150);
    expect(months[4].total).toBe(30);
    expect(months[4].label).toContain("juin");
  });

  it("revenueByWeekday : moyenne par jour AVEC commandes, lundi d'abord", () => {
    const byDay = revenueByWeekday([
      order({ total: 100, created_at: "2026-07-13T19:00:00+02:00" }), // lundi
      order({ total: 50, created_at: "2026-07-20T19:00:00+02:00" }), // lundi suivant
      order({ total: 20, created_at: "2026-07-21T19:00:00+02:00" }), // mardi
    ]);
    expect(byDay[0]).toEqual({ label: "Lundi", total: 150, days: 2, avg: 75 });
    expect(byDay[1]).toEqual({ label: "Mardi", total: 20, days: 1, avg: 20 });
    expect(byDay[2].days).toBe(0);
  });

  it("orderCountByWeekday : comptage dans le fuseau de la pizzeria, annulées exclues", () => {
    const byDay = orderCountByWeekday(
      [
        // 22h30 UTC un vendredi = samedi 00h30 à Paris (été) : compte pour samedi.
        order({ created_at: "2026-07-17T22:30:00Z" }),
        order({ created_at: "2026-07-17T15:00:00Z" }), // vendredi 17h Paris
        order({ created_at: "2026-07-17T16:00:00Z" }), // vendredi 18h Paris
        order({ status: "annulee", created_at: "2026-07-17T16:30:00Z" }),
      ],
      "Europe/Paris",
    );
    expect(byDay[4]).toEqual({ label: "Ven", count: 2 });
    expect(byDay[5]).toEqual({ label: "Sam", count: 1 });
  });

  it("peakOrderMoment : jour le plus chargé puis heure de pointe de ce jour, en heure locale", () => {
    const peak = peakOrderMoment(
      [
        order({ created_at: "2026-07-17T17:10:00Z" }), // vendredi 19h10 Paris
        order({ created_at: "2026-07-17T17:40:00Z" }), // vendredi 19h40 Paris
        order({ created_at: "2026-07-10T12:00:00Z" }), // vendredi 14h Paris
        order({ created_at: "2026-07-14T17:30:00Z" }), // mardi
      ],
      "Europe/Paris",
    );
    expect(peak).toEqual({ dayLabel: "vendredi", hour: 19, count: 3 });
  });

  it("peakOrderMoment : null sans commandes", () => {
    expect(peakOrderMoment([])).toBeNull();
    expect(peakOrderMoment([order({ status: "annulee" })])).toBeNull();
  });
});

describe("phoneToE164FR / isFrenchMobile", () => {
  it("convertit tout numéro français reconnu en E.164", () => {
    expect(phoneToE164FR("06 12 34 56 78")).toBe("+33612345678");
    expect(phoneToE164FR("+33 6 12 34 56 78")).toBe("+33612345678");
    expect(phoneToE164FR("0033412345678")).toBe("+33412345678");
    expect(phoneToE164FR("+41 22 000 00 00")).toBeNull();
    expect(phoneToE164FR("")).toBeNull();
  });
  it("ne tient pour mobile que les 06/07", () => {
    expect(isFrenchMobile("+33612345678")).toBe(true);
    expect(isFrenchMobile("+33712345678")).toBe(true);
    expect(isFrenchMobile("+33412345678")).toBe(false);
    expect(isFrenchMobile(null)).toBe(false);
  });
});
