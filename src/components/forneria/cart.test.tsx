/**
 * Panier client — le point sensible est la RAFALE d'ajouts : la popup produit
 * envoie la pizza puis chaque extra coché dans le même tick, sur la même valeur
 * du contexte. Une mise à jour non fonctionnelle n'en gardait que le dernier.
 */
import * as React from "react";
import { act } from "react";
import { renderHook } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { CartProvider, useCart, cartKey, cartUnitPrice } from "./cart";

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <CartProvider slug="bella-napoli">{children}</CartProvider>
);

const mount = () => renderHook(() => useCart(), { wrapper });

const PIZZA = { id: "pizza", name: "Margherita", price: 9.5, size: "26 cm" };
const SIDE = { id: "side", name: "Arancini", price: 7 };
const DRINK = { id: "drink", name: "Coca-Cola 33cl", price: 2 };

describe("panier", () => {
  beforeEach(() => localStorage.clear());

  it("garde toutes les lignes ajoutées dans le même tick", () => {
    const { result } = mount();
    act(() => {
      result.current.add(PIZZA);
      result.current.add(SIDE);
      result.current.add(DRINK);
    });
    expect(result.current.items.map((i) => i.id)).toEqual(["pizza", "side", "drink"]);
    expect(result.current.count).toBe(3);
    expect(result.current.subtotal).toBeCloseTo(18.5);
  });

  it("persiste la rafale entière dans localStorage", () => {
    const { result } = mount();
    act(() => {
      result.current.add(PIZZA);
      result.current.add(DRINK);
    });
    const stored = JSON.parse(localStorage.getItem("forneria.cart.bella-napoli")!);
    expect(Object.keys(stored)).toHaveLength(2);
  });

  it("cumule la quantité d'une même ligne, même en rafale", () => {
    const { result } = mount();
    act(() => {
      result.current.add(PIZZA);
      result.current.add(PIZZA);
    });
    expect(result.current.items).toHaveLength(1);
    expect(result.current.count).toBe(2);
  });

  it("sépare deux tailles du même article", () => {
    const { result } = mount();
    act(() => {
      result.current.add(PIZZA);
      result.current.add({ ...PIZZA, size: "33 cm", price: 13 });
    });
    expect(result.current.items).toHaveLength(2);
    expect(result.current.subtotal).toBeCloseTo(22.5);
  });

  it("compte les suppléments dans le prix de la ligne", () => {
    const pizzaSup = { ...PIZZA, supplements: [{ id: "burrata", name: "Burrata", price: 2 }] };
    const { result } = mount();
    act(() => {
      result.current.add(pizzaSup);
    });
    expect(cartUnitPrice(pizzaSup)).toBeCloseTo(11.5);
    expect(result.current.subtotal).toBeCloseTo(11.5);
  });

  it("setQty et remove agissent sur la clé de ligne", () => {
    const { result } = mount();
    act(() => {
      result.current.add(PIZZA);
      result.current.add(DRINK);
    });
    act(() => result.current.setQty(cartKey(PIZZA), 3));
    expect(result.current.count).toBe(4);
    act(() => result.current.remove(cartKey(DRINK)));
    expect(result.current.items.map((i) => i.id)).toEqual(["pizza"]);
    act(() => result.current.clear());
    expect(result.current.items).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("forneria.cart.bella-napoli")!)).toEqual({});
  });

  it("replace édite une ligne à sa place, quantité gardée", () => {
    const { result } = mount();
    act(() => {
      result.current.add(PIZZA);
      result.current.add(SIDE);
      result.current.add(DRINK);
    });
    act(() => result.current.setQty(cartKey(PIZZA), 2));
    const edited = { ...PIZZA, qty: 2, supplements: [{ id: "burrata", name: "Burrata", price: 2 }] };
    act(() => result.current.replace(cartKey(PIZZA), edited));
    // La ligne éditée ne saute pas en fin de panier (un remove + add le ferait).
    expect(result.current.items.map((i) => i.id)).toEqual(["pizza", "side", "drink"]);
    expect(result.current.items[0].supplements).toHaveLength(1);
    expect(result.current.items[0].qty).toBe(2);
    expect(result.current.subtotal).toBeCloseTo(2 * 11.5 + 7 + 2);
    const stored = JSON.parse(localStorage.getItem("forneria.cart.bella-napoli")!);
    expect(Object.keys(stored)).toContain(cartKey(edited));
  });

  it("replace fusionne avec la ligne identique déjà au panier", () => {
    const withSup = { ...PIZZA, supplements: [{ id: "burrata", name: "Burrata", price: 2 }] };
    const { result } = mount();
    act(() => {
      result.current.add(withSup);
      result.current.add(PIZZA, 2);
      result.current.add(DRINK);
    });
    // La 2e ligne devient identique à la 1re : les quantités se cumulent.
    act(() => result.current.replace(cartKey(PIZZA), { ...withSup, qty: 2 }));
    expect(result.current.items.map((i) => i.id)).toEqual(["pizza", "drink"]);
    expect(result.current.items[0].qty).toBe(3);
    expect(result.current.count).toBe(4);
  });

  it("replace ignore une clé absente du panier", () => {
    const { result } = mount();
    act(() => result.current.add(PIZZA));
    act(() => result.current.replace(cartKey(DRINK), { ...DRINK, qty: 1 }));
    expect(result.current.items.map((i) => i.id)).toEqual(["pizza"]);
  });

  it("relit le panier persisté au montage", () => {
    const first = mount();
    act(() => {
      first.result.current.add(PIZZA);
      first.result.current.add(SIDE);
    });
    first.unmount();
    const { result } = mount();
    expect(result.current.items.map((i) => i.id)).toEqual(["pizza", "side"]);
  });
});
