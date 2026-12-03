import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../defaults";
import { fmtPrice } from "../format";
import type { MenuItem, PizzeriaConfig, Reservation } from "../types";
import type { OwnerReview } from "../queries";
import {
  colorName,
  prepareAjouterArticles,
  prepareGererFermetures,
  prepareGererReservation,
  prepareModererAvis,
  prepareModifierApparence,
  prepareModifierArticles,
  prepareModifierHoraires,
  prepareModifierReglages,
  prepareModifierTextes,
  prepareOrdonnerCarte,
  preparePoserPhoto,
  preparePrevenirPierre,
} from "./prepare";

const item = (over: Partial<MenuItem>): MenuItem => ({ id: over.name!.toLowerCase(), name: "", type: "pizza", ingredients: "", price: 10, dispo: true, sizes: [], badges: [], position: 0, ...over });
const menu: MenuItem[] = [
  item({ name: "Margherita", price: 10, position: 0 }),
  item({ name: "Calzone", price: 11, sizes: [{ label: "26 cm", price: 11 }, { label: "33 cm", price: 14 }], position: 1 }),
  item({ name: "Reine", price: 12, position: 2 }),
  item({ name: "Tiramisu", type: "dessert", price: 6 }),
];
const config = (over: Partial<PizzeriaConfig> = {}): PizzeriaConfig => ({ ...DEFAULT_CONFIG, id: "p1", slug: "bella", ...over }) as PizzeriaConfig;

describe("prepareModifierArticles", () => {
  it("prépare un changement de prix avec sa ligne avant → après", () => {
    const res = prepareModifierArticles({ changements: [{ article: "margherita", prix: 11 }] }, { menu });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.prepared.payload.items).toEqual([{ id: "margherita", name: "Margherita", patch: { price: 11 }, dispoOnly: false }]);
    expect(res.prepared.need).toBe("menu");
    expect(res.prepared.preview.lines[0]).toMatchObject({ label: "Margherita — prix", after: fmtPrice(11) });
    expect(res.prepared.before).toEqual({ items: [{ id: "margherita", values: { price: 10 } }] });
  });

  it("une rupture seule suffit à la section standard", () => {
    const res = prepareModifierArticles({ changements: [{ article: "Calzone", disponible: false }] }, { menu });
    expect(res.ok && res.prepared.need).toEqual({ any: ["menu", "standard"] });
    expect(res.ok && res.prepared.preview.title).toBe("Mettre « Calzone » en rupture");
  });

  it("respecte les règles des tailles et du prix barré", () => {
    const sized = prepareModifierArticles({ changements: [{ article: "Calzone", prix: 12 }] }, { menu });
    expect(!sized.ok && sized.error).toContain("tailles");
    const was = prepareModifierArticles({ changements: [{ article: "Calzone", prix_barre: 16 }] }, { menu });
    expect(!was.ok && was.error).toContain("prix unique");
    const low = prepareModifierArticles({ changements: [{ article: "Margherita", prix_barre: 9 }] }, { menu });
    expect(!low.ok && low.error).toContain("plus haut");
    const sizes = prepareModifierArticles({ changements: [{ article: "Calzone", tailles: [{ label: "26 cm", price: 12 }, { label: "33 cm", price: 15 }] }] }, { menu });
    expect(sizes.ok && sizes.prepared.payload.items[0].patch).toEqual({ sizes: [{ label: "26 cm", price: 12 }, { label: "33 cm", price: 15 }] });
  });

  it("met en avant entre deux dates ISO, et refuse la 3D hors pizzas, burgers et salades", () => {
    const special = prepareModifierArticles({ changements: [{ article: "Reine", pizza_du_moment: { du: "2026-10-01", au: "2026-10-07" } }] }, { menu });
    expect(special.ok && special.prepared.payload.items[0].patch).toEqual({ special_from: "2026-10-01", special_until: "2026-10-07" });
    const view = prepareModifierArticles({ changements: [{ article: "Tiramisu", vue_3d: true }] }, { menu });
    expect(!view.ok && view.error).toContain("pizzas, les burgers et les salades");
    // Un burger rangé dans les plats se dessine : la 3D se coupe comme celle d'une pizza.
    const withBurger = [...menu, item({ name: "Burger Cheese", type: "plat", ingredients: "Pain burger, steak, cheddar", view3d_enabled: true })];
    const burger = prepareModifierArticles({ changements: [{ article: "Burger Cheese", vue_3d: false }] }, { menu: withBurger, cuisine: "pizzeria" });
    expect(burger.ok && burger.prepared.payload.items[0].patch).toEqual({ view3d_enabled: false });
  });

  it("suggère quand le plat est introuvable, et refuse ce qui ne change rien", () => {
    const missing = prepareModifierArticles({ changements: [{ article: "Diavola", prix: 12 }] }, { menu });
    expect(!missing.ok && missing.error).toContain("Je ne trouve pas « Diavola »");
    const same = prepareModifierArticles({ changements: [{ article: "Margherita", prix: 10 }] }, { menu });
    expect(!same.ok && same.error).toContain("Rien ne change");
  });
});

