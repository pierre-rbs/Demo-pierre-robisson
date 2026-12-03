/**
 * Forneria — un ticket imprimé, décrit une fois, rendu pour chaque imprimante.
 *
 * Un document est une suite de lignes, chacune avec sa taille, sa graisse et
 * son alignement. Trois rendus, un par manière d'imprimer :
 *  - `docToPlain` : texte brut (CloudPRNT, Star) — les tailles s'y perdent,
 *    le contenu reste ;
 *  - `docToHtml` : page à imprimer par le navigateur du PC du comptoir, sur
 *    n'importe quelle imprimante installée (Epson USB comprise) ;
 *  - `docToEposXml` : ePOS-Print, le langage des Epson réseau (Server Direct
 *    Print) — double hauteur, gras, coupe du papier.
 *
 * Largeur : 42 colonnes, un rouleau 80 mm. « tall » double la hauteur sans
 * toucher la largeur (le nom d'une pizza se lit de loin, la ligne tient
 * toujours) ; « huge » double les deux, à réserver aux lignes courtes (le
 * numéro de commande).
 */

export const TICKET_WIDTH = 42;

export type TicketLine = {
  text: string;
  size?: "normal" | "tall" | "huge";
  bold?: boolean;
  center?: boolean;
};

export type TicketDoc = TicketLine[];

/** Un séparateur pleine largeur. */
export const rule = (ch = "-"): TicketLine => ({ text: ch.repeat(TICKET_WIDTH) });

/** Un texte déjà mis en page (ticket client, historique) : une ligne par ligne. */
export function plainToDoc(text: string): TicketDoc {
  return text.split("\n").map((t) => ({ text: t }));
}

const columns = (l: TicketLine) => (l.size === "huge" ? TICKET_WIDTH / 2 : TICKET_WIDTH);

function centered(l: TicketLine): string {
  const pad = Math.max(0, Math.floor((columns(l) - l.text.length) / 2));
  return " ".repeat(pad) + l.text;
}

/** Texte brut : l'alignement se fait par espaces, les tailles disparaissent. */
export function docToPlain(doc: TicketDoc): string {
  return doc.map((l) => (l.center ? centered({ ...l, size: "normal" }) : l.text)).join("\n");
}

const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/**
 * Page HTML complète pour l'impression navigateur : largeur d'un rouleau 80 mm
 * (72 mm imprimables), police à chasse fixe pour garder les colonnes des
 * montants, lignes « tall » et « huge » réellement plus grandes. Corps de
 * 2,8 mm : une chasse fixe avance de 0,6 em, 42 colonnes font 70,6 mm — les
 * séparateurs tiennent sur une ligne.
 */
export function docToHtml(doc: TicketDoc, title: string): string {
  const body = doc
    .map((l) => {
      const cls = [l.size && l.size !== "normal" ? l.size : "", l.bold ? "b" : "", l.center ? "c" : ""].filter(Boolean).join(" ");
      return `<div${cls ? ` class="${cls}"` : ""}>${escHtml(l.text) || "&nbsp;"}</div>`;
    })
    .join("");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>
@page { size: 80mm auto; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; color: #000; }
body { width: 72mm; padding: 2mm 4mm 8mm; font-family: ui-monospace, "Cascadia Mono", Consolas, "Courier New", monospace; font-size: 2.8mm; line-height: 1.3; }
div { white-space: pre-wrap; word-break: break-word; }
.c { text-align: center; }
.b { font-weight: 700; }
.tall { font-size: 11.5pt; line-height: 1.25; }
.huge { font-size: 16pt; line-height: 1.2; font-weight: 700; }
</style></head><body>${body}</body></html>`;
}

const escXml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] as string);

/**
 * Corps ePOS-Print (Epson) : chaque ligne pose ses attributs puis son texte,
 * et le ticket finit par une avance papier et une coupe. Les attributs sont
 * remis à zéro à chaque ligne — une ligne en gras ne déteint pas sur la
 * suivante si l'imprimante en rate une.
 */
export function docToEposXml(doc: TicketDoc): string {
  const lines = doc
    .map((l) => {
      const dw = l.size === "huge";
      const dh = l.size === "huge" || l.size === "tall";
      return `<text align="${l.center ? "center" : "left"}"/><text dw="${dw}" dh="${dh}" em="${l.bold === true}"/><text>${escXml(l.text)}&#10;</text>`;
    })
    .join("");
  return `<epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print"><text lang="en" smooth="true"/>${lines}<text dw="false" dh="false" em="false"/><feed line="3"/><cut type="feed"/></epos-print>`;
}
