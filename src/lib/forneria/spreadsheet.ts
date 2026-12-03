/**
 * Forneria — lecture d'un classeur déposé par l'admin (onglet « Base » de la
 * prospection), sans dépendance.
 *
 * Un .xlsx est un ZIP de XML : on déballe l'archive à la main (DecompressionStream,
 * présent aussi bien dans le navigateur que dans Node 18+) puis on lit les
 * worksheets par expressions régulières. Le format d'une feuille est
 * parfaitement régulier, et se passer de DOMParser garde ce module testable
 * hors navigateur.
 *
 * Module pur : aucun accès réseau ni base, importable client comme serveur.
 */

export type Sheet = { name: string; rows: string[][] };

/* --------------------------------------------------------------- ZIP */

const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const SIG_EOCD = 0x06054b50;

/**
 * Déballe l'archive en lisant son catalogue central — le seul endroit fiable :
 * les en-têtes locaux peuvent annoncer des tailles nulles quand le producteur
 * a écrit en streaming.
 */
async function unzip(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Le pied de l'archive (EOCD) donne l'adresse du catalogue. Il est en toute
  // fin, précédé au plus d'un commentaire de 64 Ko.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Archive illisible : fin de catalogue introuvable.");

  const files = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();
  let cursor = view.getUint32(eocd + 16, true);

  while (cursor + 46 <= bytes.length && view.getUint32(cursor, true) === SIG_CENTRAL) {
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));

    if (view.getUint32(localOffset, true) === SIG_LOCAL) {
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const raw = bytes.subarray(start, start + compressedSize);
      files.set(name, method === 0 ? raw : await inflateRaw(raw));
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  // ReadableStream plutôt que Blob.stream() : le second manque à l'appel dans
  // certains environnements de test, le premier est partout.
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  });
  const inflated = source.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(inflated).arrayBuffer());
}

/* --------------------------------------------------------------- XML */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Les raisons sociales contiennent des & et des apostrophes : sans ce
 *  décodage, « B&B » ressortirait « B&amp;B » dans toute la base. */
export function decodeXmlText(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, code: string) => {
    if (code[0] === "#") {
      const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : match;
    }
    return ENTITIES[code] ?? match;
  });
}

/** Concatène le texte des <t> d'un fragment (une chaîne partagée peut être
 *  découpée en plusieurs runs quand une partie est mise en forme). */
function textOf(fragment: string): string {
  let out = "";
  const re = /<t\b[^>]*(?:\/>|>([\s\S]*?)<\/t>)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(fragment))) out += decodeXmlText(match[1] ?? "");
  return out;
}

/** « BC12 » → 54 (index de colonne, 0-based). */
function columnIndex(ref: string): number {
  const letters = /^([A-Z]+)/.exec(ref)?.[1] ?? "A";
  let n = 0;
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) out.push(textOf(match[1]));
  return out;
}

function parseWorksheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml))) {
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[1]))) {
      const attrs = cellMatch[1] ?? "";
      const body = cellMatch[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      let value = "";
      if (type === "inlineStr") {
        value = textOf(body);
      } else {
        const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "";
        value = type === "s" ? (shared[Number(raw)] ?? "") : decodeXmlText(raw);
      }
      // La référence fait foi : une feuille peut sauter les cellules vides.
      const at = ref ? columnIndex(ref) : cells.length;
      while (cells.length < at) cells.push("");
      cells[at] = value;
    }
    rows.push(cells);
  }
  return rows;
}

/* ------------------------------------------------------------ Publique */

/** Toutes les feuilles d'un .xlsx, dans l'ordre du classeur. */
export async function readXlsx(buffer: ArrayBuffer): Promise<Sheet[]> {
  const files = await unzip(buffer);
  const decoder = new TextDecoder();
  const read = (path: string) => {
    const found = files.get(path);
    return found ? decoder.decode(found) : "";
  };

  const shared = parseSharedStrings(read("xl/sharedStrings.xml"));

  // workbook.xml donne l'ordre et les noms, les rels font le lien vers les
  // fichiers de feuille (sheet1.xml n'est pas forcément la première feuille).
  const rels = new Map<string, string>();
  const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  let relMatch: RegExpExecArray | null;
  const relsXml = read("xl/_rels/workbook.xml.rels");
  while ((relMatch = relRe.exec(relsXml))) rels.set(relMatch[1], relMatch[2].replace(/^\/?(xl\/)?/, ""));

  const sheets: Sheet[] = [];
  const sheetRe = /<sheet\b[^>]*\/>/g;
  const workbook = read("xl/workbook.xml");
  let sheetMatch: RegExpExecArray | null;
  let fallback = 0;
  while ((sheetMatch = sheetRe.exec(workbook))) {
    const tag = sheetMatch[0];
    const name = decodeXmlText(/\bname="([^"]*)"/.exec(tag)?.[1] ?? "");
    const rid = /\br:id="([^"]+)"/.exec(tag)?.[1] ?? "";
    fallback += 1;
    const target = rels.get(rid) ?? `worksheets/sheet${fallback}.xml`;
    const xml = read(`xl/${target}`);
    if (!xml) continue;
    sheets.push({ name, rows: parseWorksheet(xml, shared) });
  }
  return sheets;
}

/**
 * CSV RFC 4180. Le parseur naïf (split sur la virgule) décalerait
 * silencieusement des centaines de lignes : les adresses en contiennent
 * toutes une. Accepte aussi le point-virgule, séparateur des exports Excel FR.
 */
export function readCsv(text: string): string[][] {
  const body = text.replace(/^﻿/, "");
  const header = body.slice(0, body.indexOf("\n") + 1 || body.length);
  const separator = (header.match(/;/g)?.length ?? 0) > (header.match(/,/g)?.length ?? 0) ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c === '"') {
        if (body[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === separator) { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}
