import "server-only";
/**
 * Forneria — la fiche Google Maps d'un établissement, via SerpAPI.
 *
 * Deux usages : retrouver la fiche depuis le lien collé (son data_id, partagé
 * avec la récupération des photos, menu-photos.ts) et en lire les horaires à
 * la création d'un site (create-pizzeria.ts). La lecture des horaires ne throw
 * JAMAIS et tient dans un budget de temps : une fiche lente ou illisible ne
 * doit pas bloquer une création, qui part alors avec les horaires par défaut.
 * Le coût est journalisé par l'appelant, seul à connaître la pizzeria créée.
 */
import { scheduleFromGoogleHours } from "../google-hours";
import type { WeekSchedule } from "../types";

/** Un appel SerpAPI : rend le JSON, jette si SerpAPI répond en erreur. */
export type SerpCall = (params: Record<string, string>) => Promise<Record<string, unknown>>;

/**
 * Extrait le data_id (0x…:0x…) d'une URL Google Maps : segment `!1s` des URLs
 * longues, ou paramètre `ftid` des redirections de liens courts
 * (`maps.google.com/?q=…&ftid=0x…:0x…`).
 */
export function dataIdFromUrl(url: string): string | null {
  for (const candidate of [url, safeDecode(url)]) {
    const m = candidate.match(/(?:!1s|[?&]ftid=)(0x[0-9a-f]+:0x[0-9a-f]+)/i);
    if (m) return m[1];
  }
  return null;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Le data_id de la fiche du lien, sinon celui d'une recherche par nom +
 * adresse. null = fiche introuvable. `signal` borne les redirections des liens
 * courts (10 s par saut sinon).
 */
export async function resolveGoogleDataId(
  mapsUrl: string,
  fallback: { name: string; address?: string | null },
  serp: SerpCall,
  signal?: AbortSignal,
): Promise<string | null> {
  let url = mapsUrl;
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  })();
  // Lien court : suivre les redirections À LA MAIN pour lire chaque
  // Location — le data_id apparaît en `ftid=` dès le premier saut, alors
  // que l'URL finale (consentement, app-shell…) ne le porte plus. Un
  // redirect:"follow" ne verrait que l'URL finale et raterait le ftid.
  if (/(^|\.)goo\.gl$|(^|\.)g\.co$|maps\.app\.goo\.gl$/.test(host)) {
    try {
      for (let hop = 0; hop < 4 && !dataIdFromUrl(url); hop++) {
        const res = await fetch(url, { redirect: "manual", signal: signal ?? AbortSignal.timeout(10_000) });
        const loc = res.headers.get("location");
        if (!loc) break;
        url = new URL(loc, url).toString();
      }
    } catch {
      // On tente quand même le parsing puis le fallback recherche.
    }
  }
  const fromUrl = dataIdFromUrl(url);
  if (fromUrl) return fromUrl;

  // Fallback : recherche SerpAPI par nom + adresse, ancrée en France (gl) —
  // sans ça, un nom générique avec une adresse vide peut matcher un homonyme
  // à l'autre bout du monde.
  const q = [fallback.name, fallback.address].filter(Boolean).join(" ").trim();
  const search = await serp({ engine: "google_maps", type: "search", hl: "fr", gl: "fr", q });
  const place = search.place_results as { data_id?: string } | undefined;
  const locals = search.local_results as { data_id?: string }[] | undefined;
  return place?.data_id || locals?.[0]?.data_id || null;
}

/** SerpAPI répond en ~2 s : au-delà, la création part sans les horaires de la fiche. */
const HOURS_BUDGET_MS = 12_000;

export type GooglePlaceHours = {
  /** La fiche retrouvée — à garder sur la pizzeria (google_data_id) —, null sinon. */
  dataId: string | null;
  /** Les sept jours lus sur la fiche ; null s'ils sont absents ou illisibles. */
  schedule: WeekSchedule | null;
  /** Recherches SerpAPI émises : facturées même quand elles n'ont rien donné. */
  searches: number;
};

/**
 * Les horaires publiés sur la fiche Google du lien : une recherche, deux quand
 * le lien ne porte pas le data_id et qu'il faut chercher la fiche par son nom.
 */
export async function fetchGooglePlaceHours(
  mapsUrl: string,
  fallback: { name: string; address?: string | null },
): Promise<GooglePlaceHours> {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) return { dataId: null, schedule: null, searches: 0 };

  const signal = AbortSignal.timeout(HOURS_BUDGET_MS);
  let searches = 0;
  const serp: SerpCall = async (params) => {
    searches += 1;
    const qs = new URLSearchParams({ ...params, api_key: apiKey }).toString();
    const res = await fetch(`https://serpapi.com/search.json?${qs}`, { signal });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body || typeof body.error === "string") {
      throw new Error(`SerpAPI ${params.engine} KO : ${res.status} ${body?.error ?? ""}`);
    }
    return body;
  };

  let dataId: string | null = null;
  let schedule: WeekSchedule | null = null;
  try {
    dataId = await resolveGoogleDataId(mapsUrl, fallback, serp, signal);
    if (dataId) {
      // La fiche par son CID : la seconde moitié du data_id, en hexadécimal.
      const cid = BigInt(dataId.split(":")[1]).toString();
      const found = await serp({ engine: "google_maps", data_cid: cid, hl: "fr", gl: "fr" });
      schedule = scheduleFromGoogleHours((found.place_results as { hours?: unknown } | undefined)?.hours);
    }
  } catch (e) {
    console.error("[google-place] horaires de la fiche illisibles", e);
  }
  return { dataId, schedule, searches };
}
