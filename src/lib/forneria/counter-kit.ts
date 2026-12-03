import "server-only";
/**
 * Forneria — le kit comptoir d'un établissement (Mes pages > QR code) : le QR
 * de sa vitrine, le chevalet à plier et l'affiche A4. Même règle d'accès
 * partout : le patron, un salarié de l'établissement ou l'admin plateforme
 * (qui prépare souvent le kit pour le client). Rien de secret n'y figure — nom,
 * logo, URL publique — mais le rendu PDF coûte un Chromium : pas d'anonymes.
 */
import QRCode from "qrcode";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { getMembership } from "./staff";
import { publicBaseUrl } from "./public-url";

export type CounterKitSource = {
  id: string;
  slug: string;
  name: string;
  cuisine: string;
  /** Logo de Mes pages, version sombre (faite pour les fonds clairs). */
  logoUrl: string | null;
  /** Ce que le QR encode : la vitrine, domaine perso compris quand il est actif. */
  siteUrl: string;
};

/** L'établissement, si le compte connecté y a accès — sinon null. */
export async function getCounterKitSource(pizzeriaId: string): Promise<CounterKitSource | null> {
  if (!pizzeriaId || !(await getSessionUser())) return null;
  const supabase = await createClient();
  const { data: pz } = await supabase
    .from("pizzeria")
    .select("id, slug, name, cuisine, logo_url, owner_id, custom_domain, domain_status")
    .eq("id", pizzeriaId)
    .maybeSingle();
  // La policy select expose toutes les vitrines publiées : l'accès se juge
  // sur le rôle, pas sur la visibilité de la ligne.
  if (!pz || !(await getMembership(pz.id, pz.owner_id))) return null;
  return { id: pz.id, slug: pz.slug, name: pz.name, cuisine: pz.cuisine, logoUrl: pz.logo_url, siteUrl: publicBaseUrl(pz) };
}

/** Encre des QR imprimés : le brun presque noir de la marque, contraste de scan intact. */
const QR_DARK = "#2b2018";

export function counterQrDataUrl(siteUrl: string): Promise<string> {
  return QRCode.toDataURL(siteUrl, { width: 600, margin: 1, color: { dark: QR_DARK, light: "#ffffff" } });
}

/** QR seul à télécharger : 2000 px (17 cm à 300 dpi), marge de sécurité incluse. */
export function counterQrPng(siteUrl: string): Promise<Buffer> {
  return QRCode.toBuffer(siteUrl, { type: "png", width: 2000, margin: 2, color: { dark: "#000000", light: "#ffffff" } });
}

/** QR vectoriel, pour l'imprimeur ou un logiciel de mise en page. */
export function counterQrSvg(siteUrl: string): Promise<string> {
  return QRCode.toString(siteUrl, { type: "svg", margin: 2, color: { dark: "#000000", light: "#ffffff" } });
}

/**
 * Le logo en data URL, pour un rendu PDF sans requête réseau. null si l'image
 * ne se charge pas (le chevalet affiche alors le nom en toutes lettres).
 */
export async function logoDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}
