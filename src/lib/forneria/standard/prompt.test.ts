import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../defaults";
import { fmtPrice } from "../format";
import type { MenuItem, PizzeriaConfig } from "../types";
import { buildFirstMessage, buildSystemPrompt, describeHours, describeNow, horizonSentence, menuKeywords, outOfStock, upsellStep } from "./prompt";

const item = (over: Partial<MenuItem>): MenuItem => ({ id: "x", name: "X", type: "pizza", ingredients: "", price: 10, dispo: true, ...over });
const config: PizzeriaConfig = {
  ...DEFAULT_CONFIG,
  id: "p1",
  slug: "bella",
  name: "Bella Napoli",
  address: "14 rue du Marché, Aix",
  timezone: "Europe/Paris",
  standardVoice: "claire",
  standardInstructions: "Parking gratuit derrière.\nPas de pâte sans gluten.",
  orderHorizonDays: 3,
};
const menu: MenuItem[] = [
  item({ id: "m1", name: "Margherita", ingredients: "tomate, mozzarella, basilic", price: 9.5 }),
  item({ id: "m2", name: "La Reine", sizes: [{ label: "30 cm", price: 11 }, { label: "40 cm", price: 15 }], price: 11 }),
  item({ id: "m3", name: "Diavola", dispo: false, price: 12.5 }),
  item({ id: "m4", name: "Tiramisu", type: "dessert", price: 5 }),
  item({ id: "m5", name: "Pizza de Noël", special_from: "2025-12-01", special_until: "2025-12-31" }),
  item({ id: "s1", name: "Burrata", type: "supplement", price: 2, applies_to: { types: ["pizza"], item_ids: [] } }),
];
const now = new Date(Date.UTC(2026, 8, 22, 17, 5)); // mardi 22/09/2026, 19h05 à Paris
const ctx = { config, menu };

