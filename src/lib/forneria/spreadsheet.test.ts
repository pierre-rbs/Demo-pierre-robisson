import { describe, expect, it } from "vitest";
import { decodeXmlText, readCsv, readXlsx } from "./spreadsheet";

/* Un .xlsx minimal construit à la volée : c'est le seul moyen d'éprouver le
 * déballage ZIP sans committer un binaire. */
async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  });
  return new Uint8Array(await new Response(source.pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
}

function crc32(data: Uint8Array): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

async function makeZip(entries: Record<string, string>): Promise<ArrayBuffer> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = encoder.encode(name);
    const raw = encoder.encode(content);
    const deflated = await deflateRaw(raw);

    const local = new Uint8Array(30 + nameBytes.length + deflated.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(8, 8, true); // deflate
    localView.setUint32(14, crc32(raw), true);
    localView.setUint32(18, deflated.length, true);
    localView.setUint32(22, raw.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(deflated, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(10, 8, true);
    centralView.setUint32(16, crc32(raw), true);
    centralView.setUint32(20, deflated.length, true);
    centralView.setUint32(24, raw.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length;
  }

  const centralSize = centrals.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, centrals.length, true);
  eocdView.setUint16(10, centrals.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);

  const parts = [...locals, ...centrals, eocd];
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out.buffer;
}

const WORKBOOK = `<?xml version="1.0"?><workbook><sheets>
  <sheet name="Prospects" sheetId="1" r:id="rId1"/>
  <sheet name="R&#233;serve &#224; v&#233;rifier" sheetId="2" r:id="rId2"/>
</sheets></workbook>`;

const RELS = `<?xml version="1.0"?><Relationships>
  <Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="x" Target="worksheets/sheet2.xml"/>
</Relationships>`;

const SHARED = `<?xml version="1.0"?><sst>
  <si><t>Nom</t></si>
  <si><t>Ville</t></si>
  <si><t>Pasta &amp; Focaccia</t></si>
  <si><r><t>L&apos;</t></r><r><t>Atelier</t></r></si>
</sst>`;

// B2 est absent : une feuille saute les cellules vides, la référence fait foi.
const SHEET1 = `<?xml version="1.0"?><worksheet><sheetData>
  <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
  <row r="2"><c r="A2" t="s"><v>2</v></c></row>
  <row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" t="inlineStr"><is><t>B&#233;ziers</t></is></c></row>
  <row r="4"><c r="A4"><v>42</v></c><c r="C4" t="inlineStr"><is><t>trois</t></is></c></row>
</sheetData></worksheet>`;

const SHEET2 = `<?xml version="1.0"?><worksheet><sheetData>
  <row r="1"><c r="A1" t="s"><v>0</v></c></row>
</sheetData></worksheet>`;

describe("readXlsx", () => {
  it("rend les feuilles nommées, dans l'ordre du classeur", async () => {
    const sheets = await readXlsx(
      await makeZip({
        "xl/workbook.xml": WORKBOOK,
        "xl/_rels/workbook.xml.rels": RELS,
        "xl/sharedStrings.xml": SHARED,
        "xl/worksheets/sheet1.xml": SHEET1,
        "xl/worksheets/sheet2.xml": SHEET2,
      }),
    );
    expect(sheets.map((s) => s.name)).toEqual(["Prospects", "Réserve à vérifier"]);
  });

  it("résout les chaînes partagées, les runs, les entités et les cellules trouées", async () => {
    const [prospects] = await readXlsx(
      await makeZip({
        "xl/workbook.xml": WORKBOOK,
        "xl/_rels/workbook.xml.rels": RELS,
        "xl/sharedStrings.xml": SHARED,
        "xl/worksheets/sheet1.xml": SHEET1,
        "xl/worksheets/sheet2.xml": SHEET2,
      }),
    );
    expect(prospects.rows[0]).toEqual(["Nom", "Ville"]);
    // Une esperluette doit ressortir telle quelle, pas en &amp;.
    expect(prospects.rows[1]).toEqual(["Pasta & Focaccia"]);
    // Chaîne partagée découpée en deux runs + inlineStr accentué.
    expect(prospects.rows[2]).toEqual(["L'Atelier", "Béziers"]);
    // Cellule B4 absente : la colonne C reste en 3e position.
    expect(prospects.rows[3]).toEqual(["42", "", "trois"]);
  });
});

describe("decodeXmlText", () => {
  it("décode les entités nommées et numériques", () => {
    expect(decodeXmlText("B&amp;B &#233;t&#xE9; &quot;x&quot;")).toBe('B&B été "x"');
  });
});

describe("readCsv", () => {
  it("respecte les guillemets — les adresses contiennent des virgules", () => {
    const rows = readCsv('Nom,Adresse\n"Pizza, chez Léo","12 Rue A, 34000 Montpellier"\n');
    expect(rows).toEqual([
      ["Nom", "Adresse"],
      ["Pizza, chez Léo", "12 Rue A, 34000 Montpellier"],
    ]);
  });

  it("gère le guillemet échappé et le point-virgule des exports français", () => {
    expect(readCsv('Nom;Ville\n"Le ""Napoli""";Albi')).toEqual([
      ["Nom", "Ville"],
      ['Le "Napoli"', "Albi"],
    ]);
  });

  it("avale le BOM et les fins de ligne Windows", () => {
    expect(readCsv("﻿Nom,Ville\r\nLe Napoli,Albi\r\n")[1]).toEqual(["Le Napoli", "Albi"]);
  });
});

describe("readXlsx — archive invalide", () => {
  it("échoue clairement plutôt que de rendre du vide", async () => {
    const junk = new TextEncoder().encode("ceci n'est pas une archive").buffer as ArrayBuffer;
    await expect(readXlsx(junk)).rejects.toThrow(/catalogue/i);
  });
});
