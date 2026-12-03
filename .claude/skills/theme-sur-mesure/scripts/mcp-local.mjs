#!/usr/bin/env node
// Appelle un outil du MCP forneria LOCAL (http://localhost:3100/api/mcp, jeton MCP_TOKEN de .env.local).
//
//   node mcp-local.mjs --liste                         les outils disponibles
//   node mcp-local.mjs site_lire '{"site":"pizza-power-monclar"}'
//   node mcp-local.mjs site_theme @theme-local.json    arguments lus dans un fichier
//
// Toute valeur de chaîne "@fichier:<chemin>" est remplacée par le data-URL de ce
// fichier (logo, texture) : c'est ainsi qu'une image locale entre dans
// site_modifier / site_importer_image sans URL publique.
//
// La PROD ne passe JAMAIS par ici : un script vers forneria.fr/api/mcp est refusé
// par le mode auto. En prod, appeler les outils mcp__forneria__* eux-mêmes.
import { readFileSync } from "node:fs";
import { extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const env = readFileSync(resolve(repo, ".env.local"), "utf8");
const token = env.match(/^MCP_TOKEN=(.*)$/m)?.[1].trim().replace(/^["']|["']$/g, "");
if (!token) throw new Error("MCP_TOKEN introuvable dans .env.local");

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif" };
function inline(v) {
  if (typeof v === "string" && v.startsWith("@fichier:")) {
    const p = resolve(v.slice("@fichier:".length));
    return `data:${MIME[extname(p).toLowerCase()] ?? "application/octet-stream"};base64,${readFileSync(p).toString("base64")}`;
  }
  if (Array.isArray(v)) return v.map(inline);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inline(x)]));
  return v;
}

const [tool, raw] = process.argv.slice(2);
if (!tool) throw new Error("usage : node mcp-local.mjs <outil> '<json>' | @fichier.json   ·   --liste");
const args = tool === "--liste" ? {} : inline(JSON.parse(raw?.startsWith("@") ? readFileSync(raw.slice(1), "utf8") : raw ?? "{}"));
const body =
  tool === "--liste"
    ? { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    : { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } };

const res = await fetch("http://localhost:3100/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
});
const text = await res.text();
const line = text.split("\n").find((l) => l.startsWith("data: "));
let json;
try {
  json = JSON.parse(line ? line.slice(6) : text);
} catch {
  console.error(`Réponse illisible (HTTP ${res.status}) — le serveur local tourne-t-il sur 3100 ?\n${text.slice(0, 400)}`);
  process.exit(1);
}
if (tool === "--liste") console.log(json.result.tools.map((t) => t.name).join("\n"));
else if (json.error) {
  console.error("ERREUR", JSON.stringify(json.error));
  process.exit(1);
} else {
  console.log((json.result.isError ? "ERREUR OUTIL\n" : "") + json.result.content.map((c) => c.text).join("\n"));
  if (json.result.isError) process.exit(1);
}
