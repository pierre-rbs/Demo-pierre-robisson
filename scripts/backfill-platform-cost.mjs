/**
 * Backfill one-shot du journal des coûts (platform_cost) pour l'historique
 * antérieur au suivi — à lancer UNE fois par base (local puis prod).
 *
 * - Courriers : prix RÉELS relevés via l'API Merci Facteur (GET /getEnvoi,
 *   gratuit) à partir des send_ref archivés ; met aussi à jour
 *   prospect_letter.send_price_ht/ttc. getEnvoi ne renvoie que des montants
 *   HT : TTC reconstitué = affranchissement (TVA 0) + contenu × 1,20.
 * - Images IA articles, bibliothèques plateforme, imports de carte, photos
 *   Google : ESTIMATIONS (les usages n'ont pas été archivés à l'époque, et les
 *   tables métier sont des upserts → sous-compte assumé), une ligne agrégée
 *   par (nature × pizzeria), marquée estimated:true.
 *
 * Idempotent : les lignes backfill existantes ne sont jamais dupliquées.
 * DRY-RUN par défaut — rien n'est écrit sans --apply.
 *
 * Usage local :  node --env-file=.env.local scripts/backfill-platform-cost.mjs
 * Usage prod  :  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… MERCI_FACTEUR_SERVICE_ID=… \
 *                MERCI_FACTEUR_ACCESS_TOKEN=… node scripts/backfill-platform-cost.mjs --apply
 */
import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";

const APPLY = process.argv.includes("--apply");
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Il manque SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SERVICE_KEY);

// Constantes alignées sur src/lib/forneria/api-pricing.ts (script autonome).
const USD_TO_EUR = 0.92;
const BACKFILL_IMAGE_COST_EUR = 0.2;
const BACKFILL_MENU_IMPORT_COST_EUR = 0.05;
const SERPAPI_COST_PER_SEARCH_USD = 0.015;
const serpEur = (n) => Math.round(n * SERPAPI_COST_PER_SEARCH_USD * USD_TO_EUR * 10_000) / 10_000;

console.log(APPLY ? "Mode APPLY : les lignes seront écrites.\n" : "Mode DRY-RUN : rien ne sera écrit (--apply pour écrire).\n");

/** Lignes backfill déjà présentes, pour l'idempotence. */
const { data: existingRows, error: exErr } = await db
  .from("platform_cost")
  .select("kind, pizzeria_id, detail")
  .not("detail", "is", null);
if (exErr) {
  console.error("Lecture platform_cost impossible :", exErr.message);
  process.exit(1);
}
const backfilled = (existingRows ?? []).filter((r) => r.detail?.backfill === true);
const hasBackfillLine = (kind, pizzeriaId) =>
  backfilled.some((r) => r.kind === kind && (r.pizzeria_id ?? null) === (pizzeriaId ?? null));
const letterRefsDone = new Set(backfilled.filter((r) => r.kind === "letter").map((r) => String(r.detail?.ref ?? "")));

/** prospect_id par pizzeria (dénormalisation, comme recordPlatformCost). */
const { data: prospects } = await db.from("prospect").select("id, pizzeria_id").not("pizzeria_id", "is", null);
const prospectByPz = new Map((prospects ?? []).map((p) => [p.pizzeria_id, p.id]));

let planned = 0;
async function insertCost(row, label) {
  planned += 1;
  console.log(`  + ${label} → ${row.amount_eur.toFixed(4)} €${APPLY ? "" : " (dry-run)"}`);
  if (!APPLY) return;
  const { error } = await db.from("platform_cost").insert(row);
  if (error) console.error(`    ÉCHEC : ${error.message}`);
}

// ---------------------------------------------------------------------------
// 1. Courriers envoyés : prix réels via getEnvoi.
// ---------------------------------------------------------------------------
console.log("1. Courriers envoyés (prix réels Merci Facteur)");
const { data: letters } = await db
  .from("prospect_letter")
  .select("id, prospect_id, send_ref, sent_at, send_price_ttc")
  .eq("send_status", "sent")
  .not("send_ref", "is", null);
const realLetters = (letters ?? []).filter((l) => l.send_ref && !l.send_ref.startsWith("sandbox-"));