describe("buildSystemPrompt", () => {
  const prompt = buildSystemPrompt(ctx, now);
  it("se présente, situe l'heure locale et l'adresse", () => {
    expect(prompt).toContain("Tu es Claire, l'assistante téléphonique de Bella Napoli, 14 rue du Marché, Aix");
    expect(prompt).toContain("mardi 22 septembre 2026, il est 19h05");
  });
  it("donne les horaires de chaque jour", () => {
    for (const d of ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]) expect(prompt).toContain(`${d} :`);
  });
  it("liste la carte avec les prix et les tailles, met les ruptures à part, tait les articles expirés", () => {
    // fmtPrice pose une espace fine insécable avant le € : on compose l'attendu avec lui.
    expect(prompt).toContain(`- Margherita — ${fmtPrice(9.5)} : tomate, mozzarella, basilic`);
    expect(prompt).toContain(`- La Reine — 30 cm ${fmtPrice(11)} ou 40 cm ${fmtPrice(15)}\n`);
    expect(prompt).toContain(`- Burrata (+${fmtPrice(2)}) : sur pizzas`);
    expect(prompt).toContain("EN RUPTURE aujourd'hui");
    expect(prompt.split("EN RUPTURE")[1]).toContain("- Diavola");
    expect(prompt.split("EN RUPTURE")[0]).not.toContain("- Diavola");
    expect(prompt).not.toContain("Pizza de Noël");
  });
  it("énonce l'horizon, le délai et les consignes telles quelles", () => {
    expect(prompt).toContain("jusqu'au vendredi 25 septembre 2026 inclus (3 jours à l'avance au maximum)");
    expect(prompt).toContain("Délai minimum de préparation : 20 minutes");
    expect(prompt).toContain("Parking gratuit derrière.\nPas de pâte sans gluten.");
  });
  it("ne parle de validation que si la pizzeria l'a demandée", () => {
    expect(prompt).not.toContain("Mode validation");
    expect(buildSystemPrompt({ ...ctx, config: { ...config, standardOrderValidation: true } }, now)).toContain("Mode validation");
  });
  it("signale la fermeture exceptionnelle du jour", () => {
    expect(buildSystemPrompt({ ...ctx, config: { ...config, forceClosed: true } }, now)).toContain("fermeture exceptionnelle aujourd'hui");
  });
  it("ne laisse fuir ni undefined ni NaN", () => {
    expect(prompt).not.toMatch(/undefined|NaN/);
    expect(prompt.length).toBeLessThan(12_000);
  });
  it("impose des réponses courtes, sans rien faire répéter ni redemander", () => {
    expect(prompt).toContain("une phrase par réponse, deux au plus");
    expect(prompt).toContain("Ne répète pas ce que le client vient de dire");
    expect(prompt).toContain("ne redemande JAMAIS ce qu'il a déjà dit");
    expect(prompt).toContain("N'annonce jamais que tu vérifies");
    expect(prompt).not.toMatch(/chiffre par chiffre|répète TOUT/);
  });
  it("fait valider la commande par l'outil, en deux temps, avant de l'annoncer enregistrée", () => {
    expect(prompt).toContain("dis « Je récapitule. » et appelle standard_commander. Ce premier appel n'enregistre rien : il te rend la phrase à faire valider, avec le total");
    expect(prompt).toContain("dès que le client a dit oui, dis « Parfait ! » et rappelle standard_commander avec les mêmes arguments");
    expect(prompt).toContain("tu ne dis jamais « c'est enregistré » avant que l'outil l'ait dit");
  });
  it("interdit de refuser une heure que l'outil n'a pas refusée, et de réciter les heures", () => {
    expect(prompt).toContain("avec heure_souhaitee si le client a donné une heure");
    expect(prompt).toContain("TOUTES les heures libres du jour");
    expect(prompt).toContain("Ne dis jamais qu'une heure est prise ou impossible sans que l'outil l'ait dit");
    expect(prompt).toContain("Ne lis jamais la liste des heures");
    expect(prompt).toContain("ne lui demande pas d'heure, propose-lui la première libre");
  });
  it("ne demande pas le numéro quand celui de l'appelant est connu, le demande quand il est masqué", () => {
    const known = buildSystemPrompt(ctx, now, { callerKnown: true });
    expect(known).toContain("Tu connais déjà le numéro du client : c'est celui d'où il appelle. Ne le demande pas");
    expect(known).not.toContain("Le numéro du client est masqué");
    // Par défaut (test au micro, numéro masqué) : on le demande.
    expect(prompt).toContain("Le numéro du client est masqué");
    expect(prompt).toContain("« À quel numéro peut-on vous joindre ? »");
    expect(known).not.toContain("À quel numéro peut-on vous joindre");
    expect(prompt).not.toContain("Tu connais déjà le numéro du client");
  });
  it("laisse l'outil réclamer la taille : l'agent n'en parle jamais de lui-même", () => {
    expect(prompt).toContain("La taille : n'en parle jamais de toi-même");
    expect(prompt).toContain("standard_commander te le dit : pose alors la question");
    expect(prompt).not.toMatch(/taille unique|taille à demander/);
  });
  it("propose une boisson ou un dessert, une fois, l'article du moment en tête", () => {
    // La carte de test n'a qu'un dessert, pas de boisson : on le cite.
    expect(prompt).toContain("« Avec ça, un dessert ? Par exemple Tiramisu. »");
    expect(prompt).toContain("propose-lui UNE fois");
    expect(prompt).toContain("avec suggere: true");
    const drink = item({ id: "b1", name: "Limonata", type: "boisson", price: 4 });
    expect(upsellStep({ config, menu: [...menu, drink] }, now)).toContain("« Avec ça, une boisson ou un dessert ? Par exemple Tiramisu. »");
    // Un dessert « du moment » passe devant ; une boisson du moment aussi, faute de dessert du moment.
    const special = item({ id: "d2", name: "Panettone", type: "dessert", price: 6, special_from: "2026-09-20", special_until: "2026-09-30" });
    expect(upsellStep({ config, menu: [...menu, drink, special] }, now)).toContain("En ce moment, il y a Panettone.");
    expect(upsellStep({ config, menu: [...menu, { ...drink, special_from: "2026-09-20", special_until: "2026-09-30" }] }, now)).toContain("En ce moment, il y a Limonata.");
    // Fenêtre passée, ou article épuisé : on ne le propose pas.
    expect(upsellStep({ config, menu: [...menu, { ...special, special_until: "2026-09-21" }] }, now)).toContain("Par exemple Tiramisu.");
    expect(upsellStep({ config, menu: [...menu, { ...special, dispo: false }] }, now)).toContain("Par exemple Tiramisu.");
    expect(upsellStep({ config, menu: [drink] }, now)).toContain("« Avec ça, une boisson ? »");
    // Ni boisson ni dessert à la carte : pas de proposition, et l'étape disparaît du prompt.
    const pizzasOnly = menu.filter((m) => m.type === "pizza" || m.type === "supplement");
    expect(upsellStep({ config, menu: pizzasOnly }, now)).toBeNull();
    expect(buildSystemPrompt({ config, menu: pizzasOnly }, now)).not.toContain("Avec ça");
  });
  it("ne pose la question du mode que si le client a le choix", () => {
    expect(prompt).toContain("« À emporter ou en livraison ? »");
    const pickupOnly = buildSystemPrompt({ ...ctx, config: { ...config, modes: { emporter: true, place: true, livraison: false } } }, now);
    expect(pickupOnly).toContain("c'est à emporter, ne pose pas la question");
    expect(pickupOnly).not.toContain("« À emporter ou en livraison ? »");
  });
  it("ne cite que les allergènes relus par le pizzaiolo", () => {
    const withAllergens = buildSystemPrompt(
      {
        config,
        menu: [
          item({ id: "a1", name: "Tartufo", ingredients: "crème de truffe", allergens: ["gluten", "lait"], allergens_confirmed_at: "2026-09-25T10:00:00Z" }),
          item({ id: "a2", name: "Marinara", allergens: [], allergens_confirmed_at: "2026-09-25T10:00:00Z" }),
          item({ id: "a3", name: "Calzone", allergens: ["gluten"], allergens_confirmed_at: null }),
        ],
      },
      now,
    );
    expect(withAllergens).toMatch(/- Tartufo — .* : crème de truffe \[allergènes : gluten, lait\]/);
    expect(withAllergens).toMatch(/- Marinara — .* \[aucun allergène déclaré\]/);
    // Détectés mais pas relus : on ne les annonce pas.
    expect(withAllergens).toMatch(/- Calzone — [^[\n]*\n/);
    expect(withAllergens).toContain("Tu ne cites que les allergènes notés entre crochets");
  });
});

