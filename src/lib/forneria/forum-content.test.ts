import { describe, expect, it } from "vitest";
import { BLOG_CATEGORIES } from "./blog-content";
import {
  AVATAR_TONES,
  FORUM_CATEGORY_ICONS,
  FORUM_CATEGORY_TO_BLOG,
  FORUM_DESCRIPTION,
  FORUM_SECTIONS,
  FORUM_TITLE,
  POSTS_PER_PAGE,
  TOPICS_PER_PAGE,
  avatarTone,
  categoryPath,
  forumPath,
  forumSectionLabel,
  initials,
  memberPath,
  pageCount,
  pageOf,
  parsePage,
  relativeDateFr,
  searchPath,
  topicMetaDescription,
  topicPath,
} from "./forum-content";

const CATEGORY_SLUGS = [
  "presentations",
  "ouvrir-une-pizzeria",
  "camion-pizza",
  "pate-farines-empatement",
  "fours-et-materiel",
  "recettes-et-carte",
  "formation-et-reconversion",
  "gestion-et-rentabilite",
  "reglementation-et-hygiene",
  "commande-en-ligne-et-livraison",
  "communication-et-clients",
  "fournisseurs-et-bons-plans",
  "petites-annonces",
  "le-blog-en-discussion",
  "la-pause",
];

