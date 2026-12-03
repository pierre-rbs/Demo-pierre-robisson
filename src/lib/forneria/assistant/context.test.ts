import { describe, expect, it } from "vitest";
import { tenantBlock, turnContext } from "./context";

const base = {
  pizzeriaName: "Bella Napoli",
  cuisineLabel: "Pizzeria",
  siteUrl: "forneria.fr/bella-napoli",
  published: true,
  userName: "Marco",
  role: "owner" as const,
  sections: [],
  isAdmin: false,
  standardEnabled: false,
};

describe("tenantBlock", () => {
  it("présente le propriétaire", () => {
    const block = tenantBlock(base);
    expect(block).toContain("Nom : Bella Napoli (pizzeria)");
    expect(block).toContain("Marco, qui en est propriétaire");
    expect(block).toContain("pas activé");
  });

  it("liste les sections d'un collaborateur, dans l'ordre du tableau de bord", () => {
    const block = tenantBlock({ ...base, role: "member", userName: "Julie", sections: ["menu", "commandes"] });
    expect(block).toContain("Sections ouvertes à ce compte : Commandes, Ma carte.");
  });

  it("prévient quand l'admin agit sur le site d'un client", () => {
    expect(tenantBlock({ ...base, isAdmin: true })).toContain("l'équipe Forneria");
  });
});

describe("turnContext", () => {
  it("donne l'heure, la page, la vitrine, les cartes traitées et les photos", () => {
    const ctx = turnContext({
      now: new Date("2026-09-24T16:42:00Z"),
      timezone: "Europe/Paris",
      page: "Ma carte",
      openStatus: "ouverte",
      resolved: [{ title: "Changer un prix", status: "done" }, { title: "Retirer la Calzone", status: "cancelled" }],
      photos: [2],
    });
    expect(ctx).toContain("il est 18h42");
    expect(ctx).toContain("Page ouverte : Ma carte.");
    expect(ctx).toContain("« Changer un prix » : validée, c'est fait.");
    expect(ctx).toContain("« Retirer la Calzone » : annulée par le pizzaiolo.");
    expect(ctx).toContain("Photos jointes à ce message : Photo 2.");
    expect(ctx.startsWith("<contexte>")).toBe(true);
  });
});
