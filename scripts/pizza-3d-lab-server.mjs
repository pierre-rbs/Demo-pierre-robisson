#!/usr/bin/env node
/**
 * Labo de la vue 3D — petit serveur local, sur 127.0.0.1 seulement.
 *
 *   node scripts/pizza-3d-lab-server.mjs        → http://127.0.0.1:4317
 *
 * Sert la page (scripts/pizza-3d-lab.html), les jetons de la charte (le bloc
 * :root de globals.css), le bundle du labo — reconstruit par esbuild (déjà
 * dans node_modules) à chaque chargement : recharger la page suffit à voir
 * une modification des sources — et l'adresse publique de Supabase lue dans
 * .env.local (NEXT_PUBLIC_*, publiques par nature). Rien d'autre : pas
 * question d'exposer .env.local ni le dépôt.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || process.argv[2] || 4317);

/**
 * URL et clé publiques de Supabase : .env.local du dépôt, sinon celui du
 * checkout principal quand le labo tourne depuis un worktree Claude
 * (…/.claude/worktrees/<nom>, sans .env.local à lui).
 */
function supabaseConfig() {
  const candidates = [root];
  const i = root.lastIndexOf(`${path.sep}.claude${path.sep}worktrees${path.sep}`);
  if (i > 0) candidates.push(root.slice(0, i));
  for (const dir of candidates) {
    const file = path.join(dir, ".env.local");
    if (!existsSync(file)) continue;
    const env = Object.fromEntries(
      readFileSync(file, "utf8")
        .split("\n")
        .map((l) => l.match(/^\s*(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_ANON_KEY)\s*=\s*"?([^"\n]*)"?/))
        .filter(Boolean)
        .map((m) => [m[1], m[2].trim()]),
    );
    if (env.NEXT_PUBLIC_SUPABASE_URL) return { url: env.NEXT_PUBLIC_SUPABASE_URL, anonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? null };
  }
  return { url: null, anonKey: null };
}

async function bundle() {
  try {
    const out = await esbuild.build({
      entryPoints: [path.join(root, "scripts/pizza-3d-lab.tsx")],
      bundle: true,
      write: false,
      format: "iife",
      jsx: "automatic",
      sourcemap: "inline",
      tsconfig: path.join(root, "tsconfig.json"),
      define: { "process.env.NODE_ENV": '"development"' },
      logLevel: "silent",
    });
    return out.outputFiles[0].text;
  } catch (e) {
    // Erreur de compilation : affichée dans la page plutôt qu'un écran blanc.
    const msg = JSON.stringify(e?.errors?.map((x) => `${x.location?.file}:${x.location?.line} ${x.text}`).join("\n") || String(e));
    return `document.body.innerHTML = "<pre style='padding:24px;color:#ab3019;white-space:pre-wrap'>" + ${msg}.replace(/</g, "&lt;") + "</pre>";`;
  }
}

async function tokens() {
  const css = await readFile(path.join(root, "src/app/globals.css"), "utf8");
  const start = css.indexOf(":root {");
  let depth = 0;
  let end = start;
  for (let i = start; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) {
      end = i + 1;
      break;
    }
  }
  return `${css.slice(start, end)}\n:root { --font-oswald: "Oswald"; --font-hanken: "Hanken Grotesk"; }\n`;
}

const send = (res, type, body) => {
  res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
};

createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url ?? "/", "http://127.0.0.1");
    if (pathname === "/") return send(res, "text/html; charset=utf-8", await readFile(path.join(root, "scripts/pizza-3d-lab.html")));
    if (pathname === "/lab.js") return send(res, "text/javascript; charset=utf-8", await bundle());
    if (pathname === "/tokens.css") return send(res, "text/css; charset=utf-8", await tokens());
    if (pathname === "/config.json") return send(res, "application/json", JSON.stringify(supabaseConfig()));
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Introuvable");
  } catch (e) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end(String(e?.stack ?? e));
  }
}).listen(port, "127.0.0.1", () => console.log(`Labo vue 3D : http://127.0.0.1:${port}`));
