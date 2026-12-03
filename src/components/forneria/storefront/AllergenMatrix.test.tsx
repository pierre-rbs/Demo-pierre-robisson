/**
 * AllergenMatrix — un point par allergène confirmé ; un plat jamais relu ne
 * montre rien de deviné, seulement « sur demande ».
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AllergenMatrix } from "./AllergenMatrix";
import type { MenuItem } from "@/lib/forneria/types";

const CONFIRMED = "2026-09-22T10:00:00Z";
const item = (over: Partial<MenuItem> & { id: string; name: string }): MenuItem => ({ type: "pizza", ingredients: "", price: 10, dispo: true, ...over });

describe("AllergenMatrix", () => {
  it("un point par allergène confirmé, « sur demande » pour le reste", () => {
    render(
      <AllergenMatrix
        groups={[
          {
            label: "Pizzas",
            items: [
              item({ id: "a", name: "Margherita", allergens: ["gluten", "lait"], allergens_confirmed_at: CONFIRMED }),
              item({ id: "b", name: "Frites", allergens: [], allergens_confirmed_at: CONFIRMED }),
              item({ id: "c", name: "Du chef", allergens: ["lait"], allergens_confirmed_at: null }),
            ],
          },
          { label: "Desserts", items: [item({ id: "d", name: "Tiramisu", allergens: ["gluten", "oeufs", "lait"], allergens_confirmed_at: CONFIRMED })] },
        ]}
      />,
    );
    expect(screen.getAllByRole("img")).toHaveLength(5);
    expect(screen.getAllByRole("img", { name: "Lait (y compris lactose)" })).toHaveLength(2);
    expect(screen.getAllByText(/sur demande/)).toHaveLength(1);
    expect(screen.getByText("Pizzas")).toBeInTheDocument();
    expect(screen.getByText("Desserts")).toBeInTheDocument();
    // Les 14 colonnes, numérotées comme l'annexe II.
    expect(screen.getByRole("columnheader", { name: "Mollusques" })).toBeInTheDocument();
  });
});