describe("prepareAjouterArticles", () => {
  it("prend le plus petit prix des tailles et prévient d'un doublon", () => {
    const res = prepareAjouterArticles({ articles: [{ nom: "Reine", categorie: "pizza", ingredients: "tomate, jambon", tailles: [{ label: "26 cm", price: 12 }, { label: "33 cm", price: 15 }], disponible: true }] }, { menu, cuisine: "pizzeria" });
    expect(res.ok && res.prepared.payload.items[0]).toMatchObject({ name: "Reine", price: 12, vat_category: "immediat" });
    expect(res.ok && res.prepared.preview.note).toContain("Il existe déjà « Reine »");
  });
});

describe("prepareOrdonnerCarte", () => {
  it("place les articles cités en tête, les autres à la suite", () => {
    const res = prepareOrdonnerCarte({ categorie: "pizza", ordre: ["Reine"] }, { menu, cuisine: "pizzeria" });
    expect(res.ok && res.prepared.payload.orderedIds).toEqual(["reine", "margherita", "calzone"]);
    const same = prepareOrdonnerCarte({ categorie: "pizza", ordre: ["Margherita"] }, { menu, cuisine: "pizzeria" });
    expect(same.ok).toBe(false);
  });
});

describe("horaires et fermeture", () => {
  const schedule = { lun: { closed: false, slots: [["18:00", "22:00"]] as [string, string][], address: "Place du marché" } };
  it("garde l'adresse du jour et les créneaux d'un jour qu'on ferme", () => {
    const res = prepareModifierHoraires({ jours: [{ jour: "lun", ferme: true, creneaux: [] }] }, { config: config({ schedule }) });
    expect(res.ok && res.prepared.payload.days.lun).toEqual({ closed: true, slots: [["18:00", "22:00"]], address: "Place du marché" });
    expect(res.ok && res.prepared.preview.lines[0]).toMatchObject({ label: "Lundi", before: "18h00–22h00", after: "fermé" });
  });

  it("programme « ce soir » pour aujourd'hui seulement, et compte ce qui est déjà prévu", () => {
    const now = new Date("2026-09-24T16:00:00Z");
    const res = prepareGererFermetures(
      { operation: "programmer", du: "2026-09-24" },
      { config: config({ closures: [] }), now, timezone: "Europe/Paris", orders: [{ slot_date: "2026-9-24", status: "nouvelle" }, { slot_date: "2026-9-25", status: "nouvelle" }], reservations: [{ date: "2026-9-24", status: "confirmee" }] },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.prepared.payload.patch.closures).toEqual([{ id: "2026-09-24_2026-09-24", from: "2026-09-24", until: "2026-09-24", note: "" }]);
    expect(res.prepared.need).toEqual(["reglages"]);
    expect(res.prepared.preview.title).toBe("Fermer aujourd'hui");
    expect(res.prepared.preview.note).toContain("1 commande et 1 réservation");
  });

  it("refuse une date passée ou un chevauchement, et rouvre en arrêtant la fermeture en cours", () => {
    const now = new Date("2026-09-24T16:00:00Z");
    const env = { now, timezone: "Europe/Paris", orders: [], reservations: [] };
    expect(prepareGererFermetures({ operation: "programmer", du: "2026-09-20" }, { ...env, config: config({ closures: [] }) }).ok).toBe(false);
    const holidays = [{ id: "c1", from: "2026-09-20", until: "2026-09-30", note: "" }];
    expect(prepareGererFermetures({ operation: "programmer", du: "2026-09-28" }, { ...env, config: config({ closures: holidays }) }).ok).toBe(false);
    const reopen = prepareGererFermetures({ operation: "rouvrir" }, { ...env, config: config({ closures: holidays, forceClosed: true }) });
    expect(reopen.ok && reopen.prepared.payload.patch).toEqual({ forceClosed: false, closures: [{ id: "c1", from: "2026-09-20", until: "2026-09-23", note: "" }] });
  });
});

