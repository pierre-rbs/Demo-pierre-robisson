// Verrou de scroll du body à compteur : Modal + drawer peuvent être
// empilés, seule la fermeture de la dernière couche déverrouille.
// `position: fixed` (et pas seulement overflow:hidden) : iOS Safari scrolle
// quand même le body au focus d'un champ, ce qui décale les éléments
// fixed/sticky de la modale — on fige le body et on restaure le scroll après.
let lockCount = 0;
let savedY = 0;

export function lockBodyScroll() {
  if (++lockCount > 1) return;
  savedY = window.scrollY;
  const b = document.body.style;
  b.position = "fixed";
  b.top = `-${savedY}px`;
  b.left = "0";
  b.right = "0";
  b.width = "100%";
  b.overflow = "hidden";
}

export function unlockBodyScroll() {
  if (lockCount === 0 || --lockCount > 0) return;
  const b = document.body.style;
  b.position = "";
  b.top = "";
  b.left = "";
  b.right = "";
  b.width = "";
  b.overflow = "";
  // `html { scroll-behavior: smooth }` (globals.css) ferait défiler toute la
  // page depuis le haut jusqu'à la position d'origine : on y retourne d'un coup.
  const html = document.documentElement.style;
  const prev = html.scrollBehavior;
  html.scrollBehavior = "auto";
  window.scrollTo(0, savedY);
  html.scrollBehavior = prev;
}
