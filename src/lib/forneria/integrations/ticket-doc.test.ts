import { describe, expect, it } from "vitest";
import { docToEposXml, docToHtml, docToPlain, plainToDoc, rule, TICKET_WIDTH } from "./ticket-doc";
import { kitchenTicketDoc } from "./ticket";
import type { Order } from "../types";

describe("rendus d'un ticket", () => {
  const doc = [rule("="), { text: "#1043", size: "huge" as const, center: true }, { text: "2x Margherita <L> & co", size: "tall" as const, bold: true }];

  it("texte brut : centrage par espaces, tailles ignorées", () => {
    const plain = docToPlain(doc).split("\n");
    expect(plain[0]).toBe("=".repeat(TICKET_WIDTH));
    expect(plain[1].trim()).toBe("#1043");
    expect(plain[1].startsWith(" ".repeat(18))).toBe(true);
    expect(plain[2]).toBe("2x Margherita <L> & co");
  });

  it("texte brut d'un texte déjà mis en page : identique", () => {
    const text = "LIGNE 1\n  LIGNE 2\n";
    expect(docToPlain(plainToDoc(text))).toBe(text);
  });

  it("ePOS (Epson) : double hauteur, double largeur, gras, échappement XML, coupe", () => {
    const xml = docToEposXml(doc);
    expect(xml).toContain('<text dw="true" dh="true" em="false"/><text>#1043&#10;</text>');
    expect(xml).toContain('<text dw="false" dh="true" em="true"/><text>2x Margherita &lt;L&gt; &amp; co&#10;</text>');
    expect(xml).toContain('<cut type="feed"/>');
    expect(xml.startsWith('<epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print">')).toBe(true);
  });

  it("HTML (navigateur) : rouleau 80 mm, classes de taille, échappement", () => {
    const html = docToHtml(doc, "Bon #1043");
    expect(html).toContain("size: 80mm auto");
    expect(html).toContain('<div class="huge c">#1043</div>');
    expect(html).toContain('<div class="tall b">2x Margherita &lt;L&gt; &amp; co</div>');
  });
});

describe("kitchenTicketDoc", () => {
  const order = {
    id: "o1",
    pizzeria_id: "p1",
    public_ref: "#1043",
    source: "ligne",
    mode: "emporter",
    client_name: "Karim",
    phone: "0600000000",
    items: [{ name: "Margherita", qty: 2, size: "L", price: 10, supplements: [{ name: "Burrata" }], note: "bien cuite" }],
    total: 24,
    payment_status: "paid",
    status: "nouvelle",
    slot_date: "2026-10-3",
    slot_mins: 1170,
    created_at: "2026-10-02T17:02:00Z",
  } as unknown as Order;

  it("met la commande, l'heure et les produits en grand", () => {
    const doc = kitchenTicketDoc(order, "Pizzeria Pilote", { timeZone: "Europe/Paris" });
    expect(doc.find((l) => l.text === "#1043")?.size).toBe("huge");
    expect(doc.find((l) => l.text.startsWith("2x Margherita (L)"))).toMatchObject({ size: "tall", bold: true });
    expect(doc.some((l) => l.text === "   >> BIEN CUITE")).toBe(true);
    expect(doc.some((l) => l.text.includes("recue a 19h02"))).toBe(true);
  });

  it("dit le jour quand le créneau n'est pas aujourd'hui", () => {
    const doc = kitchenTicketDoc(order, "Pizzeria Pilote", { timeZone: "Europe/Paris" });
    expect(doc.some((l) => l.text === "A EMPORTER SAM 3/10 19h30")).toBe(true);
  });

  it("marque la réimpression", () => {
    expect(kitchenTicketDoc(order, "X", { reprint: true }).some((l) => l.text.includes("REIMPRESSION"))).toBe(true);
    expect(kitchenTicketDoc(order, "X").some((l) => l.text.includes("REIMPRESSION"))).toBe(false);
  });
});
