import { describe, expect, it } from "vitest";
import {
  addMonthsIso,
  cancellationDue,
  computeAccess,
  invoiceAmounts,
  isPaymentDue,
  nextBillingPeriod,
  normalizeTrialMonths,
  PROSPECT_OFFER_MONTHS,
  trialEndIso,
  trialLengthLabel,
  trialOfferFree,
  trialReminderDue,
  vatRate,
  type Subscription,
} from "./subscription";

const now = new Date("2026-09-14T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();

function sub(over: Partial<Subscription> = {}): Subscription {
  return {
    pizzeriaId: "pz",
    status: "trialing",
    monthlyPrice: 79,
    trialStart: days(-5),
    trialEnd: days(9),
    startedAt: null,
    canceledAt: null,
    currentPeriodEnd: null,
    cancelRequestedAt: null,
    stancerCustomerId: null,
    stancerCardId: null,
    card: null,
    cardAddedAt: null,
    chargeAttempts: 0,
    nextChargeAt: null,
    lastChargeError: null,
    trialReminderSentAt: null,
    pendingIntent: null,
    ...over,
  };
}

describe("computeAccess", () => {
  it("laisse passer les démos et l'admin, quoi qu'il arrive", () => {
    expect(computeAccess(sub({ status: "canceled" }), now, true).locked).toBe(false);
    expect(computeAccess(null, now, true).phase).toBe("exempt");
  });

  it("sans ligne : début d'essai, jamais fermé", () => {
    const a = computeAccess(null, now);
    expect(a.phase).toBe("trial");
    expect(a.locked).toBe(false);
  });

  it("essai en cours : ouvert, jours restants comptés", () => {
    const a = computeAccess(sub(), now);
    expect(a.phase).toBe("trial");
    expect(a.locked).toBe(false);
    expect(a.daysLeft).toBe(9);
    expect(a.hasCard).toBe(false);
  });

  it("essai terminé sans carte : le mur", () => {
    const a = computeAccess(sub({ trialEnd: days(-1) }), now);
    expect(a.locked).toBe(true);
    expect(a.reason).toBe("trial_ended");
    expect(a.chargeDue).toBe(true);
  });

  it("essai terminé avec carte : grâce le temps du prélèvement, puis mur", () => {
    const soon = computeAccess(sub({ trialEnd: days(-1), stancerCardId: "card_1" }), now);
    expect(soon.locked).toBe(false);
    expect(soon.phase).toBe("trial_ended");
    const late = computeAccess(sub({ trialEnd: days(-8), stancerCardId: "card_1" }), now);
    expect(late.locked).toBe(true);
  });

  it("actif : ouvert jusqu'à la fin de période, grâce d'une semaine, puis mur", () => {
    expect(computeAccess(sub({ status: "active", currentPeriodEnd: days(20) }), now).locked).toBe(false);
    expect(computeAccess(sub({ status: "active", currentPeriodEnd: days(-3) }), now).locked).toBe(false);
    const late = computeAccess(sub({ status: "active", currentPeriodEnd: days(-8) }), now);
    expect(late.locked).toBe(true);
    expect(late.reason).toBe("past_due");
  });

  it("actif sans fin de période (saisi par l'admin) : jamais fermé", () => {
    const a = computeAccess(sub({ status: "active" }), now);
    expect(a.locked).toBe(false);
    expect(a.daysLeft).toBeNull();
  });

  it("résiliation demandée : accès jusqu'à la fin payée, puis mur", () => {
    const ending = computeAccess(sub({ status: "active", currentPeriodEnd: days(10), cancelRequestedAt: days(-1) }), now);
    expect(ending.phase).toBe("ending");
    expect(ending.locked).toBe(false);
    const over = computeAccess(sub({ status: "canceled", currentPeriodEnd: days(-1) }), now);
    expect(over.locked).toBe(true);
    expect(over.reason).toBe("canceled");
  });

  it("impayé : bandeau tant qu'il reste des tentatives et une carte, mur ensuite", () => {
    const warn = computeAccess(sub({ status: "past_due", currentPeriodEnd: days(-2), stancerCardId: "card_1", chargeAttempts: 1 }), now);
    expect(warn.locked).toBe(false);
    expect(warn.reason).toBe("past_due");
    expect(computeAccess(sub({ status: "past_due", currentPeriodEnd: days(-2), stancerCardId: "card_1", chargeAttempts: 3 }), now).locked).toBe(true);
    expect(computeAccess(sub({ status: "past_due", currentPeriodEnd: days(-2), chargeAttempts: 1 }), now).locked).toBe(true);
    expect(computeAccess(sub({ status: "past_due", currentPeriodEnd: days(-9), stancerCardId: "card_1", chargeAttempts: 1 }), now).locked).toBe(true);
  });
});

describe("addMonthsIso", () => {
  it("garde le jour du mois et borne au dernier jour", () => {
    expect(addMonthsIso("2026-01-31T10:00:00.000Z", 1)).toBe("2026-02-28T10:00:00.000Z");
    expect(addMonthsIso("2026-03-15T10:00:00.000Z", 1)).toBe("2026-04-15T10:00:00.000Z");
    expect(addMonthsIso("2026-12-05T00:00:00.000Z", 1)).toBe("2027-01-05T00:00:00.000Z");
  });
});

describe("nextBillingPeriod", () => {
  it("enchaîne sur la période précédente quand le renouvellement est dans les temps", () => {
    const p = nextBillingPeriod(sub({ status: "active", trialEnd: days(-32), currentPeriodEnd: days(-1) }), now);
    expect(p.start).toBe(days(-1));
    expect(p.end).toBe(addMonthsIso(days(-1), 1));
  });

  it("démarre aujourd'hui après une longue coupure", () => {
    const p = nextBillingPeriod(sub({ status: "past_due", trialEnd: days(-71), currentPeriodEnd: days(-40) }), now);
    expect(p.start).toBe(now.toISOString());
  });

  it("part de la fin d'essai pour le premier mois", () => {
    const p = nextBillingPeriod(sub({ trialEnd: days(-2) }), now);
    expect(p.start).toBe(days(-2));
  });
});

describe("jamais deux fois la même période", () => {
  // Cas rencontré en test prod le 15/09/2026 : mois réglé sur le mur, puis
  // statut remis en « Essai » (fin d'essai hier) depuis l'onglet Ventes — le
  // cron refacturait la période du 14/09 au 14/10 déjà payée.
  const paidThenResetToTrial = () => sub({ status: "trialing", trialEnd: days(-1), currentPeriodEnd: days(29), stancerCardId: "c" });

  it("ne prélève pas tant qu'une période payée court", () => {
    expect(isPaymentDue(paidThenResetToTrial(), now)).toBe(false);
    expect(isPaymentDue(sub({ status: "past_due", currentPeriodEnd: days(5), stancerCardId: "c", chargeAttempts: 1 }), now)).toBe(false);
  });

  it("ancre la période suivante après la dernière date couverte", () => {
    const p = nextBillingPeriod(paidThenResetToTrial(), now);
    expect(p.start).toBe(days(29));
  });

  it("laisse l'accès ouvert sur la période payée", () => {
    const a = computeAccess(paidThenResetToTrial(), now);
    expect(a.locked).toBe(false);
    expect(a.chargeDue).toBe(false);
  });
});

describe("isPaymentDue / cancellationDue / trialReminderDue", () => {
  it("ne prélève que s'il y a une carte, et pas pendant une résiliation", () => {
    expect(isPaymentDue(sub({ trialEnd: days(-1) }), now)).toBe(false);
    expect(isPaymentDue(sub({ trialEnd: days(-1), stancerCardId: "c" }), now)).toBe(true);
    expect(isPaymentDue(sub({ trialEnd: days(-1), stancerCardId: "c", cancelRequestedAt: days(-1) }), now)).toBe(false);
    expect(isPaymentDue(sub({ trialEnd: days(2), stancerCardId: "c" }), now)).toBe(false);
  });

  it("ne double pas un règlement en cours sur la page Stancer", () => {
    expect(isPaymentDue(sub({ trialEnd: days(-1), stancerCardId: "c", pendingIntent: { id: "pi", kind: "charge", at: days(0) } }), now)).toBe(false);
    expect(isPaymentDue(sub({ trialEnd: days(-1), stancerCardId: "c", pendingIntent: { id: "pi", kind: "verify", at: days(0) } }), now)).toBe(true);
  });

  it("réessaie un impayé à l'heure dite, trois fois au plus", () => {
    expect(isPaymentDue(sub({ status: "past_due", stancerCardId: "c", chargeAttempts: 1, nextChargeAt: days(1) }), now)).toBe(false);
    expect(isPaymentDue(sub({ status: "past_due", stancerCardId: "c", chargeAttempts: 1, nextChargeAt: days(-1) }), now)).toBe(true);
    expect(isPaymentDue(sub({ status: "past_due", stancerCardId: "c", chargeAttempts: 3, nextChargeAt: days(-1) }), now)).toBe(false);
  });

  it("la résiliation prend effet à la fin de la période payée", () => {
    expect(cancellationDue(sub({ status: "active", currentPeriodEnd: days(3), cancelRequestedAt: days(-1) }), now)).toBe(false);
    expect(cancellationDue(sub({ status: "active", currentPeriodEnd: days(-1), cancelRequestedAt: days(-5) }), now)).toBe(true);
  });

  it("le rappel d'essai part à J-3, une seule fois, sans carte", () => {
    expect(trialReminderDue(sub({ trialEnd: days(2) }), now)).toBe(true);
    expect(trialReminderDue(sub({ trialEnd: days(5) }), now)).toBe(false);
    expect(trialReminderDue(sub({ trialEnd: days(2), stancerCardId: "c" }), now)).toBe(false);
    expect(trialReminderDue(sub({ trialEnd: days(2), trialReminderSentAt: days(-1) }), now)).toBe(false);
  });
});

describe("TVA", () => {
  it("lit 0.2 comme 20 %, vide comme franchise", () => {
    expect(vatRate("0.2")).toBe(0.2);
    expect(vatRate("20")).toBe(0.2);
    expect(vatRate("")).toBe(0);
    expect(vatRate(undefined)).toBe(0);
    expect(vatRate("abc")).toBe(0);
  });

  it("calcule la facture au centime", () => {
    expect(invoiceAmounts(7900, 0.2)).toEqual({ htCents: 7900, vatCents: 1580, totalCents: 9480 });
    expect(invoiceAmounts(7900, 0)).toEqual({ htCents: 7900, vatCents: 0, totalCents: 7900 });
  });
});

describe("offre gratuite du lien d'invitation", () => {
  const start = "2026-09-25T10:00:00.000Z";

  it("fixe la fin de l'essai : 14 jours, puis des mois calendaires", () => {
    expect(trialEndIso(start, 0.5)).toBe("2026-10-09T10:00:00.000Z");
    expect(trialEndIso(start, 1)).toBe("2026-10-25T10:00:00.000Z");
    expect(trialEndIso(start, 12)).toBe("2027-09-25T10:00:00.000Z");
    expect(trialEndIso("2026-01-31T10:00:00.000Z", 1)).toBe("2026-02-28T10:00:00.000Z");
  });

  it("accorde le libellé affiché au prospect", () => {
    expect(trialOfferFree(0.5)).toBe("14 jours gratuits");
    expect(trialOfferFree(1)).toBe("1 mois gratuit");
    expect(trialOfferFree(3)).toBe("3 mois gratuits");
    expect(trialOfferFree(12)).toBe("1 an gratuit");
  });

  it("retombe sur l'offre des liens pour une valeur hors grille", () => {
    expect(normalizeTrialMonths("12")).toBe(12);
    expect(normalizeTrialMonths("0.5")).toBe(0.5);
    expect(normalizeTrialMonths(0.7)).toBe(PROSPECT_OFFER_MONTHS);
    expect(normalizeTrialMonths(null)).toBe(PROSPECT_OFFER_MONTHS);
    expect(normalizeTrialMonths(13)).toBe(PROSPECT_OFFER_MONTHS);
  });

  it("relit la durée d'un essai depuis ses dates", () => {
    for (const m of [0.5, 1, 3, 12]) {
      expect(trialLengthLabel(start, trialEndIso(start, m))).toBe(trialOfferFree(m).replace(/ gratuits?$/, ""));
    }
    expect(trialLengthLabel(start, "2026-10-15T10:00:00.000Z")).toBe("20 jours");
    expect(trialLengthLabel(null, null)).toBe("14 jours");
  });

  it("ferme l'accès à la fin d'une offre d'un an, pas avant", () => {
    const trialEnd = trialEndIso(start, 12);
    const s = sub({ trialStart: start, trialEnd });
    expect(computeAccess(s, new Date("2027-09-24T10:00:00.000Z")).locked).toBe(false);
    expect(computeAccess(s, new Date("2027-09-25T10:00:01.000Z"))).toMatchObject({ locked: true, reason: "trial_ended" });
  });
});
