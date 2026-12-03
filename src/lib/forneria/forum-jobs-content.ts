/**
 * Forneria — helpers purs de la section Emploi du forum (forneria.fr/forum/emploi) :
 * catalogues des postes, contrats et périodes de salaire, départements,
 * slugs, chemins, validité d'une annonce et lecture d'une adresse. Module
 * sans "use client" ni server-only : le formulaire de publication (selects,
 * aperçu du salaire) et les pages publiques (JSON-LD JobPosting, sitemap)
 * lisent les mêmes catalogues.
 *
 * Les valeurs des catalogues sont celles des checks SQL de forum_job_offer
 * (role, contract, salary_period, contact_mode) : une valeur ajoutée ici
 * sans migration serait refusée à l'insert.
 */
import { slugify } from "./slug";

/** Titre, description et H1 du hub /forum/emploi — partagés avec le JSON-LD
 *  et le sitemap pour la même raison que FORUM_TITLE. */
export const JOBS_TITLE = "Emploi pizzaiolo : les offres des pizzerias de France";
export const JOBS_DESCRIPTION =
  "Pizzaiolo, commis, apprenti, livreur : les pizzerias recrutent ici, sans intermédiaire. Publie ton annonce gratuitement ou postule directement auprès du patron.";
export const JOBS_H1 = "Offres d'emploi pizzaiolo";

/** Durée de vie d'une annonce, en jours : le trigger SQL refuse un
 *  valid_through au-delà de 31 jours, on vise 30 pour garder une marge. */
export const OFFER_VALID_DAYS = 30;

/* ------------------------------------------------------------------------- */
/* Postes                                                                     */
/* ------------------------------------------------------------------------- */

/**
 * Les postes qu'une pizzeria recrute. `slug` est la forme URL du libellé —
 * il entre dans le slug de l'annonce (« commis-aide-pizzaiolo-lyon-69-… »)
 * et dans les filtres — gardé en dur pour que le type soit un union littéral,
 * mais il DOIT rester égal à slugify(label) : un test le vérifie.
 */
export const JOB_ROLES = [
  { value: "pizzaiolo", label: "Pizzaiolo", slug: "pizzaiolo" },
  { value: "pizzaiolo_confirme", label: "Pizzaiolo confirmé", slug: "pizzaiolo-confirme" },
  { value: "commis", label: "Commis / aide pizzaiolo", slug: "commis-aide-pizzaiolo" },
  { value: "apprenti", label: "Apprenti pizzaiolo", slug: "apprenti-pizzaiolo" },
  { value: "livreur", label: "Livreur", slug: "livreur" },
  { value: "serveur", label: "Serveur / serveuse", slug: "serveur-serveuse" },
  { value: "manager", label: "Manager / responsable", slug: "manager-responsable" },
  { value: "autre", label: "Autre poste", slug: "autre-poste" },
] as const;

export type JobRole = (typeof JOB_ROLES)[number]["value"];

export function jobRoleLabel(value: string): string {
  return JOB_ROLES.find((r) => r.value === value)?.label ?? value;
}

/* ------------------------------------------------------------------------- */
/* Contrats                                                                   */
/* ------------------------------------------------------------------------- */

/** Les valeurs d'employmentType que Google accepte sur un JobPosting. */
export type EmploymentType = "FULL_TIME" | "PART_TIME" | "TEMPORARY" | "INTERN" | "OTHER";

/**
 * Les contrats, avec leur traduction dans le vocabulaire de Google : un CDD
 * et un extra sont tous deux TEMPORARY, l'apprentissage est INTERN (c'est la
 * case que Google prévoit pour l'alternance), le temps partiel PART_TIME.
 */
export const JOB_CONTRACTS = [
  { value: "cdi", label: "CDI", employmentType: "FULL_TIME" },
  { value: "cdd", label: "CDD", employmentType: "TEMPORARY" },
  { value: "extra_saison", label: "Extra / saison", employmentType: "TEMPORARY" },
  { value: "apprentissage", label: "Apprentissage / alternance", employmentType: "INTERN" },
  { value: "temps_partiel", label: "Temps partiel", employmentType: "PART_TIME" },
  { value: "autre", label: "Autre contrat", employmentType: "OTHER" },
] as const satisfies readonly { value: string; label: string; employmentType: EmploymentType }[];

