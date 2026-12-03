import { describe, expect, it } from "vitest";
import { emailExcerpt, mergeFeed } from "./crm-feed";
import type { ProspectEntryRow, ProspectEmailRow } from "./crm-stages";

const entry = (over: Partial<ProspectEntryRow>): ProspectEntryRow => ({
  id: "e1",
  kind: "contact",
  method: "tel",
  note: null,
  at: "2026-08-01T10:00:00Z",
  doneAt: null,
  tag: null,
  parentId: null,
  ...over,
});

const email = (over: Partial<ProspectEmailRow>): ProspectEmailRow => ({
  id: "m1",
  direction: "sent",
  fromEmail: "pierre@forneria.fr",
  toEmail: "tony@pizza.fr",
  subject: "Objet",
  html: "<p>Bonjour</p>",
  text: null,
  createdAt: "2026-08-01T10:00:00Z",
  contactId: null,
  delivery: null,
  attachments: [],
  ...over,
});

describe("mergeFeed", () => {
  it("épingle les tâches en cours en tête, échéance la plus proche d'abord", () => {
    const items = mergeFeed(
      [
        entry({ id: "c", at: "2026-08-03T10:00:00Z" }),
        entry({ id: "t2", kind: "reminder", at: "2026-08-10T10:00:00Z" }),
        entry({ id: "t1", kind: "reminder", at: "2026-08-05T10:00:00Z" }),
      ],
      [],
    );
    expect(items.map((i) => (i.kind === "entry" ? i.entry.id : "?"))).toEqual(["t1", "t2", "c"]);
  });

  it("estompe les tâches validées et les garde dans le flux daté", () => {
    const items = mergeFeed(
      [entry({ id: "t", kind: "reminder", at: "2026-08-02T10:00:00Z", doneAt: "2026-08-02T11:00:00Z" })],
      [],
    );
    expect(items).toEqual([{ kind: "entry", entry: expect.objectContaining({ id: "t" }), faded: true }]);
  });

  it("intercale les emails orphelins par date parmi les entrées", () => {
    const items = mergeFeed(
      [entry({ id: "old", at: "2026-08-01T10:00:00Z" }), entry({ id: "new", at: "2026-08-05T10:00:00Z" })],
      [email({ id: "m", contactId: null, createdAt: "2026-08-03T10:00:00Z" })],
    );
    expect(items.map((i) => (i.kind === "entry" ? i.entry.id : i.email.id))).toEqual(["new", "m", "old"]);
  });

  it("n'ajoute pas de ligne pour un email lié à une entrée du journal", () => {
    const items = mergeFeed([entry({ id: "c" })], [email({ id: "m", contactId: "c" })]);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("entry");
  });
});

describe("emailExcerpt", () => {
  it("préfère le texte brut et normalise les blancs", () => {
    expect(emailExcerpt(email({ text: "Bonjour,\n\n   voici  les chiffres. " }))).toBe("Bonjour, voici les chiffres.");
  });

  it("retombe sur le HTML converti quand text est null", () => {
    const excerpt = emailExcerpt(email({ text: null, html: "<p>Bonjour <strong>Tony</strong></p><p>La suite.</p>" }));
    expect(excerpt).toContain("Bonjour Tony");
    expect(excerpt).not.toContain("<");
  });

  it("tronque proprement avec une ellipse", () => {
    const long = emailExcerpt(email({ text: "mot ".repeat(100) }), 50);
    expect(long.length).toBeLessThanOrEqual(50);
    expect(long.endsWith("…")).toBe(true);
  });
});
