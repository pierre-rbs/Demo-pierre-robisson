import "server-only";
/**
 * Forneria — témoignages de la page de vente (landing marketing).
 * Source : les cartes du CRM avec testimonial_enabled (voir ProspectCardPanel,
 * bloc « Témoignage »). Lecture en service role : la table prospect n'a aucune
 * policy RLS et ne doit jamais être lisible du navigateur — seul le sous-
 * ensemble mappé ici (jamais téléphone/email/notes) part vers le client.
 */
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import type { Cuisine } from "./cuisines";
import { LANDING_PATHS } from "./marketing";
import { publicBaseUrl } from "./public-url";

export type PublicTestimonial = {
  metric: string;
  metricLabel: string;
  quote: string;
  author: string | null;
  pizzeria: string;
  city: string | null;
  url: string | null;
  logo: string | null;
};

export type TestimonialProspectRow = {
  name: string;
  city: string | null;
  pizzeria_id: string | null;
  testimonial_metric: string | null;
  testimonial_metric_label: string | null;
  testimonial_quote: string | null;
  testimonial_author: string | null;
  testimonial_url: string | null;
  testimonial_logo_url: string | null;
};

export type TestimonialPizzeriaRow = {
  id: string;
  slug: string;
  custom_domain: string | null;
  domain_status: string | null;
  published: boolean;
  name: string;
  address: string;
  logo_url: string | null;
};

/**
 * Ville d'une adresse de vitrine. On prend le segment qui suit le code postal
 * (« 10 rue X, 40800 Aire-sur-l'Adour ») ; à défaut le dernier segment. Sans
 * virgule, rien ne distingue la rue de la ville : null, et la carte CRM reprend
 * la main.
 */
export function cityFromAddress(address: string | null | undefined): string | null {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  for (let i = parts.length - 1; i >= 1; i--) {
    const withPostcode = parts[i].match(/^\d{5}\s+(.+)$/);
    if (withPostcode) return withPostcode[1].trim() || null;
  }
  return parts[parts.length - 1] || null;
}

/**
 * Assemble les témoignages affichables : métrique + citation obligatoires
 * (une carte activée mais incomplète est ignorée plutôt que de casser la
 * landing).
 *
 * L'identité affichée (nom, ville, logo) suit LE SITE LIÉ dès qu'il y en a un :
 * c'est la vitrine que le visiteur va ouvrir, la renommer doit se voir ici. Y
 * compris son logo, et y compris quand il n'en a pas — l'avis retombe alors sur
 * l'initiale, plutôt que de ressortir une image que le site a justement retirée.
 * La carte CRM ne fournit nom, ville et logo que pour un témoignage SANS site
 * lié. Le lien, lui, garde sa règle propre : le champ saisi prime (il peut
 * pointer ailleurs que sur la démo).
 */
export function buildTestimonials(
  rows: TestimonialProspectRow[],
  pizzerias: TestimonialPizzeriaRow[],
): PublicTestimonial[] {
  const pzById = new Map(pizzerias.map((pz) => [pz.id, pz]));
  return rows.flatMap((r) => {
    const metric = r.testimonial_metric?.trim();
    const quote = r.testimonial_quote?.trim();
    if (!metric || !quote) return [];
    const pz = r.pizzeria_id ? pzById.get(r.pizzeria_id) : undefined;
    return [
      {
        metric,
        metricLabel: r.testimonial_metric_label?.trim() || "",
        quote,
        author: r.testimonial_author?.trim() || null,
        pizzeria: pz?.name.trim() || r.name,
        city: cityFromAddress(pz?.address) ?? r.city,
        url: r.testimonial_url?.trim() || (pz?.published ? publicBaseUrl(pz) : null),
        logo: (pz ? pz.logo_url : r.testimonial_logo_url?.trim()) || null,
      },
    ];
  });
}

/** Témoignages activés dans le CRM, plus anciens d'abord (ordre d'activation
 *  stable). `cuisine` restreint aux prospects de la verticale (landings sœurs) ;
 *  sans argument, tous les témoignages (home). */
export async function getPublishedTestimonials(cuisine?: Cuisine): Promise<PublicTestimonial[]> {
  const service = createServiceClient();
  let query = service
    .from("prospect")
    .select(
      "name, city, pizzeria_id, testimonial_metric, testimonial_metric_label, testimonial_quote, testimonial_author, testimonial_url, testimonial_logo_url",
    )
    .eq("testimonial_enabled", true);
  if (cuisine) query = query.eq("cuisine", cuisine);
  const { data: rows } = await query.order("created_at");
  if (!rows?.length) return [];

  const pizzeriaIds = [...new Set(rows.map((r) => r.pizzeria_id).filter((id): id is string => !!id))];
  const { data: pizzerias } = pizzeriaIds.length
    ? await service
        .from("pizzeria")
        .select("id, slug, custom_domain, domain_status, published, name, address, logo_url")
        .in("id", pizzeriaIds)
    : { data: [] as TestimonialPizzeriaRow[] };
  return buildTestimonials(rows, pizzerias ?? []);
}

/**
 * Les témoignages sont rendus dans LES CINQ pages de vente (ISR 1 h) : tout ce
 * qui les change doit les invalider, pas seulement la home.
 */
export function revalidateTestimonials(): void {
  for (const path of LANDING_PATHS) revalidatePath(path);
}

