import { describe, expect, it } from "vitest";
import {
  DEPARTMENTS,
  JOBS_DESCRIPTION,
  JOBS_TITLE,
  JOB_CONTRACTS,
  JOB_ROLES,
  OFFER_VALID_DAYS,
  SALARY_PERIODS,
  cityFromAddress,
  departmentByCode,
  departmentBySlug,
  departmentLabel,
  departmentPath,
  employmentTypeFor,
  formatSalary,
  isOfferOpen,
  jobContractLabel,
  jobRoleLabel,
  jobSlug,
  jobsPath,
  myOffersPath,
  offerPath,
  parsePostalCode,
  publishOfferPath,
  salaryUnitText,
} from "./forum-jobs-content";
import { slugify } from "./slug";

/** Les espaces fines/insécables de fr-FR ramenées à une espace simple. */
const plain = (s: string | null) => s?.replace(/\s/g, " ") ?? null;

describe("libellés du hub emploi", () => {
  it("tient les cibles SEO", () => {
    expect(JOBS_TITLE.length).toBeLessThanOrEqual(60);
    expect(JOBS_DESCRIPTION.length).toBeGreaterThanOrEqual(140);
    expect(JOBS_DESCRIPTION.length).toBeLessThanOrEqual(160);
    expect(OFFER_VALID_DAYS).toBe(30);
  });
});

describe("JOB_ROLES", () => {
  it("expose les huit postes du check SQL avec un slug égal à slugify(label)", () => {
    expect(JOB_ROLES.map((r) => r.value)).toEqual([
      "pizzaiolo",
      "pizzaiolo_confirme",
      "commis",
      "apprenti",
      "livreur",
      "serveur",
      "manager",
      "autre",
    ]);
    for (const role of JOB_ROLES) expect(role.slug).toBe(slugify(role.label));
  });

  it("jobRoleLabel rend le libellé ou la valeur brute", () => {
    expect(jobRoleLabel("commis")).toBe("Commis / aide pizzaiolo");
    expect(jobRoleLabel("serveur")).toBe("Serveur / serveuse");
    expect(jobRoleLabel("x")).toBe("x");
  });
});

describe("contrats et employmentType", () => {
  it("expose les six contrats du check SQL", () => {
    expect(JOB_CONTRACTS.map((c) => c.value)).toEqual(["cdi", "cdd", "extra_saison", "apprentissage", "temps_partiel", "autre"]);
    expect(jobContractLabel("extra_saison")).toBe("Extra / saison");
    expect(jobContractLabel("x")).toBe("x");
  });

  it("traduit chaque contrat dans le vocabulaire Google", () => {
    expect(employmentTypeFor("cdi", "39 h")).toBe("FULL_TIME");
    expect(employmentTypeFor("cdd", "")).toBe("TEMPORARY");
    expect(employmentTypeFor("extra_saison", "")).toBe("TEMPORARY");
    expect(employmentTypeFor("apprentissage", "")).toBe("INTERN");
    expect(employmentTypeFor("temps_partiel", "")).toBe("PART_TIME");
    expect(employmentTypeFor("autre", "")).toBe("OTHER");
    expect(employmentTypeFor("inconnu", "")).toBe("OTHER");
  });

  it("un CDI à temps partiel est PART_TIME", () => {
    expect(employmentTypeFor("cdi", "25 h / semaine, temps partiel")).toBe("PART_TIME");
    expect(employmentTypeFor("cdi", "Temps PARTIEL")).toBe("PART_TIME");
    expect(employmentTypeFor("cdd", "temps partiel")).toBe("TEMPORARY");
  });
});

describe("salaire", () => {
  it("expose les trois périodes et leur unité Google", () => {
    expect(SALARY_PERIODS.map((p) => p.value)).toEqual(["month", "hour", "year"]);
    expect(salaryUnitText("month")).toBe("MONTH");
    expect(salaryUnitText("hour")).toBe("HOUR");
    expect(salaryUnitText("year")).toBe("YEAR");
    expect(salaryUnitText("x")).toBe("MONTH");
  });

  it("formatSalary : fourchette, plancher, plafond, rien", () => {
    expect(plain(formatSalary({ salary_min: 2200, salary_max: 2500, salary_period: "month", salary_gross: true }))).toBe(
      "2 200 – 2 500 € brut / mois",
    );
    expect(plain(formatSalary({ salary_min: 12, salary_max: null, salary_period: "hour", salary_gross: true }))).toBe(
      "à partir de 12 € brut / heure",
    );
    expect(plain(formatSalary({ salary_min: null, salary_max: 2400, salary_period: "month", salary_gross: false }))).toBe(
      "jusqu'à 2 400 € net / mois",
    );
    expect(formatSalary({ salary_min: null, salary_max: null, salary_period: "month", salary_gross: true })).toBeNull();
  });

  it("formatSalary : un montant unique et les décimales à la française", () => {
    expect(plain(formatSalary({ salary_min: 30000, salary_max: 30000, salary_period: "year", salary_gross: true }))).toBe(
      "30 000 € brut / an",
    );
    expect(plain(formatSalary({ salary_min: 12.5, salary_max: null, salary_period: "hour", salary_gross: true }))).toBe(
      "à partir de 12,5 € brut / heure",
    );
  });
});

