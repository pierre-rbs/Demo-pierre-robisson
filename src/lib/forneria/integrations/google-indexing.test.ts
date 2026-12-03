// @vitest-environment node
import { createVerify, generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildAssertion,
  indexingConfigured,
  notifyGoogleIndexing,
  parseIndexingCredentials,
  resetIndexingTokenCache,
} from "./google-indexing";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const JSON_CREDS = JSON.stringify({ type: "service_account", client_email: "indexer@forneria.iam.gserviceaccount.com", private_key: PEM });

describe("parseIndexingCredentials", () => {
  it("lit le JSON brut du compte de service", () => {
    expect(parseIndexingCredentials(JSON_CREDS)).toEqual({ clientEmail: "indexer@forneria.iam.gserviceaccount.com", privateKey: PEM });
  });

  it("lit le même JSON encodé en base64", () => {
    expect(parseIndexingCredentials(Buffer.from(JSON_CREDS).toString("base64"))?.clientEmail).toBe("indexer@forneria.iam.gserviceaccount.com");
  });

  it("rétablit les retours à la ligne d'une clé recopiée avec des \\n littéraux", () => {
    const flat = JSON.stringify({ client_email: "a@b.c", private_key: "-----BEGIN-----\\nABC\\n-----END-----" });
    expect(parseIndexingCredentials(flat)?.privateKey).toBe("-----BEGIN-----\nABC\n-----END-----");
  });

  it("rend null sur une valeur vide ou illisible", () => {
    for (const raw of [undefined, null, "", "   ", "pas du json", "{}", '{"client_email":"a@b.c"}']) {
      expect(parseIndexingCredentials(raw)).toBeNull();
    }
  });
});

describe("buildAssertion", () => {
  it("signe un JWT RS256 que la clé publique vérifie, avec la bonne portée", () => {
    const jwt = buildAssertion({ clientEmail: "indexer@x.iam.gserviceaccount.com", privateKey: PEM }, 1_000_000);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({
      iss: "indexer@x.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/indexing",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_000_000,
      exp: 1_003_600,
    });
    expect(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
  });
});

describe("notifyGoogleIndexing", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    resetIndexingTokenCache();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GOOGLE_INDEXING_CREDENTIALS", JSON_CREDS);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("ne fait rien sans identifiants", async () => {
    vi.stubEnv("GOOGLE_INDEXING_CREDENTIALS", "");
    expect(indexingConfigured()).toBe(false);
    expect(await notifyGoogleIndexing("https://forneria.fr/forum/emploi/x", "URL_UPDATED")).toMatchObject({ ok: false, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignore les URL non https (dev local)", async () => {
    expect(await notifyGoogleIndexing("http://localhost:3100/forum/emploi/x", "URL_UPDATED")).toMatchObject({ skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("échange le JWT contre un jeton, publie, puis réutilise le jeton", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));

    expect(await notifyGoogleIndexing("https://forneria.fr/forum/emploi/a", "URL_UPDATED")).toEqual({ ok: true });
    expect(await notifyGoogleIndexing("https://forneria.fr/forum/emploi/b", "URL_DELETED")).toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
    expect(String(tokenInit.body)).toContain("grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer");
    const [publishUrl, publishInit] = fetchMock.mock.calls[2];
    expect(publishUrl).toBe("https://indexing.googleapis.com/v3/urlNotifications:publish");
    expect(publishInit.headers.authorization).toBe("Bearer tok");
    expect(JSON.parse(publishInit.body)).toEqual({ url: "https://forneria.fr/forum/emploi/b", type: "URL_DELETED" });
  });

  it("rend l'erreur de Google sans lever (propriété Search Console manquante)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "Permission denied. Failed to verify the URL ownership." } }), { status: 403 }));
    expect(await notifyGoogleIndexing("https://forneria.fr/forum/emploi/a", "URL_UPDATED")).toEqual({
      ok: false,
      status: 403,
      error: "Permission denied. Failed to verify the URL ownership.",
    });
  });

  it("rend l'erreur quand le jeton est refusé", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error_description: "Invalid JWT Signature." }), { status: 400 }));
    const res = await notifyGoogleIndexing("https://forneria.fr/forum/emploi/a", "URL_UPDATED");
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toContain("Invalid JWT Signature.");
  });
});
