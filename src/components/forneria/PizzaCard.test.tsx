/**
 * PizzaCard — la 3D : sans vue 3D la photo s'agrandit, avec elle la photo
 * ouvre la visionneuse (mockée) à la place de l'agrandissement ; sans photo,
 * la pizza dessinée (vignette mockée : three n'a rien à faire dans jsdom) en
 * tient lieu, et l'initiale revient si la vignette est impossible.
 */
import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pizza3dLayer } from "@/lib/forneria/types";

const { renderPizzaStill } = vi.hoisted(() => ({
  renderPizzaStill: vi.fn(async (..._args: unknown[]) => new Blob(["webp"], { type: "image/webp" })),
}));
vi.mock("@/lib/forneria/pizza-3d-scene", () => ({ renderPizzaStill }));

vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<React.ComponentType<Record<string, unknown>> | { default: React.ComponentType<Record<string, unknown>> }>) => {
    const Lazy = React.lazy(() => loader().then((m) => ({ default: typeof m === "function" ? m : m.default })));
    return function Dynamic(props: Record<string, unknown>) {
      return (
        <React.Suspense fallback={null}>
          <Lazy {...props} />
        </React.Suspense>
      );
    };
  },
}));
vi.mock("./Pizza3DViewer", () => ({
  Pizza3DViewer: ({ name, layers, onClose }: { name: string; layers: Pizza3dLayer[]; onClose: () => void }) => (
    <div role="dialog" aria-label={`${name} en 3D`}>
      {layers.map((l) => l.label).join(" · ")}
      <button type="button" onClick={onClose}>
        Fermer la 3D
      </button>
    </div>
  ),
}));

import { PizzaCard } from "./PizzaCard";

const view3d = {
  form: "pizza" as const,
  layers: [
    { label: "Pâte", kind: "dough" },
    { label: "Tomate", kind: "sauce" },
    { label: "Jambon", kind: "topping" },
  ] as Pizza3dLayer[],
};

describe("PizzaCard — vue 3D", () => {
  // jsdom n'a pas d'URL d'objet : une adresse par image suffit.
  const createObjectURL = URL.createObjectURL;
  beforeAll(() => {
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:still-${++n}`);
  });
  afterAll(() => {
    URL.createObjectURL = createObjectURL;
  });
  beforeEach(() => {
    renderPizzaStill.mockClear();
  });

  it("sans vue 3D : la photo s'agrandit comme avant", () => {
    render(<PizzaCard name="Reine" ingredients="Tomate, jambon" price={13} image="https://x/reine.jpg" />);
    expect(screen.queryByRole("button", { name: /en 3D/ })).toBeNull();
    const photo = screen.getByRole("button", { name: "Agrandir la photo de Reine" });
    expect(photo).toHaveTextContent("");

    fireEvent.click(photo);
    expect(screen.getByRole("button", { name: "Fermer" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("avec la vue 3D : la photo ouvre la visionneuse à la place de l'agrandissement", async () => {
    render(<PizzaCard name="Reine" ingredients="Tomate, jambon" price={13} image="https://x/reine.jpg" view3d={view3d} />);
    const photo = screen.getByRole("button", { name: "Voir Reine en 3D, couche par couche" });
    // La pastille « 3D » a pris la place de la loupe ; plus d'agrandissement séparé.
    expect(photo).toHaveTextContent("3D");
    expect(screen.queryByRole("button", { name: "Agrandir la photo de Reine" })).toBeNull();

    fireEvent.click(photo);
    const dialog = await screen.findByRole("dialog", { name: "Reine en 3D" });
    expect(dialog).toHaveTextContent("Pâte · Tomate · Jambon");
    // Pas d'agrandissement photo ouvert en même temps.
    expect(screen.queryByRole("button", { name: "Fermer" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Fermer la 3D" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("avec une photo : pas de pizza dessinée à la place", () => {
    render(<PizzaCard name="Reine" ingredients="Tomate, jambon" price={13} image="https://x/reine.jpg" view3d={view3d} />);
    expect(renderPizzaStill).not.toHaveBeenCalled();
  });

  it("sans photo : la pizza dessinée, entière, tient lieu de photo, et le cadre ouvre la 3D", async () => {
    const { container } = render(<PizzaCard name="Margherita" ingredients="Tomate, mozzarella" price={11} view3d={view3d} />);
    await waitFor(() => expect(container.querySelector("img[src^='blob:still-']")).not.toBeNull());
    expect(renderPizzaStill).toHaveBeenCalledTimes(1);
    expect(renderPizzaStill.mock.calls[0][0]).toMatchObject({ layers: view3d.layers, seed: "Margherita", form: "pizza" });
    // Plus d'initiale : la pizza dessinée a pris sa place.
    expect(screen.queryByText("M")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Voir Margherita en 3D, couche par couche" }));
    expect(await screen.findByRole("dialog", { name: "Margherita en 3D" })).toBeInTheDocument();
  });

  it("sans photo et sans WebGL : l'initiale revient, plus de 3D à ouvrir", async () => {
    renderPizzaStill.mockRejectedValueOnce(new Error("WebGL indisponible"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<PizzaCard name="Diavola" ingredients="Tomate, salami piquant" price={12} view3d={view3d} />);
    expect(await screen.findByText("D")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /en 3D/ })).toBeNull();
    err.mockRestore();
  });
});

describe("PizzaCard — allergènes", () => {
  it("affiche la ligne quand le pizzaiolo l'a confirmée", () => {
    render(<PizzaCard name="Reine" ingredients="Tomate, jambon" price={13} allergens="gluten, lait" />);
    expect(screen.getByText(/Allergènes/)).toBeInTheDocument();
    expect(screen.getByText(/gluten, lait/)).toBeInTheDocument();
  });

  it("reste muette sans liste confirmée", () => {
    render(<PizzaCard name="Reine" ingredients="Tomate, jambon" price={13} />);
    expect(screen.queryByText(/Allergènes/)).toBeNull();
  });
});
