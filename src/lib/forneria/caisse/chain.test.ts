import { describe, expect, it } from "vitest";
import {
  CAISSE_VERSION,
  canonicalJson,
  chainHash,
  closureContentCanon,
  entryContentCanon,
  eventContentCanon,
  verifyChain,
  type CashEntryContent,
  type ChainLink,
} from "./chain";

const vente: CashEntryContent = {
  type: "vente",
  total_cents: 2350,
  mode: "emporter",
  order_id: null,
  cancels_entry_id: null,
  vat_lines: [{ rate_bp: 550, base_cents: 2227, vat_cents: 123 }],
  payments: [{ method: "cb", amount_cents: 2350 }],
  items: [{ label: "Reine", qty: 1, unit_cents: 1200, rate_bp: 550 }],
  operator: "Pierre",
};

/** Construit une chaîne valide de `n` maillons, comme le ferait la base. */
function buildChain(canons: string[]): ChainLink[] {
  const links: ChainLink[] = [];
  let prev: string | null = null;
  canons.forEach((canon, i) => {
    const hash = chainHash(prev, canon);
    links.push({ seq: i + 1, payload_canon: canon, hash_prev: prev, hash });
    prev = hash;
  });
  return links;
}

describe("canonicalJson", () => {
  it("trie les clés, donc ne dépend pas de l'ordre d'écriture", () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
    expect(canonicalJson({ a: 2, b: 1 })).toBe(canonicalJson({ b: 1, a: 2 }));
  });
  it("préserve l'ordre des tableaux, qui est signifiant", () => {
    expect(canonicalJson([1, 2, 3])).toBe("[1,2,3]");
    expect(canonicalJson([1, 2, 3])).not.toBe(canonicalJson([3, 2, 1]));
  });
  it("traite null et undefined comme l'absence de valeur", () => {
    expect(canonicalJson(null)).toBe("null");
    expect(canonicalJson({ a: undefined })).toBe('{"a":null}');
  });
  it("échappe ce qui pourrait fausser la lecture de la chaîne", () => {
    expect(canonicalJson('a"b')).toBe('"a\\"b"');
    expect(canonicalJson("pizza|4 fromages")).toBe('"pizza|4 fromages"');
  });
  it("refuse un montant non entier : une caisse ne compte qu'en centiemes entiers", () => {
    expect(() => canonicalJson({ total: 23.5 })).toThrow(/non entier/);
    expect(() => canonicalJson(Number.NaN)).toThrow();
  });
});

describe("entryContentCanon", () => {
  it("est stable d'un appel à l'autre", () => {
    expect(entryContentCanon(vente)).toBe(entryContentCanon({ ...vente }));
  });
  it("ignore l'ordre des propriétés de l'objet source", () => {
    const remonte: CashEntryContent = {
      items: vente.items,
      payments: vente.payments,
      vat_lines: vente.vat_lines,
      operator: vente.operator,
      mode: vente.mode,
      total_cents: vente.total_cents,
      type: vente.type,
    };
    expect(entryContentCanon(remonte)).toBe(entryContentCanon(vente));
  });
  it("n'embarque que les champs énumérés : un ajout en amont ne rescelle rien", () => {
    const pollue = { ...vente, note_interne: "à revoir" } as CashEntryContent;
    expect(entryContentCanon(pollue)).toBe(entryContentCanon(vente));
  });
  it("change dès que le montant, le taux ou le règlement change", () => {
    const base = entryContentCanon(vente);
    expect(entryContentCanon({ ...vente, total_cents: 2351 })).not.toBe(base);
    expect(entryContentCanon({ ...vente, vat_lines: [{ rate_bp: 1000, base_cents: 2136, vat_cents: 214 }] })).not.toBe(base);
    expect(entryContentCanon({ ...vente, payments: [{ method: "especes", amount_cents: 2350 }] })).not.toBe(base);
    expect(entryContentCanon({ ...vente, mode: "salle" })).not.toBe(base);
  });
  it("fige la version du logiciel quand elle n'est pas fournie", () => {
    expect(entryContentCanon(vente)).toContain(`"software_version":"${CAISSE_VERSION}"`);
  });
  it("distingue une vente de son annulation", () => {
    const annulation: CashEntryContent = { ...vente, type: "annulation", total_cents: -2350 };
    expect(entryContentCanon(annulation)).not.toBe(entryContentCanon(vente));
  });
});

