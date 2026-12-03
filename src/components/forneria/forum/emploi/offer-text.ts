/**
 * Forneria — la description d'une offre, dans les deux sens.
 *
 * Le pizzaiolo écrit en texte brut : un paragraphe par ligne vide, une ligne
 * qui commence par « - » (ou « • », « * ») devient un item de liste. On en
 * fait le HTML minimal que sanitizeForumHtml accepte (<p>, <br>, <ul><li>),
 * tout le reste échappé. htmlToText est la réciproque pour le mode édition :
 * les balises que l'admin ou le sanitizer auraient ajoutées (strong, a…)
 * redeviennent du texte simple — on perd la graisse, jamais le sens.
 */
import type { OfferInput } from "@/lib/forneria/forum-jobs-store";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BULLET = /^[-•*]\s+(.*)$/;

export function textToHtml(text: string): string {
  const blocks = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    let para: string[] = [];
    let items: string[] = [];
    const flushPara = () => {
      if (para.length) out.push(`<p>${para.map(escapeHtml).join("<br>")}</p>`);
      para = [];
    };
    const flushItems = () => {
      if (items.length) out.push(`<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`);
      items = [];
    };
    for (const line of lines) {
      const m = line.match(BULLET);
      if (m) {
        flushPara();
        items.push(m[1].trim());
      } else {
        flushItems();
        para.push(line);
      }
    }
    flushPara();
    flushItems();
  }
  return out.join("");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

export function htmlToText(html: string): string {
  let t = html.replace(/\r?\n/g, " ");
  t = t.replace(/<br\s*\/?>/gi, "\n");
  t = t.replace(/<li[^>]*>/gi, "- ").replace(/<\/li>/gi, "\n");
  t = t.replace(/<\/(p|ul|ol|blockquote|pre|div|h[1-6])>/gi, "\n\n");
  t = t.replace(/<[^>]+>/g, "");
  t = decodeEntities(t);
  return t
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Le texte nu d'une description, pour compter les caractères comme le
 *  serveur le fera (80 minimum). */
export function plainLength(text: string): number {
  return text.replace(/^[-•*]\s+/gm, "").replace(/\s+/g, " ").trim().length;
}

/** Une offre en base, traduite pour le formulaire (mode édition). */
export function offerRowToInput(offer: {
  title: string;
  role: string;
  contract: string;
  work_time: string;
  salary_min: number | null;
  salary_max: number | null;
  salary_period: string;
  salary_gross: boolean;
  pizzeria_name: string;
  pizzeria_website: string | null;
  logo_url: string | null;
  address_line: string | null;
  city: string;
  postal_code: string;
  description_html: string;
  starts_at: string | null;
  contact_mode: string;
  contact_phone: string | null;
  contact_email: string | null;
}): OfferInput {
  return {
    title: offer.title,
    role: offer.role,
    contract: offer.contract,
    workTime: offer.work_time,
    salaryMin: offer.salary_min,
    salaryMax: offer.salary_max,
    salaryPeriod: offer.salary_period,
    salaryGross: offer.salary_gross,
    pizzeriaName: offer.pizzeria_name,
    pizzeriaWebsite: offer.pizzeria_website ?? "",
    logoUrl: offer.logo_url,
    addressLine: offer.address_line ?? "",
    city: offer.city,
    postalCode: offer.postal_code,
    descriptionHtml: offer.description_html,
    startsAt: offer.starts_at,
    contactMode: offer.contact_mode,
    contactPhone: offer.contact_phone ?? "",
    contactEmail: offer.contact_email ?? "",
  };
}
