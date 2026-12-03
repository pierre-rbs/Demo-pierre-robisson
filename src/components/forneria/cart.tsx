"use client";
/**
 * Forneria — panier client (context + localStorage, namespacé par pizzeria).
 */
import * as React from "react";

/** Supplément coché sur une ligne (prix affichés côté client, revalidés serveur). */
export type CartSupplement = { id: string; name: string; price: number };

export type CartItem = {
  id: string;
  name: string;
  /** Prix de base (taille comprise), HORS suppléments — voir cartUnitPrice. */
  price: number;
  /** Label de la taille choisie (articles multi-formats), absent si prix unique. */
  size?: string;
  /** Suppléments cochés à l'ajout (extra mozzarella…), absents si aucun. */
  supplements?: CartSupplement[];
  ingredients?: string;
  type?: string;
  image?: string | null;
  /** Ligne ajoutée via le bloc « Et avec ça ? » du checkout — sert à mesurer l'upsell. */
  upsell?: boolean;
  qty: number;
};

/** Prix unitaire complet d'une ligne : base + suppléments. */
export function cartUnitPrice(it: Pick<CartItem, "price" | "supplements">) {
  return it.price + (it.supplements ?? []).reduce((s, x) => s + x.price, 0);
}

/**
 * Clé d'entrée du panier : deux tailles — ou deux combinaisons de suppléments —
 * d'un même article font deux lignes distinctes (l'id seul les ferait fusionner).
 * Format inchangé quand il n'y a ni taille ni supplément (paniers persistés).
 */
export function cartKey(it: Pick<CartItem, "id" | "size" | "supplements">) {
  const sup = (it.supplements ?? []).map((s) => s.id).sort().join("+");
  return [it.id, it.size, sup && `sup:${sup}`].filter(Boolean).join("::");
}

type CartCtx = {
  items: CartItem[];
  count: number;
  subtotal: number;
  add: (m: Omit<CartItem, "qty">, n?: number) => void;
  /** `key` = cartKey(item). */
  setQty: (key: string, n: number) => void;
  /**
   * Remplace la ligne `key` par `next` — édition des options depuis le panier.
   * La POSITION de la ligne est conservée (un remove + add la ferait sauter en
   * fin de panier, sous les yeux du client) et si la nouvelle clé existe déjà
   * ailleurs — mêmes taille et suppléments — les deux lignes fusionnent.
   */
  replace: (key: string, next: CartItem) => void;
  remove: (key: string) => void;
  clear: () => void;
};

const Ctx = React.createContext<CartCtx | null>(null);

export function CartProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const key = `forneria.cart.${slug}`;
  const [map, setMap] = React.useState<Record<string, CartItem>>({});

  // Hydrate depuis localStorage au montage.
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setMap(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, [key]);

  // Mise à jour TOUJOURS fonctionnelle : le panier se construit par rafales
  // (une pizza + ses extras cochés dans la popup partent dans le même tick).
  // Un persist({ ...map }) figé sur le rendu courant faisait perdre tous les
  // ajouts sauf le dernier — il ne restait que la boisson.
  const persist = React.useCallback(
    (update: (prev: Record<string, CartItem>) => Record<string, CartItem>) => {
      setMap((prev) => {
        const next = update(prev);
        if (next === prev) return prev;
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [key],
  );

  const api = React.useMemo<CartCtx>(() => {
    const items = Object.values(map);
    return {
      items,
      count: items.reduce((s, it) => s + it.qty, 0),
      subtotal: items.reduce((s, it) => s + cartUnitPrice(it) * it.qty, 0),
      add: (m, n = 1) => {
        const k = cartKey(m);
        // Fusion par clé : les champs absents de m (ex. flag upsell d'un ajout
        // précédent) survivent, ceux fournis sont rafraîchis.
        persist((prev) => ({ ...prev, [k]: { ...prev[k], ...m, qty: (prev[k]?.qty || 0) + n } }));
      },
      setQty: (key, n) =>
        persist((prev) => (prev[key] ? { ...prev, [key]: { ...prev[key], qty: Math.max(1, n) } } : prev)),
      replace: (key, next) =>
        persist((prev) => {
          if (!prev[key]) return prev;
          const k = cartKey(next);
          const merged = k === key ? 0 : prev[k]?.qty ?? 0;
          // Reconstruction dans l'ordre : la ligne éditée reprend sa place, et
          // l'éventuel doublon de la nouvelle clé est absorbé (qty cumulée).
          const out: Record<string, CartItem> = {};
          for (const [cur, line] of Object.entries(prev)) {
            if (cur === key) out[k] = { ...next, qty: next.qty + merged };
            else if (cur !== k) out[cur] = line;
          }
          return out;
        }),
      remove: (key) =>
        persist((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        }),
      clear: () => persist(() => ({})),
    };
  }, [map, persist]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useCart() {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("useCart doit être utilisé dans un <CartProvider>");
  return ctx;
}