describe("départements", () => {
  it("liste les 96 préfixes postaux (01–95 avec la Corse en 20, plus 97 outre-mer), sans doublon", () => {
    expect(DEPARTMENTS).toHaveLength(96);
    expect(new Set(DEPARTMENTS.map((d) => d.code)).size).toBe(96);
    expect(new Set(DEPARTMENTS.map((d) => d.slug)).size).toBe(96);
    for (const d of DEPARTMENTS) {
      expect(d.code).toMatch(/^\d{2}$/);
      expect(d.slug).toBe(`${d.code}-${slugify(d.name)}`);
    }
    expect(DEPARTMENTS.map((d) => d.code)).not.toContain("96");
  });

  it("retrouve un département par code ou par slug", () => {
    expect(departmentBySlug("69-rhone")).toEqual({ code: "69", slug: "69-rhone", name: "Rhône" });
    expect(departmentByCode("13")?.slug).toBe("13-bouches-du-rhone");
    expect(departmentByCode("95")?.slug).toBe("95-val-d-oise");
    expect(departmentByCode("01")?.slug).toBe("01-ain");
    expect(departmentByCode("20")?.name).toBe("Corse");
    expect(departmentByCode("97")?.slug).toBe("97-outre-mer");
    expect(departmentBySlug("rhone")).toBeUndefined();
  });

  it("departmentLabel met le code entre parenthèses et tolère l'inconnu", () => {
    expect(departmentLabel("69")).toBe("Rhône (69)");
    expect(departmentLabel("98")).toBe("Département 98");
  });
});

describe("slug et chemins", () => {
  it("jobSlug : poste, ville, département et six caractères de l'id", () => {
    expect(jobSlug({ role: "pizzaiolo", city: "Lyon", postalCode: "69003", id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" })).toBe(
      "pizzaiolo-lyon-69-a1b2c3",
    );
    expect(jobSlug({ role: "commis", city: "Saint-Rémy-de-Provence", postalCode: "13210", id: "ffffffff-0000-0000-0000-000000000000" })).toBe(
      "commis-aide-pizzaiolo-saint-remy-de-provence-13-ffffff",
    );
  });

  it("les chemins de la section emploi", () => {
    expect(jobsPath()).toBe("/forum/emploi");
    expect(offerPath("pizzaiolo-lyon-69-a1b2c3")).toBe("/forum/emploi/pizzaiolo-lyon-69-a1b2c3");
    expect(departmentPath("69-rhone")).toBe("/forum/emploi/departement/69-rhone");
    expect(publishOfferPath()).toBe("/forum/emploi/publier");
    expect(myOffersPath()).toBe("/forum/emploi/mes-annonces");
  });
});

describe("isOfferOpen", () => {
  const now = new Date("2026-09-22T12:00:00Z");

  it("ouverte tant que la validité n'est pas passée", () => {
    expect(isOfferOpen({ status: "open", valid_through: "2026-10-01T00:00:00Z" }, now)).toBe(true);
    expect(isOfferOpen({ status: "open", valid_through: "2026-09-22T12:00:00Z" }, now)).toBe(true);
    expect(isOfferOpen({ status: "open", valid_through: "2026-09-22T11:59:59Z" }, now)).toBe(false);
  });

  it("fermée dès que le statut n'est plus open", () => {
    expect(isOfferOpen({ status: "filled", valid_through: "2026-10-01T00:00:00Z" }, now)).toBe(false);
    expect(isOfferOpen({ status: "expired", valid_through: "2026-10-01T00:00:00Z" }, now)).toBe(false);
    expect(isOfferOpen({ status: "hidden", valid_through: "2026-10-01T00:00:00Z" }, now)).toBe(false);
  });
});

describe("lecture d'une adresse", () => {
  it("parsePostalCode prend le premier groupe de cinq chiffres isolé", () => {
    expect(parsePostalCode("12 rue de la Paix, 75002 Paris")).toBe("75002");
    expect(parsePostalCode("69003 Lyon")).toBe("69003");
    expect(parsePostalCode("Tél 0612345678, 13001 Marseille")).toBe("13001");
    expect(parsePostalCode("sans code")).toBeNull();
    expect(parsePostalCode(null)).toBeNull();
    expect(parsePostalCode(undefined)).toBeNull();
  });

  it("cityFromAddress prend ce qui suit le code postal jusqu'à la virgule", () => {
    expect(cityFromAddress("12 rue de la Paix, 75002 Paris, France")).toBe("Paris");
    expect(cityFromAddress("69003 Lyon")).toBe("Lyon");
    expect(cityFromAddress("4 place X, 13210 Saint-Rémy-de-Provence")).toBe("Saint-Rémy-de-Provence");
    expect(cityFromAddress("12 rue sans code")).toBeNull();
    expect(cityFromAddress("75002")).toBeNull();
    expect(cityFromAddress(null)).toBeNull();
  });
});
