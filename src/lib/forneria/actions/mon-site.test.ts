// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La server action de forneria.fr/mon-site, sans base : le service client est
 * un faux qui note les filtres de la requête anti-doublon et rend la ligne
 * qu'on lui donne ; la carte, l'e-mail, Turnstile et PostHog sont espionnés.
 */
const m = vi.hoisted(() => ({
  recent: null as { id: string } | null,
  queries: [] as Record<string, unknown>[],
  createProspect: vi.fn(),
  sendEmail: vi.fn(),
  verifyTurnstile: vi.fn(),
  capture: vi.fn(),
  after: [] as (() => Promise<void> | void)[],
}));

vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => m.after.push(fn) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }) }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => {
    const q: Record<string, unknown> = {};
    const b = {
      from: (t: string) => ((q.table = t), m.queries.push(q), b),
      select: (c: string) => ((q.select = c), b),
      eq: (c: string, v: unknown) => ((q[`eq:${c}`] = v), b),
      like: (c: string, v: unknown) => ((q[`like:${c}`] = v), b),
      gte: (c: string, v: unknown) => ((q[`gte:${c}`] = v), b),
      limit: () => b,
      maybeSingle: async () => ({ data: m.recent, error: null }),
    };
    return b;
  },
}));
vi.mock("@/lib/forneria/prospection-store", () => ({ createProspect: m.createProspect }));
vi.mock("@/lib/forneria/turnstile", () => ({ verifyTurnstile: m.verifyTurnstile }));
vi.mock("@/lib/posthog-server", () => ({ getPostHogClient: () => ({ capture: m.capture, flush: async () => {} }) }));
vi.mock("@/lib/forneria/integrations/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/forneria/integrations/email")>()),
  sendEmail: m.sendEmail,
}));

import { requestMonSite } from "./mon-site";

const NOW = new Date("2026-10-10T12:32:00Z");

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}
const submit = (fields: Record<string, string> = {}) =>
  requestMonSite(form({ name: "Pizzeria Da Mario", email: "mario@exemple.fr", utm_source: "depliant", ...fields }));
