import "server-only";
/**
 * Forneria — envoi postal du courrier de prospection via Merci Facteur
 * (impression + affranchissement La Poste, API v1.2).
 *
 * Contrat calqué sur la classe PHP OFFICIELLE (github.com/MerciFacteur/
 * Merci-facteur-API/php-class/apiMf.class.php) — la doc publique ne le
 * détaille pas :
 *  - base https://www.merci-facteur.com/api/1.2/prod/service/<endpoint> ;
 *  - auth par HEADERS `ww-*` (jamais dans le body) : getToken en GET signé
 *    (ww-service-signature = HMAC-SHA256(serviceId + ts, secretKey),
 *    ww-timestamp, ww-service-id, ww-authorized-ip), puis ww-access-token +
 *    ww-service-id partout ;
 *  - POST en multipart/form-data, les objets (adress, content) en champs
 *    JSON-encodés ;
 *  - tout envoi est rattaché à un « utilisateur » du compte : getUserId par
 *    email (setUser à la première fois), puis setNewAdress exp/dest, puis
 *    sendCourrier (PDF base64, modeEnvoi normal) → envoi_id.
 *
 * Le token du dashboard « Vos informations API » (longue durée) peut être
 * posé directement (MERCI_FACTEUR_ACCESS_TOKEN) : getToken est alors sauté.
 * L'expéditeur vient des env vars LETTER_SENDER_* — c'est toujours Forneria
 * qui écrit.
 *
 * Merci Facteur n'a pas d'environnement de test public (un envoi réel doit
 * être annulé via leur SAV) : MERCI_FACTEUR_SANDBOX=1 court-circuite l'appel
 * réseau et simule un envoi réussi (référence `sandbox-…`) — pour valider
 * tout le flux CRM en local sans compte ni frais.
 */
import { createHmac } from "node:crypto";
import { parseMerciFacteurPrice } from "../api-pricing";

const API_BASE = "https://www.merci-facteur.com/api/1.2/prod/service";

/** Adresse postale validée du destinataire. */
export type LetterRecipient = {
  name: string;
  address: string;
  postalCode: string;
  city: string;
};

/** Mode simulation locale (aucun appel réseau, aucun frais) — affiché comme
 * badge « SANDBOX » dans la confirmation d'envoi du CRM. */
export function isMerciFacteurSandbox(): boolean {
  return process.env.MERCI_FACTEUR_SANDBOX === "1";
}
const isSandbox = isMerciFacteurSandbox;

function serviceId(): string {
  return process.env.MERCI_FACTEUR_SERVICE_ID ?? "";
}

/** Prestataire utilisable : sandbox local, ou service id + (access token du
 * dashboard OU secret key). Conditionne l'affichage du bouton d'envoi dans le
 * CRM. Le service id est requis même avec un token fixe (header ww-service-id
 * sur chaque appel). */
export function isMerciFacteurConfigured(): boolean {
  return (
    isSandbox() ||
    (!!serviceId() && !!(process.env.MERCI_FACTEUR_ACCESS_TOKEN || process.env.MERCI_FACTEUR_SECRET_KEY))
  );
}

/**
 * Valide et normalise l'adresse du destinataire — fonction pure, testable.
 * Erreurs en français, affichées telles quelles dans le CRM.
 */
export function buildLetterRecipient(input: {
  name: string;
  address: string | null;
  postalCode: string | null;
  city: string | null;
}): { ok: true; recipient: LetterRecipient } | { ok: false; error: string } {
  const name = input.name.trim();
  const address = input.address?.trim() ?? "";
  const postalCode = input.postalCode?.trim() ?? "";
  const city = input.city?.trim() ?? "";
  if (!name) return { ok: false, error: "Le nom du destinataire est vide." };
  if (!address) return { ok: false, error: "Renseigne l'adresse (rue et numéro) sur la carte." };
  if (!/^\d{5}$/.test(postalCode)) return { ok: false, error: "Renseigne un code postal à 5 chiffres sur la carte." };
  if (!city) return { ok: false, error: "Renseigne la ville sur la carte." };
  return { ok: true, recipient: { name, address, postalCode, city } };
}