describe("prepareModifierReglages", () => {
  it("n'envoie que les clés modifiées, blocs fusionnés", () => {
    const c = config({ deliveryFee: 2, modes: { emporter: true, livraison: false } });
    const res = prepareModifierReglages({ commande_en_ligne: { frais_livraison: 2.5, livraison: true, a_emporter: true } }, { config: c });
    expect(res.ok && res.prepared.payload.patch).toEqual({ deliveryFee: 2.5, modes: { emporter: true, livraison: true } });
    expect(res.ok && res.prepared.need).toEqual(["reglages"]);
    expect(res.ok && res.prepared.preview.lines.map((l) => l.label)).toEqual(["Livraison", "Frais de livraison"]);
  });

  it("exige la section standard pour ses consignes, et prévient d'une vitrine hors ligne", () => {
    const std = prepareModifierReglages({ standard: { consignes: "Pas de livraison le lundi." } }, { config: config() });
    expect(std.ok && std.prepared.need).toEqual(["standard"]);
    const off = prepareModifierReglages({ infos: { vitrine_en_ligne: false } }, { config: config({ published: true }) });
    expect(off.ok && off.prepared.preview.note).toContain("plus visible");
  });
});

describe("prepareModifierApparence", () => {
  it("nomme les couleurs de la palette et pose une pastille", () => {
    expect(colorName("#2f5d3a")).toBe("Basilic (#2F5D3A)");
    const res = prepareModifierApparence({ couleur_principale: "#2F5D3A" }, { config: config({ brandColor: null }) });
    expect(res.ok && res.prepared.preview.lines[0]).toMatchObject({ before: "par défaut", after: "Basilic (#2F5D3A)", swatch: "#2F5D3A" });
    expect(prepareModifierApparence({ afficher_logo: true }, { config: config({ logo: null, logoLight: null }) }).ok).toBe(false);
  });
});

describe("prepareModifierTextes", () => {
  it("écrit l'accroche à la racine et les pages au bon endroit", () => {
    const res = prepareModifierTextes({ textes: [{ champ: "accueil.accroche", valeur: "Pâte maturée 48 h" }, { champ: "concept.titre", valeur: "Notre four" }], sections: [{ section: "equipe.recrutement", afficher: false }] }, { config: config({ tagline: "Ancienne" }) });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.prepared.payload.root).toEqual({ tagline: "Pâte maturée 48 h" });
    expect(res.prepared.payload.pages).toEqual({ concept: { title: "Notre four" }, equipe: { showRecruit: false } });
  });

  it("refuse un texte trop long", () => {
    const res = prepareModifierTextes({ textes: [{ champ: "accueil.bouton", valeur: "x".repeat(60) }], sections: [] }, { config: config() });
    expect(!res.ok && res.error).toContain("40 caractères");
  });
});

