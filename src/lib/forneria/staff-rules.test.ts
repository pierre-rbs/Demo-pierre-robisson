import { describe, it, expect } from "vitest";
import {
  validateMemberEmail,
  validateSections,
  isInviteClaimable,
  joinRefusalReason,
  memberDisplayName,
} from "./staff-rules";

describe("validateMemberEmail", () => {
  it("refuse un email au format invalide", () => {
    for (const raw of ["", "  ", "julien", "julien@", "a@b", "a b@c.fr"]) {
      expect(validateMemberEmail("patron@exemple.fr", raw).ok).toBe(false);
    }
  });

  it("refuse l'email du propriétaire, quelles que soient casse et espaces", () => {
    expect(validateMemberEmail("Patron@Exemple.fr ", " PATRON@exemple.FR ")).toEqual({
      ok: false,
      error: "C'est ton propre email — saisis celui de ton salarié.",
    });
  });

  it("normalise en trim + lowercase", () => {
    expect(validateMemberEmail("patron@exemple.fr", "  Julien@Exemple.FR ")).toEqual({
      ok: true,
      email: "julien@exemple.fr",
    });
  });
});

describe("validateSections", () => {
  it("refuse une invitation sans aucune case cochée", () => {
    expect(validateSections([])).toEqual({ ok: false, error: "Coche au moins une section." });
    expect(validateSections(["inconnue"])).toEqual({ ok: false, error: "Coche au moins une section." });
  });

  it("garde les sections connues, en ordre canonique", () => {
    expect(validateSections(["reservations", "commandes", "zzz"])).toEqual({
      ok: true,
      sections: ["commandes", "reservations"],
    });
  });
});

describe("isInviteClaimable", () => {
  const now = new Date("2026-09-15T12:00:00Z");

  it("accepte une invitation en attente et non expirée", () => {
    expect(isInviteClaimable({ status: "pending", expires_at: "2026-09-29T00:00:00Z" }, now)).toBe(true);
  });

  it("refuse une invitation expirée", () => {
    expect(isInviteClaimable({ status: "pending", expires_at: "2026-09-01T00:00:00Z" }, now)).toBe(false);
  });

  it("refuse une invitation déjà acceptée ou suspendue", () => {
    for (const status of ["active", "suspended"]) {
      expect(isInviteClaimable({ status, expires_at: "2026-09-29T00:00:00Z" }, now)).toBe(false);
    }
  });
});

describe("joinRefusalReason", () => {
  it("refuse le propriétaire de l'établissement visé", () => {
    expect(joinRefusalReason({ targetOwnsAPizzeria: true, isOwnerOfThisPizzeria: true })).toBe(
      "Cet établissement est déjà le tien.",
    );
  });

  it("refuse un compte qui possède déjà un établissement", () => {
    expect(joinRefusalReason({ targetOwnsAPizzeria: true, isOwnerOfThisPizzeria: false })).toBe(
      "Ce compte possède déjà un établissement.",
    );
  });

  it("laisse passer un compte sans établissement — y compris déjà salarié ailleurs", () => {
    expect(joinRefusalReason({ targetOwnsAPizzeria: false, isOwnerOfThisPizzeria: false })).toBeNull();
  });
});

describe("memberDisplayName", () => {
  it("préfère le nom saisi", () => {
    expect(memberDisplayName(" Julien ", "julien@exemple.fr")).toBe("Julien");
  });

  it("retombe sur la partie locale de l'email plutôt que sur du vide", () => {
    expect(memberDisplayName("", "julien.b@exemple.fr")).toBe("julien.b");
    expect(memberDisplayName(null, "julien.b@exemple.fr")).toBe("julien.b");
  });
});
