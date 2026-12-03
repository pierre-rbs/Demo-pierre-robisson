import { describe, it, expect } from "vitest";
import { validateBuyerEmail, isTransferClaimable, claimRefusalReason } from "./owner-transfer-rules";

describe("validateBuyerEmail", () => {
  it("refuse un email au format invalide", () => {
    for (const raw of ["", "  ", "repreneur", "repreneur@", "a@b", "a b@c.fr"]) {
      expect(validateBuyerEmail("vendeur@exemple.fr", raw).ok).toBe(false);
    }
  });

  it("refuse l'email du vendeur, même avec casse et espaces différents", () => {
    const res = validateBuyerEmail("Vendeur@Exemple.fr ", "  VENDEUR@exemple.FR ");
    expect(res).toEqual({ ok: false, error: "C'est ton propre email — saisis celui du repreneur." });
  });

  it("normalise l'email du repreneur en trim + lowercase", () => {
    expect(validateBuyerEmail("vendeur@exemple.fr", "  Repreneur@Exemple.FR ")).toEqual({
      ok: true,
      email: "repreneur@exemple.fr",
    });
  });

  it("accepte sans email vendeur connu (garde tout de même le format)", () => {
    expect(validateBuyerEmail(null, "repreneur@exemple.fr")).toEqual({ ok: true, email: "repreneur@exemple.fr" });
  });
});

describe("isTransferClaimable", () => {
  const now = new Date("2026-08-14T12:00:00Z");
  const base = { status: "pending", expires_at: "2026-09-01T00:00:00Z", from_owner_id: "seller-1" };

  it("réclamable : pending, non expiré, owner inchangé", () => {
    expect(isTransferClaimable(base, "seller-1", now)).toBe(true);
  });

  it("refuse un transfert expiré", () => {
    expect(isTransferClaimable({ ...base, expires_at: "2026-08-14T12:00:00Z" }, "seller-1", now)).toBe(false);
    expect(isTransferClaimable({ ...base, expires_at: "2026-08-01T00:00:00Z" }, "seller-1", now)).toBe(false);
  });

  it("refuse un transfert annulé ou déjà réclamé", () => {
    expect(isTransferClaimable({ ...base, status: "cancelled" }, "seller-1", now)).toBe(false);
    expect(isTransferClaimable({ ...base, status: "claimed" }, "seller-1", now)).toBe(false);
  });

  it("refuse si l'owner a changé entre-temps ou a disparu", () => {
    expect(isTransferClaimable(base, "autre-owner", now)).toBe(false);
    expect(isTransferClaimable(base, null, now)).toBe(false);
  });
});

describe("claimRefusalReason", () => {
  it("refuse le vendeur lui-même", () => {
    expect(claimRefusalReason({ targetId: "seller-1", fromOwnerId: "seller-1", targetPizzeriaCount: 0 })).toBe(
      "Ce site t'appartient déjà.",
    );
  });

  it("refuse un compte qui possède déjà un établissement", () => {
    expect(claimRefusalReason({ targetId: "buyer-1", fromOwnerId: "seller-1", targetPizzeriaCount: 1 })).toBe(
      "Ce compte possède déjà un établissement.",
    );
  });

  it("accepte sinon", () => {
    expect(claimRefusalReason({ targetId: "buyer-1", fromOwnerId: "seller-1", targetPizzeriaCount: 0 })).toBeNull();
  });
});
