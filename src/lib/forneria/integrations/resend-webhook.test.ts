import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { concernsDomain, extractAddress, verifySvixSignature } from "./resend-webhook";

/** Vecteur maison : secret base64 connu, signature calculée comme Svix. */
const SECRET_BYTES = Buffer.from("cle-de-test-svix-forneria-123456");
const SECRET = `whsec_${SECRET_BYTES.toString("base64")}`;
const ID = "msg_2abc";
const TIMESTAMP = "1700000000";
const NOW_MS = 1_700_000_000_000;
const PAYLOAD = '{"type":"email.received","data":{"email_id":"re_1"}}';

function sign(payload: string, id = ID, timestamp = TIMESTAMP): string {
  const mac = createHmac("sha256", SECRET_BYTES).update(`${id}.${timestamp}.${payload}`).digest("base64");
  return `v1,${mac}`;
}

describe("verifySvixSignature", () => {
  const base = { secret: SECRET, id: ID, timestamp: TIMESTAMP, payload: PAYLOAD, nowMs: NOW_MS };

  it("accepte une signature valide", () => {
    expect(verifySvixSignature({ ...base, signature: sign(PAYLOAD) })).toBe(true);
  });

  it("accepte aussi le secret sans préfixe whsec_", () => {
    expect(
      verifySvixSignature({ ...base, secret: SECRET_BYTES.toString("base64"), signature: sign(PAYLOAD) })
    ).toBe(true);
  });

  it("refuse un payload altéré", () => {
    expect(verifySvixSignature({ ...base, payload: PAYLOAD + " ", signature: sign(PAYLOAD) })).toBe(false);
  });

  it("refuse une signature d'un autre secret", () => {
    const other = createHmac("sha256", Buffer.from("autre-secret")).update(`${ID}.${TIMESTAMP}.${PAYLOAD}`).digest("base64");
    expect(verifySvixSignature({ ...base, signature: `v1,${other}` })).toBe(false);
  });

  it("trouve la bonne signature parmi plusieurs candidats (rotation)", () => {
    expect(
      verifySvixSignature({ ...base, signature: `v1,AAAA ${sign(PAYLOAD)} v2,BBBB` })
    ).toBe(true);
  });

  it("refuse un timestamp hors tolérance (anti-rejeu)", () => {
    expect(
      verifySvixSignature({ ...base, signature: sign(PAYLOAD), nowMs: NOW_MS + 6 * 60 * 1000 })
    ).toBe(false);
  });

  it("accepte un décalage dans la tolérance", () => {
    expect(
      verifySvixSignature({ ...base, signature: sign(PAYLOAD), nowMs: NOW_MS + 4 * 60 * 1000 })
    ).toBe(true);
  });

  it("refuse en-têtes ou secret vides", () => {
    expect(verifySvixSignature({ ...base, signature: "" })).toBe(false);
    expect(verifySvixSignature({ ...base, secret: "", signature: sign(PAYLOAD) })).toBe(false);
    expect(verifySvixSignature({ ...base, timestamp: "pas-un-nombre", signature: sign(PAYLOAD) })).toBe(false);
  });
});

describe("concernsDomain", () => {
  it("accepte le domaine exact et ses sous-domaines", () => {
    expect(concernsDomain(["pierre@forneria.fr"], "forneria.fr")).toBe(true);
    expect(concernsDomain(["crm@reply.forneria.fr"], "forneria.fr")).toBe(true);
    expect(concernsDomain(["Tony <crm@reply.forneria.fr>"], "forneria.fr")).toBe(true);
  });

  it("refuse les autres domaines du compte Resend (qworo)", () => {
    expect(concernsDomain(["contact@qworo.com"], "forneria.fr")).toBe(false);
    expect(concernsDomain(["contact@staging.qworo.fr"], "forneria.fr")).toBe(false);
    // Pas de piège par suffixe : notforneria.fr ≠ *.forneria.fr.
    expect(concernsDomain(["x@notforneria.fr"], "forneria.fr")).toBe(false);
  });

  it("accepte dès qu'UN destinataire est chez nous", () => {
    expect(concernsDomain(["a@qworo.com", "crm@reply.forneria.fr"], "forneria.fr")).toBe(true);
  });

  it("ne filtre rien sans domaine configuré", () => {
    expect(concernsDomain(["contact@qworo.com"], "")).toBe(true);
  });
});

describe("extractAddress", () => {
  it("extrait l'adresse d'un display name", () => {
    expect(extractAddress("Tony Pizzas <Tony@Pizza.fr>")).toBe("tony@pizza.fr");
  });

  it("accepte une adresse nue", () => {
    expect(extractAddress(" tony@pizza.fr ")).toBe("tony@pizza.fr");
  });

  it("renvoie null sur une chaîne sans adresse", () => {
    expect(extractAddress("Tony Pizzas")).toBeNull();
    expect(extractAddress("")).toBeNull();
  });
});
