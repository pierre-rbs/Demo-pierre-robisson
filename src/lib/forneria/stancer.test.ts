import { afterEach, describe, expect, it, vi } from "vitest";
import { createCheckout, stancerTestKeysAllowed } from "./stancer";

describe("createCheckout", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("demande le 3-D Secure, sans quoi les banques françaises refusent (A1)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "paym_test" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await createCheckout({
      secretKey: "stest_x",
      amountCents: 1600,
      description: "Pizzeria Pilote · #1049",
      orderId: "order-1",
      returnUrl: "https://forneria.fr/pizza-power-monclar/commande/retour?order=order-1",
    });

    expect(res).toEqual({ ok: true, id: "paym_test" });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.auth).toEqual({ status: "request" });
    expect(body.device).toBeUndefined();
  });
});

describe("stancerTestKeysAllowed", () => {
  it("accepte les clés de test en développement et dans les tests", () => {
    expect(stancerTestKeysAllowed({ NODE_ENV: "development" })).toBe(true);
    expect(stancerTestKeysAllowed({ NODE_ENV: "test" })).toBe(true);
  });

  it("les refuse en prod, en preview Vercel et sans NODE_ENV", () => {
    expect(stancerTestKeysAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(stancerTestKeysAllowed({})).toBe(false);
  });
});
