import { describe, expect, it } from "vitest";
import { callerPhoneFR, resolveClientPhone } from "./caller";

describe("callerPhoneFR", () => {
  it("rend le numéro français de l'appelant, au format national", () => {
    expect(callerPhoneFR("+33698765432")).toBe("0698765432");
    expect(callerPhoneFR("0033 4 42 00 00 00")).toBe("0442000000");
    expect(callerPhoneFR("06 98 76 54 32")).toBe("0698765432");
  });
  it("ne retient ni un numéro masqué, ni un numéro étranger", () => {
    for (const hidden of [null, undefined, "", "anonymous", "Anonymous", "restricted", "+266696687", "+447911123456"]) expect(callerPhoneFR(hidden)).toBeNull();
  });
  it("écarte les lignes de la pizzeria : un renvoi d'appel peut présenter le numéro renvoyé", () => {
    expect(callerPhoneFR("+33442000000", ["04 42 00 00 00", "+33973900000"])).toBeNull();
    expect(callerPhoneFR("+33973900000", ["04 42 00 00 00", "+33973900000"])).toBeNull();
    expect(callerPhoneFR("+33698765432", ["04 42 00 00 00", "+33973900000", null, ""])).toBe("0698765432");
  });
});

describe("resolveClientPhone", () => {
  const caller = "0698765432";

  it("retient le numéro de l'appelant quand rien n'est dicté", () => {
    expect(resolveClientPhone(undefined, caller)).toEqual({ phone: caller, from: "appelant" });
    expect(resolveClientPhone("", caller)).toEqual({ phone: caller, from: "appelant" });
    expect(resolveClientPhone("je ne sais plus", caller)).toEqual({ phone: caller, from: "appelant" });
  });
  it("corrige un numéro mal entendu : à un ou deux chiffres près, c'est celui de l'appelant", () => {
    // L'appel d'essai du 02/10/2026 : « cinquante-quatre » compris « vingt-quatre ».
    expect(resolveClientPhone("06 98 76 24 32", caller)).toEqual({ phone: caller, from: "appelant" });
    expect(resolveClientPhone("0698762433", caller)).toEqual({ phone: caller, from: "appelant" });
  });
  it("prend le numéro dicté quand il est franchement autre", () => {
    expect(resolveClientPhone("07 81 22 33 44", caller)).toEqual({ phone: "0781223344", from: "dicte" });
    expect(resolveClientPhone("0698762533", caller)).toEqual({ phone: "0698762533", from: "dicte" });
  });
  it("sans numéro d'appelant : le numéro dicté, ou rien", () => {
    expect(resolveClientPhone("06 12 34 56 78", null)).toEqual({ phone: "0612345678", from: "dicte" });
    expect(resolveClientPhone(undefined, null)).toEqual({ phone: null, from: null });
    expect(resolveClientPhone("12", null)).toEqual({ phone: null, from: null });
  });
});