describe("libellés du hub", () => {
  it("tient les cibles SEO : titre ≤ 60, description entre 140 et 160", () => {
    expect(FORUM_TITLE.length).toBeLessThanOrEqual(60);
    expect(FORUM_DESCRIPTION.length).toBeGreaterThanOrEqual(140);
    expect(FORUM_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it("garde des pages lisibles", () => {
    expect(TOPICS_PER_PAGE).toBe(25);
    expect(POSTS_PER_PAGE).toBe(20);
  });
});

describe("FORUM_SECTIONS", () => {
  it("expose les quatre sections du check SQL, dans l'ordre de la vie d'un pizzaiolo", () => {
    expect(FORUM_SECTIONS.map((s) => s.value)).toEqual(["demarrer", "metier", "boutique", "communaute"]);
  });

  it("forumSectionLabel rend le libellé, ou la valeur brute si inconnue", () => {
    expect(forumSectionLabel("boutique")).toBe("Faire tourner la boutique");
    expect(forumSectionLabel("demarrer")).toBe("Démarrer");
    expect(forumSectionLabel("inconnue")).toBe("inconnue");
  });
});

describe("catalogue des catégories", () => {
  it("a une icône lucide pour chacune des quinze catégories semées, et pas d'autre", () => {
    expect(Object.keys(FORUM_CATEGORY_ICONS).sort()).toEqual([...CATEGORY_SLUGS].sort());
    for (const slug of CATEGORY_SLUGS) {
      expect(FORUM_CATEGORY_ICONS[slug]).toMatch(/^[A-Z][A-Za-z]+$/);
    }
  });

  it("relie chaque catégorie à une rubrique du blog qui existe", () => {
    const blogValues: string[] = BLOG_CATEGORIES.map((c) => c.value);
    expect(Object.keys(FORUM_CATEGORY_TO_BLOG).sort()).toEqual([...CATEGORY_SLUGS].sort());
    for (const value of Object.values(FORUM_CATEGORY_TO_BLOG)) {
      expect(blogValues).toContain(value);
    }
    expect(FORUM_CATEGORY_TO_BLOG["gestion-et-rentabilite"]).toBe("gestion");
    expect(FORUM_CATEGORY_TO_BLOG["communication-et-clients"]).toBe("marketing");
    expect(FORUM_CATEGORY_TO_BLOG["commande-en-ligne-et-livraison"]).toBe("digital");
    expect(FORUM_CATEGORY_TO_BLOG["reglementation-et-hygiene"]).toBe("reglementation");
    expect(FORUM_CATEGORY_TO_BLOG["la-pause"]).toBe("metier");
  });
});

describe("chemins", () => {
  it("le hub, les membres et la recherche", () => {
    expect(forumPath()).toBe("/forum");
    expect(memberPath("marco-lyon")).toBe("/forum/membres/marco-lyon");
    expect(searchPath("four à bois")).toBe("/forum/recherche?q=four%20%C3%A0%20bois");
    expect(searchPath("   ")).toBe("/forum/recherche");
  });

  it("la page 1 d'une catégorie n'a pas de suffixe, les suivantes si", () => {
    expect(categoryPath("la-pause")).toBe("/forum/la-pause");
    expect(categoryPath("la-pause", 1)).toBe("/forum/la-pause");
    expect(categoryPath("la-pause", 0)).toBe("/forum/la-pause");
    expect(categoryPath("la-pause", 3)).toBe("/forum/la-pause/page/3");
  });

  it("un sujet combine page et ancre de message", () => {
    expect(topicPath("la-pause", "bonjour-a-tous")).toBe("/forum/la-pause/bonjour-a-tous");
    expect(topicPath("la-pause", "bonjour-a-tous", 1)).toBe("/forum/la-pause/bonjour-a-tous");
    expect(topicPath("la-pause", "bonjour-a-tous", 2)).toBe("/forum/la-pause/bonjour-a-tous/page/2");
    expect(topicPath("la-pause", "bonjour-a-tous", undefined, "abc")).toBe("/forum/la-pause/bonjour-a-tous#post-abc");
    expect(topicPath("la-pause", "bonjour-a-tous", 3, "abc")).toBe("/forum/la-pause/bonjour-a-tous/page/3#post-abc");
  });
});

describe("pagination", () => {
  it("pageCount ne descend jamais sous 1 et arrondit au supérieur", () => {
    expect(pageCount(0, 25)).toBe(1);
    expect(pageCount(1, 25)).toBe(1);
    expect(pageCount(25, 25)).toBe(1);
    expect(pageCount(26, 25)).toBe(2);
    expect(pageCount(-3, 25)).toBe(1);
    expect(pageCount(10, 0)).toBe(1);
  });

  it("pageOf : l'ouverture (position 0) est en page 1, la page 1 va jusqu'à perPage - 1", () => {
    expect(pageOf(0, 20)).toBe(1);
    expect(pageOf(19, 20)).toBe(1);
    expect(pageOf(20, 20)).toBe(2);
    expect(pageOf(39, 20)).toBe(2);
    expect(pageOf(40, 20)).toBe(3);
    expect(pageOf(-1, 20)).toBe(1);
  });

  it("parsePage n'accepte qu'un entier positif sans zéro de tête", () => {
    expect(parsePage(undefined)).toBeNull();
    expect(parsePage("")).toBeNull();
    expect(parsePage("1")).toBe(1);
    expect(parsePage("12")).toBe(12);
    expect(parsePage("0")).toBeNull();
    expect(parsePage("-2")).toBeNull();
    expect(parsePage("3a")).toBeNull();
    expect(parsePage("007")).toBeNull();
    expect(parsePage("1.5")).toBeNull();
    expect(parsePage("99999999")).toBeNull();
  });
});

describe("relativeDateFr", () => {
  const now = new Date("2026-09-22T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

  it("passe par chaque palier", () => {
    expect(relativeDateFr(ago(10_000), now)).toBe("à l'instant");
    expect(relativeDateFr(ago(5 * 60_000), now)).toBe("il y a 5 min");
    expect(relativeDateFr(ago(3 * 3_600_000), now)).toBe("il y a 3 h");
    expect(relativeDateFr(ago(26 * 3_600_000), now)).toBe("hier");
    expect(relativeDateFr(ago(4 * 86_400_000), now)).toBe("il y a 4 j");
    expect(relativeDateFr(ago(30 * 86_400_000), now)).toBe("il y a 30 j");
  });

  it("bascule en date pleine française au-delà de trente jours", () => {
    expect(relativeDateFr(ago(45 * 86_400_000), now)).toBe("le 8 août 2026");
    expect(relativeDateFr("2026-03-12T10:00:00Z", now)).toBe("le 12 mars 2026");
  });

  it("une date dans le futur ou illisible ne produit pas de « il y a -2 min »", () => {
    expect(relativeDateFr(new Date(now.getTime() + 120_000).toISOString(), now)).toBe("à l'instant");
    expect(relativeDateFr("pas une date", now)).toBe("");
  });
});

describe("avatars", () => {
  it("initials prend la première lettre des deux premiers mots", () => {
    expect(initials("Pierre Robisson")).toBe("PR");
    expect(initials("marco")).toBe("M");
    expect(initials("jean-luc")).toBe("JL");
    expect(initials("  éric   dupont ")).toBe("ÉD");
    expect(initials("(Marco) Pizza")).toBe("MP");
    expect(initials("Pizza Del Arte")).toBe("PD");
  });

  it("initials rend « ? » quand il n'y a rien à afficher", () => {
    expect(initials("")).toBe("?");
    expect(initials("---")).toBe("?");
  });

  it("avatarTone est stable, borné, et ne colle pas la même teinte à tout le monde", () => {
    expect(avatarTone("marco-lyon")).toBe(avatarTone("marco-lyon"));
    const tones = ["marco", "julie", "pizzaiolo-du-13", "forneria", "a", "b", "c", "d"].map(avatarTone);
    for (const t of tones) {
      expect(Number.isInteger(t)).toBe(true);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(AVATAR_TONES);
    }
    expect(new Set(tones).size).toBeGreaterThan(1);
    expect(avatarTone("")).toBeGreaterThanOrEqual(0);
  });
});

describe("topicMetaDescription", () => {
  it("rend le texte entier normalisé s'il tient", () => {
    expect(topicMetaDescription("Ma pâte\n\n  colle au plan de travail.")).toBe("Ma pâte colle au plan de travail.");
  });

  it("coupe au dernier mot entier avec une ellipse, sans dépasser la limite", () => {
    const text = "La pizza napolitaine demande une longue fermentation et un four très chaud pour bien lever";
    const out = topicMetaDescription(text, 40);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out).toBe("La pizza napolitaine demande une longue…");
    // Coupé en plein mot : on recule au mot précédent.
    expect(topicMetaDescription(text, 37)).toBe("La pizza napolitaine demande une…");
  });

  it("tient la limite par défaut de 160", () => {
    const out = topicMetaDescription("mot ".repeat(100));
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("…")).toBe(true);
  });
});
