/**
 * Visionneuse 3D — le contrat avec la scène (pizza-3d-scene, mockée : three
 * n'a rien à faire dans jsdom) : montage avec les couches (et le nom en graine
 * du dessin), liste numérotée, commandes qui pilotent la scène, fermeture à
 * Échap, dispose au démontage.
 */
import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Pizza3dLayer } from "@/lib/forneria/types";

// Hissé avec vi.mock : la fabrique du mock est appelée à l'import dynamique de
// la scène (dans l'effet), ces objets doivent exister avant.
const { scene, createPizzaScene } = vi.hoisted(() => {
  const scene = {
    setSpread: vi.fn(),
    getSpread: vi.fn(() => 0),
    setView: vi.fn(),
    setAutoRotate: vi.fn(),
    setActiveLayer: vi.fn(),
    reset: vi.fn(),
    dispose: vi.fn(),
  };
  return { scene, createPizzaScene: vi.fn(async (..._args: unknown[]) => scene) };
});
vi.mock("@/lib/forneria/pizza-3d-scene", () => ({ createPizzaScene }));

import { Pizza3DViewer } from "./Pizza3DViewer";

// jsdom n'implémente pas scrollTo (appelé par le verrou de scroll à la fermeture).
window.scrollTo = vi.fn();

const layers: Pizza3dLayer[] = [
  { label: "Pâte", kind: "dough" },
  { label: "Tomate", kind: "sauce" },
  { label: "Mozzarella", kind: "cheese" },
  { label: "Basilic", kind: "topping" },
];

describe("Pizza3DViewer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("monte la scène avec les couches, liste les couches et s'éclate toute seule", async () => {
    const onClose = vi.fn();
    render(<Pizza3DViewer name="Margherita" layers={layers} photoUrl="https://x/photo.jpg" onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: "Margherita en 3D" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByRole("button", { name: /Mozzarella/ })).toBeInTheDocument();
    await waitFor(() => expect(createPizzaScene).toHaveBeenCalledTimes(1));
    const [stage, opts] = createPizzaScene.mock.calls[0] as unknown as [HTMLElement, { seed: string; layers: Pizza3dLayer[]; onLabels: unknown }];
    expect(stage).toBeInstanceOf(HTMLElement);
    expect(opts.seed).toBe("Margherita");
    expect(opts.layers).toEqual(layers);
    expect(typeof opts.onLabels).toBe("function");
    // Avec une photo, elle reste accessible depuis la visionneuse.
    expect(screen.getByRole("button", { name: /Voir la photo/ })).toBeInTheDocument();
    // Éclatement automatique une fois la scène prête (700 ms hors reduced-motion).
    await waitFor(() => expect(scene.setSpread).toHaveBeenCalledWith(1), { timeout: 2000 });
  });

  it("les commandes pilotent la scène ; Échap ferme ; le démontage libère la scène", async () => {
    const onClose = vi.fn();
    const { unmount } = render(<Pizza3DViewer name="Reine" layers={layers} onClose={onClose} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Décomposer la pizza/ })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: /Basilic/ }));
    expect(scene.setActiveLayer).toHaveBeenCalledWith(3);
    expect(scene.setSpread).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Vue du dessus" }));
    expect(scene.setView).toHaveBeenCalledWith("top");
    fireEvent.click(screen.getByRole("button", { name: /Rotation/ }));
    expect(scene.setAutoRotate).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Réinitialiser la vue" }));
    expect(scene.reset).toHaveBeenCalled();

    // Sans photo : pas de bouton « Voir la photo ».
    expect(screen.queryByRole("button", { name: /Voir la photo/ })).toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(scene.dispose).toHaveBeenCalled();
  });

  it("signale l'échec de la scène (WebGL absent) sans casser la page", async () => {
    createPizzaScene.mockRejectedValueOnce(new Error("no webgl"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Pizza3DViewer name="Reine" layers={layers} onClose={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/WebGL/);
    expect(screen.getByRole("button", { name: /Décomposer la pizza/ })).toBeDisabled();
    spy.mockRestore();
  });

  it("un calzone s'ouvre : la scène le sait, le bouton le dit", async () => {
    render(<Pizza3DViewer name="Calzone" layers={layers} form="calzone" onClose={() => {}} />);
    await waitFor(() => expect(createPizzaScene).toHaveBeenCalledTimes(1));
    const [, opts] = createPizzaScene.mock.calls[0] as unknown as [HTMLElement, { form: string }];
    expect(opts.form).toBe("calzone");
    expect(await screen.findByRole("button", { name: /Ouvrir le calzone/ })).toBeInTheDocument();
  });

  it("un burger, une salade : la scène reçoit leur forme, le bouton dit leur nom", async () => {
    const burger: Pizza3dLayer[] = [
      { label: "Pain", kind: "bun" },
      { label: "Steak", kind: "patty" },
      { label: "Pain", kind: "bun" },
    ];
    const { unmount } = render(<Pizza3DViewer name="Classic" layers={burger} form="burger" onClose={() => {}} />);
    await waitFor(() => expect(createPizzaScene).toHaveBeenCalledTimes(1));
    expect((createPizzaScene.mock.calls[0] as unknown as [HTMLElement, { form: string }])[1].form).toBe("burger");
    expect(await screen.findByRole("button", { name: /Décomposer le burger/ })).toBeInTheDocument();
    unmount();
    render(<Pizza3DViewer name="César" layers={[{ label: "Salade", kind: "bed" }, { label: "Parmesan", kind: "cheese" }]} form="salad" onClose={() => {}} />);
    expect(await screen.findByRole("button", { name: /Décomposer la salade/ })).toBeInTheDocument();
  });
});