export type JobContract = (typeof JOB_CONTRACTS)[number]["value"];

export function jobContractLabel(value: string): string {
  return JOB_CONTRACTS.find((c) => c.value === value)?.label ?? value;
}

/**
 * L'employmentType d'une annonce. Un CDI dont le temps de travail mentionne
 * « partiel » (« 25 h / semaine, temps partiel ») est PART_TIME et non
 * FULL_TIME : le contrat dit la durée, le temps de travail dit le volume, et
 * c'est le volume que Google affiche au candidat.
 */
export function employmentTypeFor(contract: string, workTime: string): EmploymentType {
  if (contract === "cdi" && /partiel/i.test(workTime)) return "PART_TIME";
  return JOB_CONTRACTS.find((c) => c.value === contract)?.employmentType ?? "OTHER";
}

/* ------------------------------------------------------------------------- */
/* Salaire                                                                    */
/* ------------------------------------------------------------------------- */

/** `label` est ce que montre le select du formulaire (le brut est la norme
 *  d'une annonce) ; `per` sert à recomposer « net / mois » quand l'annonce
 *  est en net ; `unitText` est le vocabulaire Google. */
export const SALARY_PERIODS = [
  { value: "month", label: "brut / mois", per: "mois", unitText: "MONTH" },
  { value: "hour", label: "brut / heure", per: "heure", unitText: "HOUR" },
  { value: "year", label: "brut / an", per: "an", unitText: "YEAR" },
] as const;

export type SalaryPeriod = (typeof SALARY_PERIODS)[number]["value"];
export type SalaryUnitText = (typeof SALARY_PERIODS)[number]["unitText"];

export function salaryUnitText(period: string): SalaryUnitText {
  return SALARY_PERIODS.find((p) => p.value === period)?.unitText ?? "MONTH";
}

/** fr-FR sépare les milliers d'une espace fine insécable (U+202F) : « 2 200 »
 *  ne se coupe pas en fin de ligne. Deux décimales maximum, sans en forcer
 *  (« 12,5 € brut / heure », pas « 12,50 »). */
const AMOUNT = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/**
 * Le salaire tel qu'on l'affiche sur la carte et la fiche : « 2 200 – 2 500 €
 * brut / mois », « à partir de 12 € brut / heure », « jusqu'à 2 400 € net /
 * mois », ou null quand rien n'est renseigné — la carte n'affiche alors pas
 * de ligne salaire plutôt qu'un « non précisé » qui prend la place.
 * L'espace avant « € » est insécable, comme la typographie française le veut.
 */
export function formatSalary(offer: {
  salary_min: number | null;
  salary_max: number | null;
  salary_period: string;
  salary_gross: boolean;
}): string | null {
  const { salary_min: min, salary_max: max } = offer;
  if (min == null && max == null) return null;
  const per = SALARY_PERIODS.find((p) => p.value === offer.salary_period)?.per ?? "mois";
  const suffix = ` € ${offer.salary_gross ? "brut" : "net"} / ${per}`;
  if (min != null && max != null) {
    return min === max ? `${AMOUNT.format(min)}${suffix}` : `${AMOUNT.format(min)} – ${AMOUNT.format(max)}${suffix}`;
  }
  if (min != null) return `à partir de ${AMOUNT.format(min)}${suffix}`;
  return `jusqu'à ${AMOUNT.format(max as number)}${suffix}`;
}

/* ------------------------------------------------------------------------- */
/* Départements                                                               */
/* ------------------------------------------------------------------------- */