type CallResult = { ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string };

/**
 * Appel API — GET nu ou POST multipart/form-data (le serveur attend le format
 * de CURLOPT_POSTFIELDS + array PHP). Ne throw jamais (réseau → status 0).
 * Les réponses portent toutes { success, error } : success false = erreur
 * métier même en HTTP 200.
 */
async function call(
  path: string,
  opts: { headers: Record<string, string>; form?: Record<string, string> },
): Promise<CallResult> {
  try {
    let body: FormData | undefined;
    if (opts.form) {
      body = new FormData();
      for (const [key, value] of Object.entries(opts.form)) body.append(key, value);
    }
    const res = await fetch(`${API_BASE}${path}`, {
      method: opts.form ? "POST" : "GET",
      headers: opts.headers,
      body,
      cache: "no-store",
    });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      /* réponse non-JSON : data reste vide, raw porte le détail */
    }
    // Le code d'erreur API peut être une string, mais aussi un objet/tableau —
    // toujours le restituer (il finit dans send_error et le CRM l'affiche).
    const apiError =
      typeof data.error === "string" ? data.error : data.error != null ? JSON.stringify(data.error) : "";
    if (!res.ok) {
      const detail = apiError || raw.slice(0, 300).trim();
      return { ok: false, status: res.status, error: detail || `Merci Facteur a répondu ${res.status}.` };
    }
    if (data.success === false) {
      return { ok: false, status: res.status, error: apiError || "Erreur Merci Facteur." };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0, error: "Merci Facteur injoignable." };
  }
}

function authedHeaders(token: string): Record<string, string> {
  return { "ww-access-token": token, "ww-service-id": serviceId() };
}

/** Token d'accès : celui du dashboard s'il est posé (MERCI_FACTEUR_ACCESS_TOKEN,
 * générable longue durée depuis « Vos informations API » — le plus simple),
 * sinon getToken signé HMAC-SHA256(serviceId + ts, secretKey). */
async function getToken(): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const fixed = process.env.MERCI_FACTEUR_ACCESS_TOKEN;
  if (fixed) return { ok: true, token: fixed };
  const secretKey = process.env.MERCI_FACTEUR_SECRET_KEY ?? "";
  const timestamp = Math.floor(Date.now() / 1000);
  const hash = createHmac("sha256", secretKey).update(`${serviceId()}${timestamp}`).digest("hex");
  const res = await call("/getToken", {
    headers: {
      "ww-service-signature": hash,
      "ww-timestamp": String(timestamp),
      "ww-service-id": serviceId(),
      // Vide = pas de restriction d'IP (indispensable sur Vercel, IP sortantes variables).
      "ww-authorized-ip": process.env.MERCI_FACTEUR_AUTHORIZED_IPS ?? "",
    },
  });
  if (!res.ok) return { ok: false, error: `Authentification Merci Facteur refusée : ${res.error}` };
  const token = typeof res.data.token === "string" ? res.data.token : "";
  if (!token) return { ok: false, error: "Authentification Merci Facteur : réponse sans token." };
  return { ok: true, token };
}

/** Email de l'« utilisateur » du compte auquel les envois sont rattachés —
 * identifiant interne Merci Facteur, un seul pour toute la plateforme. */
function userEmail(): string {
  return process.env.MERCI_FACTEUR_USER_EMAIL || "crm@forneria.fr";
}

