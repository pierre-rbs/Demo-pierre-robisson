"use client";
/**
 * Forneria — les gestes posés à l'écran avant que le serveur les ait écrits.
 *
 * En salle, chaque geste (ajouter un article, monter une quantité, coller deux
 * tables) passait par un aller-retour serveur PUIS un rafraîchissement complet
 * de la page. Deux à trois secondes les yeux sur un écran qui ne bouge pas, et
 * le serveur retape — d'où des doublons. Ce petit registre tient les gestes en
 * vol pour que l'écran réponde tout de suite.
 *
 * LE POINT DÉLICAT est de savoir quand les retirer. Un geste confirmé par
 * l'action reste affiché jusqu'à l'arrivée du LOT DE DONNÉES SUIVANT — c'est
 * lui qui porte la vraie ligne. Le retirer plus tôt ferait clignoter le total :
 * on l'enlèverait avant que le serveur ne le rende. D'où le compteur de tours,
 * incrémenté à chaque nouvelle identité de la donnée serveur.
 */
import * as React from "react";

export type Pending<T> = { key: number; item: T; settledRev: number | null };

export function usePending<S, T>(server: S) {
  // Un tour par arrivée de données serveur. L'incrément se fait au rendu :
  // la vue doit ignorer les gestes périmés DANS ce rendu-là, pas au suivant,
  // sinon on affiche une image de trop où le geste compte double.
  const revRef = React.useRef(0);
  const lastRef = React.useRef<S | null>(null);
  if (lastRef.current !== server) {
    lastRef.current = server;
    revRef.current += 1;
  }
  const rev = revRef.current;

  const [items, setItems] = React.useState<Pending<T>[]>([]);
  const keyRef = React.useRef(0);

  // Ménage : la vue les ignore déjà, on les sort de l'état.
  React.useEffect(() => {
    setItems((xs) => {
      const kept = xs.filter((x) => x.settledRev === null || x.settledRev >= revRef.current);
      return kept.length === xs.length ? xs : kept;
    });
  }, [rev]);

  const live = React.useMemo(() => items.filter((x) => x.settledRev === null || x.settledRev >= rev), [items, rev]);

  const push = React.useCallback((item: T) => {
    const key = ++keyRef.current;
    setItems((xs) => [...xs, { key, item, settledRev: null }]);
    return key;
  }, []);

  /** Écrit côté serveur : on tient jusqu'au lot de données qui le porte. */
  const settle = React.useCallback((keys: number[]) => {
    const set = new Set(keys);
    setItems((xs) => xs.map((x) => (set.has(x.key) ? { ...x, settledRev: revRef.current } : x)));
  }, []);

  /** Rien n'a été écrit : le geste s'efface, l'écran revient en arrière. */
  const drop = React.useCallback((keys: number[]) => {
    const set = new Set(keys);
    setItems((xs) => xs.filter((x) => !set.has(x.key)));
  }, []);

  return { live, push, settle, drop };
}