/**
 * Les départements tels que la base les connaît : `department` est calculé
 * par left(postal_code, 2), donc deux chiffres et rien d'autre. Conséquences
 * assumées : la Corse (2A/2B) n'est qu'une entrée « 20 », et tout l'outre-mer
 * (971…976) se retrouve sous « 97 ». Cent une collectivités administratives
 * deviennent 96 préfixes postaux — c'est le découpage d'un candidat qui
 * cherche « près de chez moi », pas celui de l'INSEE.
 *
 * Le slug « 69-rhone » porte le code en tête : deux départements peuvent
 * partager un nom (Loire / Haute-Loire ne se confondent pas, mais « 2 »
 * apparaîtrait sinon nulle part pour la Corse), et le code est ce que les
 * gens tapent.
 */
const DEPARTMENT_NAMES: readonly (readonly [string, string])[] = [
  ["01", "Ain"],
  ["02", "Aisne"],
  ["03", "Allier"],
  ["04", "Alpes-de-Haute-Provence"],
  ["05", "Hautes-Alpes"],
  ["06", "Alpes-Maritimes"],
  ["07", "Ardèche"],
  ["08", "Ardennes"],
  ["09", "Ariège"],
  ["10", "Aube"],
  ["11", "Aude"],
  ["12", "Aveyron"],
  ["13", "Bouches-du-Rhône"],
  ["14", "Calvados"],
  ["15", "Cantal"],
  ["16", "Charente"],
  ["17", "Charente-Maritime"],
  ["18", "Cher"],
  ["19", "Corrèze"],
  ["20", "Corse"],
  ["21", "Côte-d'Or"],
  ["22", "Côtes-d'Armor"],
  ["23", "Creuse"],
  ["24", "Dordogne"],
  ["25", "Doubs"],
  ["26", "Drôme"],
  ["27", "Eure"],
  ["28", "Eure-et-Loir"],
  ["29", "Finistère"],
  ["30", "Gard"],
  ["31", "Haute-Garonne"],
  ["32", "Gers"],
  ["33", "Gironde"],
  ["34", "Hérault"],
  ["35", "Ille-et-Vilaine"],
  ["36", "Indre"],
  ["37", "Indre-et-Loire"],
  ["38", "Isère"],
  ["39", "Jura"],
  ["40", "Landes"],
  ["41", "Loir-et-Cher"],
  ["42", "Loire"],
  ["43", "Haute-Loire"],
  ["44", "Loire-Atlantique"],
  ["45", "Loiret"],
  ["46", "Lot"],
  ["47", "Lot-et-Garonne"],
  ["48", "Lozère"],
  ["49", "Maine-et-Loire"],
  ["50", "Manche"],
  ["51", "Marne"],
  ["52", "Haute-Marne"],
  ["53", "Mayenne"],
  ["54", "Meurthe-et-Moselle"],
  ["55", "Meuse"],
  ["56", "Morbihan"],
  ["57", "Moselle"],
  ["58", "Nièvre"],
  ["59", "Nord"],
  ["60", "Oise"],
  ["61", "Orne"],
  ["62", "Pas-de-Calais"],
  ["63", "Puy-de-Dôme"],
  ["64", "Pyrénées-Atlantiques"],
  ["65", "Hautes-Pyrénées"],
  ["66", "Pyrénées-Orientales"],
  ["67", "Bas-Rhin"],
  ["68", "Haut-Rhin"],
  ["69", "Rhône"],
  ["70", "Haute-Saône"],
  ["71", "Saône-et-Loire"],
  ["72", "Sarthe"],
  ["73", "Savoie"],
  ["74", "Haute-Savoie"],
  ["75", "Paris"],
  ["76", "Seine-Maritime"],
  ["77", "Seine-et-Marne"],
  ["78", "Yvelines"],
  ["79", "Deux-Sèvres"],
  ["80", "Somme"],
  ["81", "Tarn"],
  ["82", "Tarn-et-Garonne"],
  ["83", "Var"],
  ["84", "Vaucluse"],
  ["85", "Vendée"],
  ["86", "Vienne"],
  ["87", "Haute-Vienne"],
  ["88", "Vosges"],
  ["89", "Yonne"],
  ["90", "Territoire de Belfort"],
  ["91", "Essonne"],
  ["92", "Hauts-de-Seine"],
  ["93", "Seine-Saint-Denis"],
  ["94", "Val-de-Marne"],
  ["95", "Val-d'Oise"],
  ["97", "Outre-mer"],
];