/** user_id de l'utilisateur plateforme, créé à la première utilisation. */
async function ensureUser(token: string): Promise<{ ok: true; idUser: string } | { ok: false; error: string }> {
  const readId = (data: Record<string, unknown>): string => {
    const raw = data.user_id ?? data.idUser ?? data.userId;
    return raw == null ? "" : String(raw);
  };
  const found = await call(`/getUserId?emailUser=${encodeURIComponent(userEmail())}`, { headers: authedHeaders(token) });
  if (found.ok && readId(found.data)) return { ok: true, idUser: readId(found.data) };

  const created = await call("/setUser", {
    headers: authedHeaders(token),
    form: { emailUser: userEmail(), first_name: "Forneria", last_name: "CRM" },
  });
  if (!created.ok) return { ok: false, error: `Création de l'utilisateur Merci Facteur refusée : ${created.error}` };
  const idUser = readId(created.data);
  if (!idUser) return { ok: false, error: "Merci Facteur n'a pas renvoyé d'identifiant utilisateur." };
  return { ok: true, idUser };
}

/** Normalisation pour rapprocher deux écritures d'une même adresse : l'API
 * renvoie parfois des entités HTML (&eacute;…) et la casse/ponctuation varie. */
function normalizeForMatch(value: unknown): string {
  return String(value ?? "")
    .replace(/&([a-z])(?:acute|grave|circ|uml|cedil|tilde|ring);/gi, "$1")
    .replace(/&(?:amp|#38);/gi, "&")
    .replace(/&(?:#39|apos|rsquo);/gi, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Retrouve dans le carnet (retour listAdress) l'adresse identique à `a` —
 * fonction pure, testable. Le nom peut être rangé en `nom` ou en `societe`.
 * Retourne l'id, ou "" si aucune entrée ne correspond.
 */
export function matchExistingAddress(list: unknown, a: LetterRecipient): string {
  if (!Array.isArray(list)) return "";
  const wanted = {
    name: normalizeForMatch(a.name),
    adresse1: normalizeForMatch(a.address),
    cp: normalizeForMatch(a.postalCode),
    ville: normalizeForMatch(a.city),
  };
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    if (
      normalizeForMatch(e.adresse1) === wanted.adresse1 &&
      normalizeForMatch(e.cp) === wanted.cp &&
      normalizeForMatch(e.ville) === wanted.ville &&
      (normalizeForMatch(e.nom) === wanted.name || normalizeForMatch(e.societe) === wanted.name)
    ) {
      return e.id == null ? "" : String(e.id);
    }
  }
  return "";
}

/** Crée une adresse exp ou dest — tous les champs du gabarit doivent être
 * présents (chaîne vide si inutilisé), pays orthographié comme getCountry().
 * L'API refuse les doublons (ADRESS_ALREADY_EXIST) : dans ce cas l'adresse a
 * déjà été créée lors d'un essai précédent, on retrouve son id via listAdress. */
async function createAddress(
  token: string,
  idUser: string,
  type: "exp" | "dest",
  a: LetterRecipient,
): Promise<{ ok: true; idAdress: string } | { ok: false; error: string }> {
  const adress = {
    // Gabarit COMPLET pour exp comme dest : la doc exige d'envoyer les champs
    // inutilisés en chaîne vide, et omettre `logo` (pourtant « uniquement
    // expéditeur ») vaut un INFO_ADDRESS_MISSING sur le destinataire.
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
    // Orthographe conforme getCountry() : les pays sont renvoyés en MAJUSCULES.
    pays: "FRANCE",
  };
  const res = await call(`/setNewAdress?idUser=${encodeURIComponent(idUser)}&type=${type}`, {
    headers: authedHeaders(token),
    form: { adress: JSON.stringify(adress) },
  });
  if (!res.ok) {
    if (res.error.includes("ADRESS_ALREADY_EXIST")) {
      const listed = await call(`/listAdress?idUser=${encodeURIComponent(idUser)}&type=${type}`, {
        headers: authedHeaders(token),
      });
      const existing = listed.ok ? matchExistingAddress(listed.data.adress, a) : "";
      if (existing) return { ok: true, idAdress: existing };
    }
    return { ok: false, error: `Adresse ${type === "exp" ? "expéditeur" : "destinataire"} refusée : ${res.error}` };
  }
  const idAdress = res.data.adress_id == null ? "" : String(res.data.adress_id);
  if (!idAdress) return { ok: false, error: "Merci Facteur n'a pas renvoyé d'identifiant d'adresse." };
  return { ok: true, idAdress };
}

function senderFromEnv(): { ok: true; sender: LetterRecipient } | { ok: false; error: string } {
  const res = buildLetterRecipient({
    name: process.env.LETTER_SENDER_NAME ?? "",
    address: process.env.LETTER_SENDER_ADDRESS ?? null,
    postalCode: process.env.LETTER_SENDER_POSTAL_CODE ?? null,
    city: process.env.LETTER_SENDER_CITY ?? null,
  });
  return res.ok ? { ok: true, sender: res.recipient } : res;
}

/**
 * Imprime et poste le PDF en courrier simple (modeEnvoi normal). Retourne
 * l'envoi_id Merci Facteur — persisté sur prospect_letter.send_ref (suivi via
 * getSuiviEnvoi, et indispensable au SAV pour annuler un envoi).
 */
export async function sendPostalLetter(input: {
  pdf: Buffer;
  recipient: LetterRecipient;
}): Promise<{ ok: true; ref: string; price: { ht: number; ttc: number } | null } | { ok: false; error: string }> {
  if (isSandbox()) {
    // Prix simulé réaliste (lettre verte 2 pages) : valide toute la chaîne
    // de suivi des coûts en local sans frais.
    return { ok: true, ref: `sandbox-${Date.now()}`, price: { ht: 1.35, ttc: 1.62 } };
  }

  const sender = senderFromEnv();
  if (!sender.ok) return { ok: false, error: `Expéditeur incomplet (env LETTER_SENDER_*) : ${sender.error}` };

  const auth = await getToken();
  if (!auth.ok) return { ok: false, error: auth.error };

  const user = await ensureUser(auth.token);
  if (!user.ok) return { ok: false, error: user.error };

  const [exp, dest] = await Promise.all([
    createAddress(auth.token, user.idUser, "exp", sender.sender),
    createAddress(auth.token, user.idUser, "dest", input.recipient),
  ]);
  if (!exp.ok) return exp;
  if (!dest.ok) return dest;

  const res = await call("/sendCourrier", {
    headers: authedHeaders(auth.token),
    form: {
      idUser: user.idUser,
      adress: JSON.stringify({ exp: exp.idAdress, dest: [dest.idAdress] }),
      // La classe officielle envoie toujours letter.files (null si base64) —
      // on reproduit le JSON à l'identique. print_sides est indispensable :
      // sans lui l'impression part en recto simple (constaté sur un envoi réel,
      // 2 feuilles pour 2 pages). La couleur, elle, n'a AUCUN paramètre API :
      // la FAQ officielle dit « imprimé comme le fichier envoyé, sans surcoût »
      // — un courrier arrivé en N&B malgré un PDF couleur = anomalie à signaler
      // au SAV avec l'envoi_id (send_ref).
      content: JSON.stringify({
        letter: { files: null, base64files: [input.pdf.toString("base64")], print_sides: "rectoverso" },
        photo: "",
        card: "",
      }),
      modeEnvoi: "normal",
    },
  });
  if (!res.ok) return { ok: false, error: `Envoi refusé par Merci Facteur : ${res.error}` };
  // envoi_id est documenté comme tableau d'entiers (un par destinataire).
  const rawRef = res.data.envoi_id;
  const ref = Array.isArray(rawRef) ? rawRef.map(String).join(",") : rawRef == null ? "" : String(rawRef);
  if (!ref) return { ok: false, error: "Merci Facteur n'a pas renvoyé d'identifiant d'envoi." };
  // Prix facturé (price.total.ht/ttc) : capture best-effort — l'envoi est
  // parti, un prix illisible ne doit jamais faire échouer l'action.
  return { ok: true, ref, price: parseMerciFacteurPrice(res.data.price) };
}
