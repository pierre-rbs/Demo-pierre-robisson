/**
 * Pizza3DStill — la vignette d'une carte sans photo : rendue une seule fois
 * par pizza et par taille de cadre (les cartes d'une grille la partagent,
 * changer d'onglet ne la redessine pas), à une taille arrondie et plafonnée.
 */
import * as React from "react";
import { render, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Pizza3dLayer } from "@/lib/forneria/types";

const { renderPizzaStill } = vi.hoisted(() => ({
  renderPizzaStill: vi.fn(async (..._args: unknown[]) => new Blob(["webp"], { type: "image/webp" })),
}));
vi.mock("@/lib/forneria/pizza-3d-scene", () => ({ renderPizzaStill }));

import { Pizza3DStill, stillSize } from "./Pizza3DStill";

const layers: Pizza3dLayer[] = [
  { label: "Pâte", kind: "dough" },
  { label: "Tomate", kind: "sauce" },
  { label: "Jambon", kind: "topping" },
];

describe("stillSize", () => {
  it("arrondit au pas de 40 px, garde le ratio du cadre et plafonne à 640 px", () => {
    expect(stillSize(301, 188)).toEqual({ width: 320, height: 200 });
    expect(stillSize(360, 225)).toEqual({ width: 360, height: 225 });
    expect(stillSize(1200, 750)).toEqual({ width: 640, height: 400 });
    // Cadre pas encore mesuré : une carte type, au ratio 16/10.
    expect(stillSize(0, 0)).toEqual({ width: 320, height: 200 });
  });
});

describe("Pizza3DStill", () => {
  const createObjectURL = URL.createObjectURL;
  beforeAll(() => {
    URL.createObjectURL = vi.fn(() => "blob:reine");
  });
  afterAll(() => {
    URL.createObjectURL = createObjectURL;
  });

  it("une même pizza n'est dessinée qu'une fois, même montée deux fois ou remontée", async () => {
    const { container, unmount } = render(
      <>
        <Pizza3DStill layers={layers} form="pizza" seed="Reine" />
        <Pizza3DStill layers={[...layers]} form="pizza" seed="Reine" />
      </>,
    );
    await waitFor(() => expect(container.querySelectorAll("img[src='blob:reine']")).toHaveLength(2));
    unmount();
    const again = render(<Pizza3DStill layers={layers} form="pizza" seed="Reine" />);
    await waitFor(() => expect(again.container.querySelector("img[src='blob:reine']")).not.toBeNull());
    expect(renderPizzaStill).toHaveBeenCalledTimes(1);
    expect(renderPizzaStill.mock.calls[0][0]).toEqual({ layers, seed: "Reine", form: "pizza", width: 320, height: 200 });
  });
});
