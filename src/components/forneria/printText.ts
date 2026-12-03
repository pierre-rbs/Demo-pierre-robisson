// Impression d'un document texte (un ticket de caisse) par le navigateur.
//
// Sans imprimante CloudPRNT branchée — et aucune ne l'est tant que le
// pizzaiolo n'a pas fait le réglage — un duplicata doit quand même pouvoir
// sortir : la boîte d'impression du navigateur donne le papier ou le PDF.
// Une iframe cachée plutôt qu'un window.open, que les bloqueurs de popups
// arrêtent ; son document porte son propre CSS d'impression, sans rien
// changer à celui du tableau de bord.
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string);

export function printTextDocument(text: string, title: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);

  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) {
      frame.remove();
      return;
    }
    // L'iframe se retire après coup — mais tous les navigateurs ne tirent pas
    // `afterprint`, d'où le filet de sécurité : une iframe vide et invisible
    // oubliée dans la page ne gêne personne, une fuite à chaque ticket si.
    const remove = () => frame.remove();
    win.addEventListener("afterprint", remove, { once: true });
    setTimeout(remove, 60_000);
    win.focus();
    win.print();
  };

  frame.srcdoc = `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { margin: 8mm; }
body { margin: 0; }
pre { margin: 0; white-space: pre; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; line-height: 1.35; }
</style><pre>${esc(text)}</pre>`;
}
