// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";

/**
 * Vitest ne charge pas `.env.local` — c'est Next qui le fait, pas lui. On le
 * lit donc à la main.
 *
 * Absent, ce n'est PAS une erreur : cette recette parle au vrai stockage
 * Supabase avec le jeton MCP, elle n'a rien à faire sans identifiants (CI,
 * machine neuve, conteneur cloud). Elle se met alors en retrait au lieu de
 * faire tomber toute la suite — et avec elle le hook de push, qui bloquait
 * des changements n'ayant rien à voir avec le blog.
 */
const env = existsSync(".env.local")
  ? Object.fromEntries(
      readFileSync(".env.local", "utf8").split("\n")
        .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
        .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
    )
  : {};
Object.assign(process.env, env);

/** Sans ces trois-là, la route ne peut ni authentifier ni écrire. */
const manque = ["MCP_TOKEN", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"].filter((k) => !process.env[k]);
if (manque.length) console.warn(`↷ POST /api/blog/upload ignoré — manque ${manque.join(", ")} (renseigne .env.local pour l'exercer).`);

/**
 * Avoir les identifiants ne suffit pas : trois de ces tests écrivent pour de
 * vrai dans le stockage, et la stack locale est souvent éteinte au moment d'un
 * push. Ces trois-là seuls se mettent en retrait ; ceux qui refusent avant tout
 * stockage continuent de tourner.
 */
const stockage =
  manque.length === 0 &&
  (await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/version`, { signal: AbortSignal.timeout(2000) }).then(
    (r) => r.status < 500,
    () => false,
  ));
if (!manque.length && !stockage) console.warn(`↷ POST /api/blog/upload : écritures ignorées — stockage injoignable sur ${process.env.NEXT_PUBLIC_SUPABASE_URL} (npm run db:start pour les exercer).`);

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { POST } from "./route";

const TOK = process.env.MCP_TOKEN!;
const post = (form: FormData, token = TOK) =>
  POST(new Request("http://localhost:3100/api/blog/upload", {
    method: "POST", headers: { authorization: `Bearer ${token}` }, body: form,
  }));

// Un PNG 1×1 réel.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#c63d26"/></svg>';

describe.skipIf(manque.length > 0)("POST /api/blog/upload", () => {
  it("refuse sans jeton", async () => {
    const f = new FormData();
    f.set("file", new File([new Uint8Array(PNG)], "x.png", { type: "image/png" }));
    expect((await post(f, "mauvais")).status).toBe(401);
  });

  it.skipIf(!stockage)("range une image et rend son URL", async () => {
    const f = new FormData();
    f.set("file", new File([new Uint8Array(PNG)], "schema.png", { type: "image/png" }));
    const r = await post(f);
    const body = await r.json();
    console.log("\nimage :", JSON.stringify(body));
    expect(r.status).toBe(200);
    expect(body.url).toMatch(/\.webp$/);
  });

  it.skipIf(!stockage)("nettoie et range un SVG, avec sa version couverture", async () => {
    const f = new FormData();
    f.set("file", new File([SVG], "schema.svg", { type: "image/svg+xml" }));
    f.set("raster", "1");
    const r = await post(f);
    const body = await r.json();
    console.log("svg :", JSON.stringify(body));
    expect(r.status).toBe(200);
    expect(body.url).toMatch(/\.svg$/);
    expect(body.rasterUrl).toMatch(/\.webp$/);
  });

  it.skipIf(!stockage)("reconnaît un SVG même sans content-type ni extension", async () => {
    const f = new FormData();
    f.set("file", new File([SVG], "sans-extension", { type: "" }));
    const r = await post(f);
    expect((await r.json()).url).toMatch(/\.svg$/);
  });

  it("refuse un SVG piégé, avant tout stockage", async () => {
    const f = new FormData();
    f.set("file", new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><script>alert(1)</script></svg>'], "p.svg", { type: "image/svg+xml" }));
    const r = await post(f);
    const body = await r.json();
    console.log("piégé :", body.error);
    expect(r.status).toBe(422);
  });

  it("refuse un format qui n'est pas une image", async () => {
    const f = new FormData();
    f.set("file", new File(["%PDF-1.4 blah"], "doc.pdf", { type: "application/pdf" }));
    expect((await post(f)).status).toBe(415);
  });

  it("dit quoi faire quand le champ file manque", async () => {
    const r = await post(new FormData());
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/curl -F/);
  });
});