const MF_SERVICE_ID = process.env.MERCI_FACTEUR_SERVICE_ID ?? "";
const MF_TOKEN = process.env.MERCI_FACTEUR_ACCESS_TOKEN ?? "";
const MF_SECRET = process.env.MERCI_FACTEUR_SECRET_KEY ?? "";
if (!realLetters.length) {
  console.log("  aucun courrier réel envoyé — rien à faire.");
} else if (!MF_SERVICE_ID || (!MF_TOKEN && !MF_SECRET)) {
  console.log(`  ${realLetters.length} courrier(s) mais clés Merci Facteur absentes — étape sautée.`);
} else {
  let token = MF_TOKEN;
  if (!token) {
    const ts = Math.floor(Date.now() / 1000);
    const hash = createHmac("sha256", MF_SECRET).update(`${MF_SERVICE_ID}${ts}`).digest("hex");
    const res = await fetch("https://www.merci-facteur.com/api/1.2/prod/service/getToken", {
      headers: {
        "ww-service-signature": hash,
        "ww-timestamp": String(ts),
        "ww-service-id": MF_SERVICE_ID,
        "ww-authorized-ip": process.env.MERCI_FACTEUR_AUTHORIZED_IPS ?? "",
      },
    });
    const body = await res.json().catch(() => ({}));
    token = typeof body.token === "string" ? body.token : "";
    if (!token) console.log("  getToken KO — étape courriers sautée.");
  }
  if (token) {
    for (const letter of realLetters) {
      // send_ref peut joindre plusieurs envoi_id par des virgules — un seul dest en pratique.
      const ref = letter.send_ref.split(",")[0].trim();
      if (letterRefsDone.has(ref)) {
        console.log(`  réf ${ref} déjà backfillée — ignorée.`);
        continue;
      }
      const res = await fetch(
        `https://www.merci-facteur.com/api/1.2/prod/service/getEnvoi?idEnvoi=${encodeURIComponent(ref)}`,
        { headers: { "ww-access-token": token, "ww-service-id": MF_SERVICE_ID } },
      );
      const body = await res.json().catch(() => ({}));
      const general = body?.envois?.general ?? body?.envois?.[0]?.general ?? body?.general;
      const amount = general?.amount;
      const contenuHt = Number.parseFloat(String(amount?.contenu?.ht ?? "").replace(",", "."));
      const affr = Number.parseFloat(String(amount?.affranchissement ?? "").replace(",", "."));
      const totalHt = Number.parseFloat(String(amount?.total?.ht ?? "").replace(",", "."));
      if (!Number.isFinite(totalHt)) {
        console.log(`  réf ${ref} : montant illisible (${JSON.stringify(body).slice(0, 160)}) — ignorée.`);
        continue;
      }
      // TVA : 0 sur l'affranchissement, taux standard sur le contenu.
      const ttc = Number.isFinite(contenuHt) && Number.isFinite(affr)
        ? Math.round((affr + contenuHt * 1.2) * 100) / 100
        : Math.round(totalHt * 1.2 * 100) / 100;
      const ht = totalHt;
      await insertCost(
        {
          provider: "merci-facteur",
          kind: "letter",
          amount_eur: ttc,
          prospect_id: letter.prospect_id,
          occurred_at: letter.sent_at,
          detail: { backfill: true, ref, ht, ttc },
        },
        `courrier réf ${ref} (prospect ${letter.prospect_id})`,
      );
      if (APPLY && letter.send_price_ttc == null) {
        await db.from("prospect_letter").update({ send_price_ht: ht, send_price_ttc: ttc }).eq("id", letter.id);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Images IA d'articles : estimation par pizzeria (lignes done, sous-compte).
// ---------------------------------------------------------------------------
console.log("\n2. Images IA d'articles (estimation)");
const { data: images } = await db.from("menu_item_ai_image").select("pizzeria_id").eq("status", "done");
const imagesByPz = new Map();
for (const row of images ?? []) imagesByPz.set(row.pizzeria_id, (imagesByPz.get(row.pizzeria_id) ?? 0) + 1);
for (const [pizzeriaId, count] of imagesByPz) {
  if (hasBackfillLine("menu-item-image", pizzeriaId)) {
    console.log(`  pizzeria ${pizzeriaId} déjà backfillée — ignorée.`);
    continue;
  }
  await insertCost(
    {
      provider: "openai-image",
      kind: "menu-item-image",
      amount_eur: count * BACKFILL_IMAGE_COST_EUR,
      pizzeria_id: pizzeriaId,
      prospect_id: prospectByPz.get(pizzeriaId) ?? null,
      detail: { backfill: true, estimated: true, count },
    },
    `${count} image(s) pour pizzeria ${pizzeriaId}`,
  );
}
if (!imagesByPz.size) console.log("  aucune image générée — rien à faire.");

// ---------------------------------------------------------------------------
// 3. Bibliothèques plateforme (boissons + suppléments) : frais mutualisés.
// ---------------------------------------------------------------------------
console.log("\n3. Bibliothèques plateforme (estimation, frais mutualisés)");
for (const [table, kind] of [
  ["platform_drink_image", "platform-drink"],
  ["platform_supplement_image", "platform-supplement"],
]) {
  const { count } = await db.from(table).select("*", { count: "exact", head: true }).eq("status", "done");
  if (!count) {
    console.log(`  ${table} : aucune image — rien à faire.`);
    continue;
  }
  if (hasBackfillLine(kind, null)) {
    console.log(`  ${kind} déjà backfillé — ignoré.`);
    continue;
  }
  await insertCost(
    {
      provider: "openai-image",
      kind,
      amount_eur: count * BACKFILL_IMAGE_COST_EUR,
      detail: { backfill: true, estimated: true, count },
    },
    `${count} image(s) ${kind}`,
  );
}

// ---------------------------------------------------------------------------
// 4. Imports de carte et photos Google : estimation par pizzeria.
// ---------------------------------------------------------------------------
console.log("\n4. Imports de carte (estimation)");
const { data: imports } = await db.from("menu_import").select("pizzeria_id");
const importsByPz = new Map();
for (const row of imports ?? []) importsByPz.set(row.pizzeria_id, (importsByPz.get(row.pizzeria_id) ?? 0) + 1);
for (const [pizzeriaId, count] of importsByPz) {
  if (hasBackfillLine("menu-import", pizzeriaId)) {
    console.log(`  pizzeria ${pizzeriaId} déjà backfillée — ignorée.`);
    continue;
  }
  await insertCost(
    {
      provider: "openai-text",
      kind: "menu-import",
      amount_eur: count * BACKFILL_MENU_IMPORT_COST_EUR,
      pizzeria_id: pizzeriaId,
      prospect_id: prospectByPz.get(pizzeriaId) ?? null,
      detail: { backfill: true, estimated: true, count },
    },
    `${count} import(s) pour pizzeria ${pizzeriaId}`,
  );
}
if (!importsByPz.size) console.log("  aucun import — rien à faire.");

console.log("\n5. Photos Google (estimation)");
const { data: fetches } = await db.from("google_photo_fetch").select("pizzeria_id, photos_count").eq("status", "done");
for (const f of fetches ?? []) {
  if (hasBackfillLine("google-photos", f.pizzeria_id)) {
    console.log(`  pizzeria ${f.pizzeria_id} déjà backfillée — ignorée.`);
    continue;
  }
  // 1 recherche catégories + ~20 photos/page (+1 recherche de fiche éventuelle).
  const searches = 2 + Math.ceil((f.photos_count ?? 0) / 20);
  await insertCost(
    {
      provider: "serpapi",
      kind: "google-photos",
      amount_eur: serpEur(searches),
      pizzeria_id: f.pizzeria_id,
      prospect_id: prospectByPz.get(f.pizzeria_id) ?? null,
      detail: { backfill: true, estimated: true, searches, photos: f.photos_count ?? 0 },
    },
    `~${searches} recherche(s) pour pizzeria ${f.pizzeria_id}`,
  );
}
if (!fetches?.length) console.log("  aucun fetch — rien à faire.");

console.log(`\n${planned} ligne(s) ${APPLY ? "écrite(s)" : "à écrire (relance avec --apply)"}.`);