export type Department = { code: string; slug: string; name: string };

export const DEPARTMENTS: readonly Department[] = DEPARTMENT_NAMES.map(([code, name]) => ({
  code,
  slug: `${code}-${slugify(name)}`,
  name,
}));

export function departmentByCode(code: string): Department | undefined {
  return DEPARTMENTS.find((d) => d.code === code);
}

export function departmentBySlug(slug: string): Department | undefined {
  return DEPARTMENTS.find((d) => d.slug === slug);
}

/** « Rhône (69) » — le code entre parenthèses parce que c'est lui qu'on
 *  retient ; un code inconnu (98, Pacifique) s'affiche tel quel. */
export function departmentLabel(code: string): string {
  const dep = departmentByCode(code);
  return dep ? `${dep.name} (${dep.code})` : `Département ${code}`;
}

/* ------------------------------------------------------------------------- */
/* Slugs et chemins                                                           */
/* ------------------------------------------------------------------------- */

/**
 * Le slug d'une annonce : « pizzaiolo-lyon-69-a1b2c3 ». Poste, ville et
 * département pour que l'URL dise ce qu'elle contient (et que Google le lise),
 * six caractères de l'id pour qu'elle reste unique quand deux pizzerias de
 * Lyon cherchent un pizzaiolo la même semaine. Le slug est calculé à la
 * création et stocké : le titre peut changer, l'URL non.
 */
export function jobSlug(input: { role: string; city: string; postalCode: string; id: string }): string {
  const role = slugify(jobRoleLabel(input.role));
  const city = slugify(input.city);
  const department = input.postalCode.slice(0, 2);
  const suffix = input.id.replace(/-/g, "").slice(0, 6);
  return [role, city, department, suffix].filter(Boolean).join("-");
}

export function jobsPath(): string {
  return "/forum/emploi";
}

export function offerPath(slug: string): string {
  return `/forum/emploi/${slug}`;
}

export function departmentPath(slug: string): string {
  return `/forum/emploi/departement/${slug}`;
}

export function publishOfferPath(): string {
  return "/forum/emploi/publier";
}

export function myOffersPath(): string {
  return "/forum/emploi/mes-annonces";
}

/* ------------------------------------------------------------------------- */
/* Validité                                                                   */
/* ------------------------------------------------------------------------- */

/**
 * Une annonce se voit tant qu'elle est ouverte ET dans sa fenêtre de validité
 * — le miroir de la policy RLS (status = 'open' and valid_through >= now()).
 * Le cron qui bascule en « expired » passe une fois par jour ; entre deux
 * passages, c'est cette fonction qui empêche d'afficher une annonce périmée.
 */
export function isOfferOpen(offer: { status: string; valid_through: string }, now: Date = new Date()): boolean {
  return offer.status === "open" && new Date(offer.valid_through).getTime() >= now.getTime();
}

/* ------------------------------------------------------------------------- */
/* Adresse                                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Le code postal d'une adresse libre (celle de la pizzeria, pour pré-remplir
 * le formulaire) : le premier groupe de cinq chiffres isolé. « 12345678 » ne
 * matche pas — ce serait un numéro de téléphone tronqué, pas un code.
 */
export function parsePostalCode(address: string | null | undefined): string | null {
  return address?.match(/(?<!\d)(\d{5})(?!\d)/)?.[1] ?? null;
}

/**
 * La ville, au mieux : ce qui suit le code postal jusqu'à la virgule ou la
 * fin (« 12 rue X, 69003 Lyon, France » → « Lyon »). Rien de plus malin :
 * c'est un pré-remplissage que le pizzaiolo corrige d'un geste, pas une
 * donnée qu'on publie sans relecture.
 */
export function cityFromAddress(address: string | null | undefined): string | null {
  const city = address?.match(/(?<!\d)\d{5}(?!\d)\s*([^,\n]+)/)?.[1]?.trim();
  return city ? city : null;
}
