import { describe, expect, it } from "vitest";
import {
  RESERVED_USERNAMES,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_RE,
  anonymizedUsername,
  isValidUsername,
  normalizeUsername,
  safeRelativePath,
  suggestUsername,
  usernameError,
} from "./forum-username";

describe("normalizeUsername", () => {
  it("met en minuscules, retire les accents et remplace espaces et points par des tirets", () => {
    expect(normalizeUsername("Éric.Dupont")).toBe("eric-dupont");
    expect(normalizeUsername("Jean Luc  Pizza")).toBe("jean-luc-pizza");
    expect(normalizeUsername("Pâte À Pizza")).toBe("pate-a-pizza");
  });

  it("supprime le reste, écrase les séries et nettoie les bouts", () => {
    expect(normalizeUsername("marco!@#lyon")).toBe("marcolyon");
    expect(normalizeUsername("--marco__lyon--")).toBe("marco_lyon");
    expect(normalizeUsername("marco---lyon")).toBe("marco-lyon");
    expect(normalizeUsername("_.marco.")).toBe("marco");
  });

  it("coupe à 30 sans finir sur un tiret", () => {
    const long = normalizeUsername("abcdefghij abcdefghij abcdefghij abcdefghij");
    expect(long).toBe("abcdefghij-abcdefghij-abcdefgh");
    expect(long.length).toBeLessThanOrEqual(USERNAME_MAX);
    // 29 caractères puis un tiret en position 30 : la coupe le laisserait au bout.
    expect(normalizeUsername("abcdefghijabcdefghijabcdefghi-x")).toBe("abcdefghijabcdefghijabcdefghi");
  });

  it("rend une chaîne vide pour une saisie sans rien d'exploitable", () => {
    expect(normalizeUsername("")).toBe("");
    expect(normalizeUsername("!!! ???")).toBe("");
  });
});

describe("isValidUsername / usernameError", () => {
  it("la regex est le miroir du check SQL", () => {
    expect(USERNAME_RE.source).toBe("^[a-z0-9][a-z0-9_-]{1,28}[a-z0-9]$");
    expect(USERNAME_MIN).toBe(3);
    expect(USERNAME_MAX).toBe(30);
  });

  it("accepte un pseudo propre", () => {
    expect(isValidUsername("marco-lyon")).toBe(true);
    expect(isValidUsername("m_1")).toBe(true);
    expect(usernameError("marco-lyon")).toBeNull();
  });

  it("refuse trop court, trop long, caractères interdits, bouts en tiret", () => {
    expect(isValidUsername("ab")).toBe(false);
    expect(usernameError("ab")).toMatch(/au moins 3/);
    expect(isValidUsername("a".repeat(31))).toBe(false);
    expect(usernameError("a".repeat(31))).toMatch(/au plus 30/);
    expect(isValidUsername("Marco")).toBe(false);
    expect(isValidUsername("éric")).toBe(false);
    expect(usernameError("éric")).toMatch(/lettres minuscules/);
    expect(isValidUsername("-marco")).toBe(false);
    expect(isValidUsername("marco_")).toBe(false);
  });

  it("refuse les pseudos réservés, en le disant", () => {
    for (const reserved of ["forneria", "admin", "pierre", "forum", "emploi", "membre"]) {
      expect(RESERVED_USERNAMES.has(reserved)).toBe(true);
      expect(isValidUsername(reserved)).toBe(false);
      expect(usernameError(reserved)).toBe("Ce pseudo est réservé.");
    }
  });
});

describe("suggestUsername", () => {
  it("part de la partie locale de l'email, sans l'étiquette +tag", () => {
    expect(suggestUsername("marco.lyon@gmail.com")).toBe("marco-lyon");
    expect(suggestUsername("Julie+forum@pizza.fr")).toBe("julie");
  });

  it("complète un pseudo trop court avec « pizzaiolo »", () => {
    expect(suggestUsername("a@x.fr")).toBe("apizzaiolo");
    expect(suggestUsername("jo@x.fr")).toBe("jopizzaiolo");
  });

  it("dérive un pseudo réservé avec « -pizza »", () => {
    expect(suggestUsername("pierre+news@x.fr")).toBe("pierre-pizza");
    expect(suggestUsername("Admin@x.fr")).toBe("admin-pizza");
  });

  it("rend toujours un pseudo valide, quoi qu'on lui donne", () => {
    for (const email of ["", "@", "!!!@x.fr", "a".repeat(60) + "@x.fr", "___@x.fr", "pas-un-email"]) {
      const suggested = suggestUsername(email);
      expect(isValidUsername(suggested), `pour « ${email} » → « ${suggested} »`).toBe(true);
    }
    expect(suggestUsername("")).toBe("pizzaiolo");
  });
});

describe("safeRelativePath", () => {
  it("accepte un chemin du site avec query et ancre", () => {
    expect(safeRelativePath("/forum/x?y=1#z")).toBe("/forum/x?y=1#z");
    expect(safeRelativePath("/")).toBe("/");
  });

  it("refuse tout ce qui sort du site ou que les navigateurs lisent différemment", () => {
    expect(safeRelativePath("//evil.fr")).toBeNull();
    expect(safeRelativePath("https://evil.fr")).toBeNull();
    expect(safeRelativePath("/a b")).toBeNull();
    expect(safeRelativePath("/a\nb")).toBeNull();
    expect(safeRelativePath("/a\\b")).toBeNull();
    expect(safeRelativePath("javascript:alert(1)")).toBeNull();
    expect(safeRelativePath("forum")).toBeNull();
    expect(safeRelativePath("")).toBeNull();
    expect(safeRelativePath("/" + "a".repeat(500))).toBeNull();
  });

  it("refuse ce qui n'est pas une chaîne", () => {
    expect(safeRelativePath(undefined)).toBeNull();
    expect(safeRelativePath(null)).toBeNull();
    expect(safeRelativePath(42)).toBeNull();
    expect(safeRelativePath(["/forum"])).toBeNull();
  });
});

describe("anonymizedUsername", () => {
  it("dérive six hexadécimaux de l'id, en minuscules", () => {
    expect(anonymizedUsername("A1B2C3D4-e5f6-7890-abcd-ef1234567890")).toBe("membre-a1b2c3");
    expect(anonymizedUsername("0f0f0f0f-0000-0000-0000-000000000000")).toBe("membre-0f0f0f");
  });

  it("produit un nom qu'aucun membre vivant ne peut porter mais qui reste un pseudo valide de forme", () => {
    const name = anonymizedUsername("a1b2c3d4-e5f6-7890-abcd-ef1234567890");
    expect(USERNAME_RE.test(name)).toBe(true);
  });
});
