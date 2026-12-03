/**
 * Diagnostic Merci Facteur — rejoue les étapes GRATUITES du flux d'envoi
 * (getToken → getUserId/setUser → getCountry → setNewAdress exp/dest →
 * listAdress) contre l'API réelle et affiche chaque statut HTTP + corps brut.
 * N'appelle JAMAIS sendCourrier (seul appel facturé).
 *
 * Usage (avec les clés prod dans l'environnement) :
 *   node --env-file=.env.merci-facteur scripts/merci-facteur-diag.mjs
 * ou en collant les variables en préfixe :
 *   MERCI_FACTEUR_SERVICE_ID=… MERCI_FACTEUR_ACCESS_TOKEN=… node scripts/merci-facteur-diag.mjs
 *
 * Variables lues : MERCI_FACTEUR_SERVICE_ID (requis), MERCI_FACTEUR_ACCESS_TOKEN
 * (sinon MERCI_FACTEUR_SECRET_KEY), MERCI_FACTEUR_USER_EMAIL (défaut
 * crm@forneria.fr), MERCI_FACTEUR_AUTHORIZED_IPS, LETTER_SENDER_* (facultatif —
 * testés comme adresse expéditeur s'ils sont posés).
 */
import { createHmac } from "node:crypto";

const API_BASE = "https://www.merci-facteur.com/api/1.2/prod/service";
const SERVICE_ID = process.env.MERCI_FACTEUR_SERVICE_ID ?? "";
const FIXED_TOKEN = process.env.MERCI_FACTEUR_ACCESS_TOKEN ?? "";
const SECRET_KEY = process.env.MERCI_FACTEUR_SECRET_KEY ?? "";
const USER_EMAIL = process.env.MERCI_FACTEUR_USER_EMAIL || "crm@forneria.fr";

if (!SERVICE_ID || (!FIXED_TOKEN && !SECRET_KEY)) {
  console.error(
    "Il manque MERCI_FACTEUR_SERVICE_ID + (MERCI_FACTEUR_ACCESS_TOKEN ou MERCI_FACTEUR_SECRET_KEY) dans l'environnement.",
  );
  process.exit(1);
}

let failures = 0;

async function call(label, path, { headers, form } = {}) {
  let body;
  if (form) {
    body = new FormData();
    for (const [k, v] of Object.entries(form)) body.append(k, v);
  }
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: form ? "POST" : "GET", headers, body });
  } catch (e) {
    failures++;
    console.log(`\n✖ ${label} — réseau KO : ${e.message}`);
    return { status: 0, data: {} };
  }
  const raw = await res.text();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch {
    /* non-JSON */
  }
  const ok = res.ok && data.success !== false;
  if (!ok) failures++;
  console.log(`\n${ok ? "✔" : "✖"} ${label} — HTTP ${res.status}`);
  console.log(`  ${raw.slice(0, 500).trim() || "(corps vide)"}`);
  return { status: res.status, data };
}

function authed(token) {
  return { "ww-access-token": token, "ww-service-id": SERVICE_ID };
}

// 1. Token
let token = FIXED_TOKEN;
if (token) {
  console.log("1. Token : MERCI_FACTEUR_ACCESS_TOKEN posé, getToken sauté.");
} else {
  const ts = Math.floor(Date.now() / 1000);
  const hash = createHmac("sha256", SECRET_KEY).update(`${SERVICE_ID}${ts}`).digest("hex");
  const r = await call("1. getToken", "/getToken", {
    headers: {
      "ww-service-signature": hash,
      "ww-timestamp": String(ts),
      "ww-service-id": SERVICE_ID,
      "ww-authorized-ip": process.env.MERCI_FACTEUR_AUTHORIZED_IPS ?? "",
    },
  });
  token = typeof r.data.token === "string" ? r.data.token : "";
  if (!token) {
    console.error("\nPas de token — inutile d'aller plus loin.");
    process.exit(1);
  }
}

// 2. Utilisateur
const readId = (d) => (d.user_id ?? d.idUser ?? d.userId ?? "") + "";
const found = await call(`2. getUserId (${USER_EMAIL})`, `/getUserId?emailUser=${encodeURIComponent(USER_EMAIL)}`, {
  headers: authed(token),
});
let idUser = readId(found.data);
if (!idUser) {
  const created = await call("2b. setUser", "/setUser", {
    headers: authed(token),
    form: { emailUser: USER_EMAIL, first_name: "Forneria", last_name: "CRM" },
  });
  idUser = readId(created.data);
}
if (!idUser) {
  console.error("\nPas d'idUser — inutile d'aller plus loin.");
  process.exit(1);
}
console.log(`\n→ idUser = ${idUser}`);

// 3. Orthographe conforme des pays (vérifie que « FRANCE » est la bonne)
const country = await call("3. getCountry (zone fr)", "/getCountry?zone[]=fr", { headers: authed(token) });
if (Array.isArray(country.data.country)) console.log(`  → pays zone fr : ${JSON.stringify(country.data.country)}`);

// 4. Adresses — mêmes gabarits que merci-facteur.ts
const mkAdress = (a) => ({
  // Gabarit complet (identique à merci-facteur.ts) : les champs inutilisés
  // partent en chaîne vide, logo compris — même pour un destinataire.
  logo: "",
  civilite: "",
  nom: a.name,
  prenom: "",
  societe: "",
  adresse1: a.address,
  adresse2: "",
  adresse3: "",
  cp: a.postalCode,
  ville: a.city,
  pays: "FRANCE",
});
const sender = {
  name: process.env.LETTER_SENDER_NAME || "Forneria Diagnostic",
  address: process.env.LETTER_SENDER_ADDRESS || "1 rue de la Paix",
  postalCode: process.env.LETTER_SENDER_POSTAL_CODE || "75002",
  city: process.env.LETTER_SENDER_CITY || "Paris",
};
const dest = { name: "Pizzeria Diagnostic", address: "10 avenue de la République", postalCode: "69001", city: "Lyon" };
for (const [type, a] of [["exp", sender], ["dest", dest]]) {
  await call(
    `4. setNewAdress ${type}`,
    `/setNewAdress?idUser=${encodeURIComponent(idUser)}&type=${type}`,
    { headers: authed(token), form: { adress: JSON.stringify(mkAdress(a)) } },
  );
}

// 5. Relire les adresses créées
await call("5. listAdress dest", `/listAdress?idUser=${encodeURIComponent(idUser)}&type=dest`, {
  headers: authed(token),
});

console.log(
  failures === 0
    ? "\nTout est vert jusqu'à sendCourrier : si le 400 persiste à l'envoi, il vient du payload sendCourrier ou du crédit — le message d'erreur détaillé s'affiche désormais dans le CRM."
    : `\n${failures} étape(s) en échec — le corps de réponse ci-dessus donne le code d'erreur exact.`,
);
