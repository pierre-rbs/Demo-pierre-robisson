import { describe, expect, it } from "vitest";
import { orderConfirmedSms, orderRecapSms, orderRefusedSms, slotPhrase } from "./sms-texts";

const now = new Date(Date.UTC(2026, 8, 22, 8, 0)); // mardi 22/09/2026, 10h00 à Paris

describe("slotPhrase", () => {
  it("dit le jour comme on le dit, en minuscule, avec l'heure", () => {
    expect(slotPhrase("2026-9-22", 19 * 60 + 30, now, "Europe/Paris")).toBe("aujourd'hui à 19h30");
    expect(slotPhrase("2026-9-23", 18 * 60 + 30, now, "Europe/Paris")).toBe("demain à 18h30");
    expect(slotPhrase("2026-9-25", 20 * 60, now, "Europe/Paris")).toBe("vendredi 25 sept. à 20h00");
    expect(slotPhrase(null, null, now)).toBe("dès que possible");
  });
});

describe("textes", () => {
  const base = { pizzeriaName: "Bella Napoli", ref: "#1043", slot: "demain à 19h30" };
  it("récap : lieu, créneau, montant, et la mention d'attente en mode validation", () => {
    const s = orderRecapSms({ ...base, total: 27.5, mode: "emporter", toConfirm: false });
    expect(s).toBe("Bella Napoli : commande #1043 enregistrée à emporter pour demain à 19h30, 27,50 € à régler sur place.");
    expect(orderRecapSms({ ...base, total: 20, mode: "livraison", toConfirm: true })).toContain("en livraison");
    expect(orderRecapSms({ ...base, total: 20, mode: "livraison", toConfirm: true })).toContain("confirme par SMS");
    expect(orderRecapSms({ ...base, total: 20, mode: "livraison", toConfirm: true })).toContain("20 €");
  });
  it("confirmation et refus tiennent en un segment", () => {
    expect(orderConfirmedSms(base).length).toBeLessThanOrEqual(160);
    expect(orderRefusedSms({ ...base, phone: "04 42 00 00 00" }).length).toBeLessThanOrEqual(160);
    expect(orderRefusedSms(base)).not.toContain("Appelez");
  });
  it("reste dans l'alphabet GSM (pas de ê, î, ô, ç ni de tiret cadratin)", () => {
    for (const s of [orderRecapSms({ ...base, total: 27.5, mode: "emporter", toConfirm: true }), orderConfirmedSms(base), orderRefusedSms(base)]) {
      expect(s).not.toMatch(/[êîôçœ—–]/);
    }
  });
});