describe("morceaux", () => {
  it("buildFirstMessage tient en une respiration et annonce un assistant automatique", () => {
    expect(buildFirstMessage(ctx)).toBe("Bonjour, Bella Napoli ! Claire, l'assistante vocale automatique. Je vous écoute.");
  });
  it("horizonSentence : aujourd'hui seulement à 0", () => {
    expect(horizonSentence({ timezone: "Europe/Paris", orderHorizonDays: 0 }, now)).toContain("aujourd'hui seulement");
  });
  it("describeHours et describeNow", () => {
    expect(describeHours({ schedule: { lun: { closed: true, slots: [] }, mar: { closed: false, slots: [["11:30", "14:00"]] } } })).toContain("Lundi : fermé");
    expect(describeNow(new Date(Date.UTC(2026, 8, 22, 22, 30)), "Europe/Paris")).toContain("mercredi 23 septembre 2026, il est 0h30");
  });
  it("menuKeywords et outOfStock", () => {
    expect(menuKeywords(menu, 3)).toEqual(["Margherita", "La Reine", "Diavola"]);
    // Les contenances ne se disent pas : on ne les souffle pas à la reconnaissance vocale.
    expect(menuKeywords([item({ name: "Coca-cola 33cl" }), item({ name: "San Pellegrino 50 cl" }), item({ name: "Margherita 33 cm" }), item({ name: "Vin rouge" })])).toEqual(["Coca-cola", "San Pellegrino", "Margherita", "Vin rouge"]);
    expect(outOfStock(menu, now, "Europe/Paris").map((m) => m.name)).toEqual(["Diavola"]);
  });
});