describe("eventContentCanon / closureContentCanon", () => {
  it("scellent un événement de façon stable", () => {
    const a = eventContentCanon({ type: "remise.accordee", detail: { motif: "geste commercial", cents: 200 } });
    const b = eventContentCanon({ type: "remise.accordee", detail: { cents: 200, motif: "geste commercial" } });
    expect(a).toBe(b);
    expect(a).not.toBe(eventContentCanon({ type: "remise.accordee", detail: { motif: "erreur", cents: 200 } }));
  });
  it("scellent une clôture de façon stable", () => {
    const z = {
      kind: "jour",
      label: "2026-09-08",
      period_start: "2026-09-08T00:00:00.000Z",
      period_end: "2026-09-08T23:59:59.999Z",
      entry_seq_from: 1,
      entry_seq_to: 12,
      ticket_count: 12,
      total_cents: 28400,
      vat_lines: [{ rate_bp: 550, base_cents: 26919, vat_cents: 1481 }],
      payment_lines: [{ method: "cb" as const, amount_cents: 28400 }],
    };
    expect(closureContentCanon(z)).toBe(closureContentCanon({ ...z }));
    expect(closureContentCanon({ ...z, ticket_count: 13 })).not.toBe(closureContentCanon(z));
  });
});

describe("chainHash", () => {
  it("produit une empreinte SHA-256 hexadécimale", () => {
    expect(chainHash(null, "x")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("dépend du maillon précédent : un même contenu ne donne pas deux fois le même sceau", () => {
    expect(chainHash(null, "x")).not.toBe(chainHash("abc", "x"));
  });
  it("traite un sceau précédent absent comme une chaîne vide, à l'identique de la base", () => {
    expect(chainHash(null, "x")).toBe(chainHash("", "x"));
  });
});

describe("verifyChain", () => {
  const canons = ["a", "b", "c"].map((s) => entryContentCanon({ ...vente, operator: s }));

  it("valide une chaîne intacte", () => {
    expect(verifyChain(buildChain(canons))).toEqual({ ok: true, count: 3 });
  });
  it("valide la chaîne vide", () => {
    expect(verifyChain([])).toEqual({ ok: true, count: 0 });
  });
  it("voit un contenu réécrit après coup", () => {
    const links = buildChain(canons);
    links[1] = { ...links[1], payload_canon: entryContentCanon({ ...vente, total_cents: 1 }) };
    const verdict = verifyChain(links);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.seq).toBe(2);
  });
  it("voit un maillon retiré", () => {
    const links = buildChain(canons);
    const verdict = verifyChain([links[0], links[2]]);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.reason).toMatch(/Rang attendu 2/);
  });
  it("voit un maillon intercalé", () => {
    const links = buildChain(canons);
    const intrus: ChainLink = { seq: 2, payload_canon: "intrus", hash_prev: links[0].hash, hash: chainHash(links[0].hash, "intrus") };
    const verdict = verifyChain([links[0], intrus, links[1], links[2]]);
    expect(verdict.ok).toBe(false);
  });
  it("repart d'un rang et d'un sceau donnés, pour vérifier une période seule", () => {
    const links = buildChain(canons);
    expect(verifyChain(links.slice(1), 2, links[0].hash)).toEqual({ ok: true, count: 2 });
    expect(verifyChain(links.slice(1), 2, null).ok).toBe(false);
  });
});
