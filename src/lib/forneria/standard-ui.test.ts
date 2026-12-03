import { describe, expect, it } from "vitest";
import { CALL_OUTCOMES, callStats, fmtClock, fmtDuration, formatPhoneFR, forwardingCodes, groupCallsByDay, isVerifiedPolyvalentFR } from "./standard-ui";
import type { PhoneCall, PhoneCallOutcome } from "./types";

const call = (over: Partial<PhoneCall>): PhoneCall => ({
  id: Math.random().toString(36).slice(2),
  pizzeria_id: "p",
  provider_call_id: "c",
  direction: "entrant",
  caller_number: null,
  status: "terminee",
  outcome: "renseignement",
  started_at: "2026-09-22T17:00:00.000Z",
  ended_at: null,
  duration_s: 60,
  summary: null,
  transcript: [],
  events: [],
  cost_eur: null,
  order_id: null,
  reservation_id: null,
  callback_requested: false,
  callback_note: "",
  callback_done_at: null,
  customer_name: "",
  customer_phone: "",
  seen_at: null,
  ...over,
});

describe("formatPhoneFR / forwardingCodes", () => {
  it("écrit les numéros français par paires, laisse les autres", () => {
    expect(formatPhoneFR("+33612345678")).toBe("06 12 34 56 78");
    expect(formatPhoneFR("0033412345678")).toBe("04 12 34 56 78");
    expect(formatPhoneFR("06 12 34 56 78")).toBe("06 12 34 56 78");
    expect(formatPhoneFR("+41220000000")).toBe("+41220000000");
    expect(formatPhoneFR(null)).toBe("Numéro masqué");
  });
  it("donne les codes GSM vers le numéro national", () => {
    expect(forwardingCodes("+33970123456")).toEqual({
      national: "0970123456",
      unconditional: "*21*0970123456#",
      noAnswer: "*61*0970123456#",
      busy: "*67*0970123456#",
      cancelAll: "##21#",
      cancelNoAnswer: "##61#",
      cancelBusy: "##67#",
    });
  });
});

describe("isVerifiedPolyvalentFR", () => {
  it("reconnaît les tranches NPV, d'où un automate a le droit d'appeler", () => {
    for (const n of ["+33948194738", "+33949000000", "+33162290000", "+33163000000", "+33424000000", "+33 9 48 19 47 38"]) expect(isVerifiedPolyvalentFR(n)).toBe(true);
  });
  it("laisse les 09 et les géographiques ordinaires, qui ne font que recevoir", () => {
    for (const n of ["+33973920752", "+33970123456", "+33939030000", "+33467000000", "+33612345678", "", null, undefined]) expect(isVerifiedPolyvalentFR(n)).toBe(false);
  });
});

describe("formats", () => {
  it("fmtDuration", () => {
    expect(fmtDuration(130)).toBe("2 min 10");
    expect(fmtDuration(120)).toBe("2 min");
    expect(fmtDuration(45)).toBe("45 s");
    expect(fmtDuration(null)).toBe("—");
  });
  it("fmtClock dans le fuseau", () => {
    expect(fmtClock("2026-09-22T17:42:00.000Z", "Europe/Paris")).toBe("19h42");
  });
  it("chaque issue a un libellé, un ton et une icône", () => {
    for (const k of Object.keys(CALL_OUTCOMES) as PhoneCallOutcome[]) {
      expect(CALL_OUTCOMES[k].label.length).toBeGreaterThan(2);
      expect(CALL_OUTCOMES[k].icon).toBeTruthy();
    }
  });
});

describe("groupCallsByDay / callStats", () => {
  const now = new Date("2026-09-22T18:00:00.000Z");
  const calls = [
    call({ started_at: "2026-09-22T17:00:00.000Z", order_id: "o1", outcome: "commande" }),
    call({ started_at: "2026-09-22T10:00:00.000Z", callback_requested: true }),
    call({ started_at: "2026-09-20T19:00:00.000Z", reservation_id: "r1", outcome: "reservation" }),
    call({ started_at: "2026-09-10T19:00:00.000Z", callback_requested: true, callback_done_at: "2026-09-11T08:00:00.000Z" }),
    call({ started_at: "2026-09-22T17:30:00.000Z", status: "en_cours", outcome: null }),
  ];
  it("groupe par jour local, le plus récent d'abord", () => {
    const g = groupCallsByDay(calls, "Europe/Paris");
    expect(g.map((x) => x.key)).toEqual(["2026-9-22", "2026-9-20", "2026-9-10"]);
    expect(g[0].calls).toHaveLength(3);
  });
  it("compte aujourd'hui, la semaine, les issues et les rappels à faire (appels en cours exclus des totaux)", () => {
    expect(callStats(calls, now, "Europe/Paris")).toEqual({ today: 2, week: 3, orders7d: 1, reservations7d: 1, callbacksPending: 1 });
  });
});
