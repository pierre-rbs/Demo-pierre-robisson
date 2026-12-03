import "server-only";
/**
 * Forneria — l'authentification du serveur MCP.
 *
 * Un seul jeton, en variable d'environnement, exactement la posture de
 * CRON_SECRET : le client est unique (le Claude Desktop de l'admin
 * plateforme), et un porteur du jeton EST l'admin. Rotation = changer la
 * variable dans Vercel et redéployer.
 *
 * Pourquoi pas OAuth : Claude Desktop exige, pour un connecteur natif, un
 * serveur d'autorisation complet (Dynamic Client Registration incluse). Le
 * bridge `mcp-remote` porte un en-tête statique et évite ce chantier ; le jour
 * où l'UI acceptera un en-tête, le bridge disparaîtra sans rien changer ici.
 *
 * Comparaison en temps constant : une comparaison naïve fuit la longueur du
 * préfixe commun, et cette route est publique.
 */
import { timingSafeEqual } from "node:crypto";
import type { AuthInfo } from "@modelcontextprotocol/server";

/** Un scope par espace ouvert au jeton. Le jeton étant unique et l'admin
 *  unique, ils décrivent plus qu'ils ne filtrent — mais un client MCP les
 *  affiche, et « ce connecteur touche aussi à la prospection » mérite d'être lu
 *  avant d'être découvert. */
export const MCP_SCOPES = ["forneria:contenu", "forneria:prospection", "forneria:blog", "forneria:sites"] as const;

function sameSecret(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  // timingSafeEqual exige des longueurs égales : on tranche avant, la
  // longueur d'un secret n'est pas ce qu'on protège.
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Le vérificateur passé à withMcpAuth : `undefined` = 401. */
export function verifyMcpToken(_req: Request, bearer?: string): AuthInfo | undefined {
  const expected = process.env.MCP_TOKEN;
  if (!expected || !bearer) return undefined;
  if (!sameSecret(bearer, expected)) return undefined;
  return { token: bearer, clientId: "forneria-mcp", scopes: [...MCP_SCOPES] };
}