const runAfter = async () => {
  for (const fn of m.after.splice(0)) await fn();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  m.recent = null;
  m.queries.length = 0;
  m.after.length = 0;
  m.createProspect.mockReset().mockResolvedValue({ ok: true, id: "prospect-1" });
  m.sendEmail.mockReset().mockResolvedValue({ ok: true, id: "mail-1" });
  m.verifyTurnstile.mockReset().mockResolvedValue(true);
  m.capture.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("requestMonSite — nouvelle demande", () => {
  it("crée la carte CRM avec le nom, l'e-mail et les notes de la demande", async () => {
    expect(await submit({ email: "Mario@Exemple.FR" })).toEqual({ ok: true, email: "mario@exemple.fr" });
    expect(m.createProspect).toHaveBeenCalledWith({
      name: "Pizzeria Da Mario",
      email: "mario@exemple.fr",
      notes: "Demande de site 48 h via forneria.fr/mon-site — source : depliant — samedi 10 octobre 2026 à 14:32",
    });
  });

  it("prévient Pierre, avec l'e-mail du prospect en Reply-To et la date limite à +48 h", async () => {
    await submit();
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    const mail = m.sendEmail.mock.calls[0][0];
    expect(mail).toMatchObject({
      to: "pierre@forneria.fr",
      replyTo: "mario@exemple.fr",
      subject: "Nouvelle demande de site : Pizzeria Da Mario",
    });
    expect(mail.html).toContain('href="mailto:mario@exemple.fr"');
    expect(mail.text).toContain("Source : depliant");
    expect(mail.text).toContain("Demande : samedi 10 octobre 2026 à 14:32");
    expect(mail.text).toContain("À livrer avant : lundi 12 octobre 2026 à 14:32");
    expect(mail.text).toContain("/dashboard/prospection");
  });

  it("mesure la demande dans PostHog, utm_source en propriété, sur le distinct_id du navigateur", async () => {
    await submit({ ph_distinct_id: "browser-abc" });
    expect(m.capture).not.toHaveBeenCalled(); // après la réponse, pas avant
    await runAfter();
    expect(m.capture).toHaveBeenCalledWith({
      distinctId: "browser-abc",
      event: "free_site_requested",
      properties: { utm_source: "depliant", prospect_id: "prospect-1", landing: "mon-site" },
    });
  });

  it("sans utm_source ni distinct_id : source « direct », événement rattaché à la carte", async () => {
    await requestMonSite(form({ name: "Chez Luigi", email: "luigi@exemple.fr" }));
    expect(m.createProspect.mock.calls[0][0].notes).toContain("— source : direct —");
    await runAfter();
    expect(m.capture.mock.calls[0][0]).toMatchObject({ distinctId: "mon-site-prospect-1", properties: { utm_source: "direct" } });
  });

  it("vérifie Turnstile avec le jeton du widget et l'IP du client", async () => {
    await submit({ "cf-turnstile-response": "jeton" });
    expect(m.verifyTurnstile).toHaveBeenCalledWith("jeton", "203.0.113.7");
  });
});

describe("requestMonSite — anti-doublon", () => {
  it("cherche une demande du dépliant de ce même e-mail dans les 24 dernières heures", async () => {
    await submit({ email: "  MARIO@exemple.fr " });
    expect(m.queries).toEqual([
      {
        table: "prospect",
        select: "id",
        "eq:email": "mario@exemple.fr",
        "like:notes": "Demande de site 48 h via forneria.fr/mon-site%",
        "gte:created_at": "2026-10-09T12:32:00.000Z",
      },
    ]);
  });

  it("déjà demandé sous 24 h : la confirmation, sans recréer la carte ni renvoyer de mail", async () => {
    m.recent = { id: "prospect-0" };
    expect(await submit()).toEqual({ ok: true, email: "mario@exemple.fr" });
    expect(m.createProspect).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
    await runAfter();
    expect(m.capture).not.toHaveBeenCalled();
  });
});

describe("requestMonSite — remparts et échecs", () => {
  it("rend les erreurs de saisie champ par champ, sans rien écrire", async () => {
    expect(await submit({ name: "", email: "mario@" })).toEqual({
      ok: false,
      fieldErrors: {
        name: "Indique le nom de ta pizzeria.",
        email: "Cet e-mail ne semble pas valide. Vérifie-le : c'est là que ton site arrivera.",
      },
    });
    expect(m.verifyTurnstile).not.toHaveBeenCalled();
    expect(m.createProspect).not.toHaveBeenCalled();
  });

  it("pot de miel rempli : la confirmation pour le robot, rien en base ni en e-mail", async () => {
    expect(await submit({ website: "http://spam.example" })).toEqual({ ok: true, email: "mario@exemple.fr" });
    expect(m.queries).toEqual([]);
    expect(m.createProspect).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("Turnstile refusé : une erreur générale, rien d'écrit", async () => {
    m.verifyTurnstile.mockResolvedValue(false);
    const r = await submit();
    expect(r).toEqual({ ok: false, error: "La vérification anti-spam a échoué. Recharge la page et réessaie." });
    expect(m.createProspect).not.toHaveBeenCalled();
  });

  it("la carte ne s'écrit pas : une erreur, et pas d'alerte pour une demande perdue", async () => {
    m.createProspect.mockResolvedValue({ ok: false, error: "L'ajout a échoué, réessaie." });
    expect(await submit()).toEqual({ ok: false, error: "L'envoi n'est pas passé. Réessaie dans un instant." });
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("l'alerte ne part pas : la demande réussit quand même", async () => {
    m.sendEmail.mockResolvedValue({ ok: false, error: "Email non configuré" });
    expect(await submit()).toEqual({ ok: true, email: "mario@exemple.fr" });
    m.sendEmail.mockRejectedValue(new Error("boom"));
    expect(await submit({ email: "luigi@exemple.fr" })).toEqual({ ok: true, email: "luigi@exemple.fr" });
  });

  it("PostHog en panne : la demande est déjà confirmée, rien ne remonte", async () => {
    m.capture.mockImplementation(() => {
      throw new Error("posthog down");
    });
    expect(await submit()).toEqual({ ok: true, email: "mario@exemple.fr" });
    await expect(runAfter()).resolves.toBeUndefined();
  });
});