describe("prepareGererReservation", () => {
  const now = new Date("2026-09-24T16:00:00Z"); // jeudi 18h à Paris
  it("comprend « demain » et « 20h »", () => {
    const res = prepareGererReservation({ operation: "noter", nom: "Martin", personnes: 4, jour: "demain", heure: "20h", forcer: false }, { reservations: [], now, timezone: "Europe/Paris" });
    expect(res.ok && res.prepared.payload).toMatchObject({ op: "add", date: "2026-9-25", mins: 1200, party: 4 });
  });

  it("refuse une heure passée et une réservation inconnue", () => {
    expect(prepareGererReservation({ operation: "noter", nom: "Martin", personnes: 2, jour: "aujourd'hui", heure: "12h", forcer: false }, { reservations: [], now, timezone: "Europe/Paris" }).ok).toBe(false);
    expect(prepareGererReservation({ operation: "annuler", reservation: "abc", forcer: false }, { reservations: [], now, timezone: "Europe/Paris" }).ok).toBe(false);
  });

  it("prévient que le client n'est pas prévenu", () => {
    const r = { id: "r1", public_ref: "R-1", name: "Julie", party: 2, date: "2026-9-26", mins: 1230, status: "confirmee" } as Reservation;
    const res = prepareGererReservation({ operation: "annuler", reservation: "R-1", forcer: false }, { reservations: [r], now, timezone: "Europe/Paris" });
    expect(res.ok && res.prepared.preview.note).toContain("pas prévenu");
  });
});

describe("prepareModererAvis et preparePrevenirPierre", () => {
  it("passe un avis de masqué à affiché", () => {
    const reviews = [{ id: "a1", ref: "C-12", rating: 5, comment: "Top", commentStatus: "hidden", submittedAt: "", clientName: "Julie", items: [] }] as OwnerReview[];
    const res = prepareModererAvis({ avis: [{ ref: "C-12", statut: "publier" }] }, { reviews });
    expect(res.ok && res.prepared.payload.items).toEqual([{ id: "a1", status: "approved" }]);
  });

  it("n'exige aucune section pour écrire à Pierre", () => {
    const res = preparePrevenirPierre({ message: "Je n'arrive pas à connecter Stancer." });
    expect(res.ok && res.prepared.need).toEqual([]);
  });
});

describe("preparePoserPhoto", () => {
  const photos = new Map([[1, "https://x.supabase.co/storage/v1/object/public/pizzeria-media/assistant/a.webp"]]);
  it("pose une photo sur un plat, avec l'avant et l'après en vignettes", () => {
    const withPhoto = [{ ...menu[0], image_url: "https://x/old.webp", uploaded_image_url: "https://x/old.webp" }, ...menu.slice(1)];
    const res = preparePoserPhoto({ photo: 1, cible: "article", article: "Margherita" }, { photos, menu: withPhoto, team: [], config: config() });
    expect(res.ok && res.prepared.payload).toEqual({ target: "menu", id: "margherita", name: "Margherita", url: photos.get(1) });
    expect(res.ok && res.prepared.preview.image).toEqual({ before: "https://x/old.webp", after: photos.get(1) });
    expect(res.ok && res.prepared.need).toBe("menu");
  });

  it("pose une photo de la vitrine ou le logo, et refuse une photo inconnue", () => {
    const hero = preparePoserPhoto({ photo: 1, cible: "emplacement", emplacement: "hero" }, { photos, menu: [], team: [], config: config({ photos: {} }) });
    expect(hero.ok && hero.prepared.payload).toEqual({ target: "slot", slot: "hero", url: photos.get(1) });
    const logo = preparePoserPhoto({ photo: 1, cible: "logo" }, { photos, menu: [], team: [], config: config() });
    expect(logo.ok && logo.prepared.need).toBe("pages");
    expect(preparePoserPhoto({ photo: 2, cible: "logo" }, { photos, menu: [], team: [], config: config() }).ok).toBe(false);
  });
});
