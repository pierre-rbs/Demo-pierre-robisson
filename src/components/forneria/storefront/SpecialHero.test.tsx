/**
 * SpecialHero — l'ardoise : étiquette, fin de fenêtre, prix ; la photo d'abord —
 * avec la vue 3D elle ouvre la visionneuse, sans elle elle s'agrandit ; sans
 * photo, le visuel monte la scène (mockée : three n'a rien à faire dans jsdom),
 * la pizza entière qui tourne seule ; « Ajouter » remonte au parent.
 */
import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuItem, Pizza3dLayer } from "@/lib/forneria/types";

const { scene, createPizzaScene } = vi.hoisted(() => {
  const scene = {
    setSpread: vi.fn(),
    getSpread: vi.fn(() => 0),
    setView: vi.fn(),
    setAutoRotate: vi.fn(),
    setActiveLayer: vi.fn(),
    setPaused: vi.fn(),
    reset: vi.fn(),
    dispose: vi.fn(),
  };
  return { scene, createPizzaScene: vi.fn(async (..._args: unknown[]) => scene) };
});
vi.mock("@/lib/forneria/pizza-3d-scene", () => ({ createPizzaScene }));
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
vi.mock("../Pizza3DViewer", () => ({
  Pizza3DViewer: ({ name, onClose }: { name: string; onClose: () => void }) => (
    <div role="dialog" aria-label={`${name} en 3D`}>
      <button type="button" onClick={onClose}>
        Fermer la 3D
      </button>
    </div>
  ),
}));

import { SpecialHero } from "./SpecialHero";

const item = {
  id: "m1",
  name: "La Mortadella",
  type: "pizza",
  ingredients: "Fior di latte, mortadelle de Bologne, pistaches",
  price: 16.5,
  dispo: true,
  image_url: "https://x/mortadella.jpg",
  rating: 4.8,
  rating_count: 36,
  special_from: "2026-09-14",
  special_until: "2026-09-27",
} as MenuItem;

const layers: Pizza3dLayer[] = [
  { label: "Pâte", kind: "dough" },
  { label: "Fior di latte", kind: "cheese" },
  { label: "Mortadelle", kind: "topping" },
];

const base = { item, label: "Pizza du moment", untilLabel: "Jusqu'au dimanche 27 septembre" };

describe("SpecialHero", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sans vue 3D : étiquette, fin de fenêtre, prix, et la photo s'agrandit", () => {
    const onAdd = vi.fn();
    render(<SpecialHero {...base} view3d={null} onAdd={onAdd} />);
    expect(screen.getByRole("region", { name: "Pizza du moment" })).toBeInTheDocument();
    // Le produit en grand, « du moment » en dessous — et rien d'autre.
    expect(screen.getByText("Pizza")).toBeInTheDocument();
    expect(screen.getByText("du moment")).toBeInTheDocument();
    expect(screen.queryByText(/à la fois/i)).toBeNull();
    expect(screen.getByText("Jusqu'au dimanche 27 septembre")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "La Mortadella" })).toBeInTheDocument();
    expect(screen.getByText("16,50")).toBeInTheDocument();
    expect(createPizzaScene).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ajouter La Mortadella" }));
    expect(onAdd).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Agrandir la photo de La Mortadella" }));
    expect(screen.getByRole("button", { name: "Fermer" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("avec la vue 3D et une photo : la photo d'abord, la visionneuse au clic, three pas chargé", async () => {
    render(<SpecialHero {...base} view3d={{ layers, form: "pizza" }} onAdd={() => {}} />);
    expect(screen.getByAltText("La Mortadella")).toBeInTheDocument();
    expect(screen.getByText("Voir en 3D")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Agrandir/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Voir La Mortadella en 3D, couche par couche" }));
    expect(await screen.findByRole("dialog", { name: "La Mortadella en 3D" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fermer la 3D" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(createPizzaScene).not.toHaveBeenCalled();
  });

  it("sans photo, avec la vue 3D : la pizza dessinée, entière, tourne seule ; le clic ouvre la visionneuse", async () => {
    // Stub global restauré après le test : le worker est partagé entre fichiers.
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const { unmount } = render(<SpecialHero {...base} item={{ ...item, image_url: null }} view3d={{ layers, form: "pizza" }} onAdd={() => {}} />);
    const visual = screen.getByRole("button", { name: "Voir La Mortadella en 3D, couche par couche" });

    await waitFor(() => expect(createPizzaScene).toHaveBeenCalledTimes(1));
    const [stage, opts] = createPizzaScene.mock.calls[0] as [HTMLElement, { seed: string; layers: Pizza3dLayer[]; reducedMotion: boolean }];
    expect(stage).toBeInstanceOf(HTMLElement);
    expect(opts.seed).toBe("La Mortadella");
    expect(opts.layers).toEqual(layers);
    expect(opts.reducedMotion).toBe(false);
    await waitFor(() => expect(scene.setAutoRotate).toHaveBeenCalledWith(true));
    // Entière : l'éclaté, c'est dans la visionneuse.
    expect(scene.setSpread).not.toHaveBeenCalled();

    fireEvent.click(visual);
    expect(await screen.findByRole("dialog", { name: "La Mortadella en 3D" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fermer la 3D" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    unmount();
    expect(scene.dispose).toHaveBeenCalledTimes(1);
  });

  it("sans photo et sans WebGL : retour à l'initiale, plus rien à ouvrir", async () => {
    createPizzaScene.mockRejectedValueOnce(new Error("WebGL indisponible"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<SpecialHero {...base} item={{ ...item, image_url: null }} view3d={{ layers, form: "pizza" }} onAdd={() => {}} />);
    await waitFor(() => expect(screen.queryByRole("button", { name: /en 3D/ })).toBeNull());
    expect(screen.getByText("L")).toBeInTheDocument();
    err.mockRestore();
  });
});
