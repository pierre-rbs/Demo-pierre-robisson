"use client";
/**
 * Ligne « Vue 3D éclatée » de la fiche article (pizzas, burgers, salades),
 * dans la section « Sur la vitrine » : une icône, le titre et son
 * explication, et l'interrupteur à droite — comme les labels et la pizza du
 * moment.
 *
 * Le plat est dessiné d'après sa liste d'ingrédients, à la volée : rien à
 * générer ni à attendre, la 3D suit la fiche. Une fois l'option activée, la
 * ligne montre les couches telles que le client les verra, chacune avec sa
 * pastille de couleur — un ingrédient sans dessin à lui est signalé (il
 * apparaît sous une forme simple, avec son nom) — et ouvre l'aperçu.
 */
import * as React from "react";
import { Box, Layers } from "lucide-react";
import { Button, Switch } from "../ui";
import { layerSwatch } from "@/lib/forneria/pizza-3d-toppings";
import { VIEW3D_MAX, VIEW3D_MIN, planView3d, view3dLayerIngredients, type View3dDish } from "@/lib/forneria/view-3d";

const COUNT_WORDS: Record<number, string> = { 6: "six", 8: "huit" };

export function View3dPanel({
  dish,
  name = "",
  ingredients,
  enabled,
  onEnabledChange,
  onPreview,
}: {
  /** Le plat reconnu (view3dDish) : pizza, burger ou salade. */
  dish: View3dDish;
  /** Nom de l'article : un « Calzone » s'ouvre au lieu de s'éclater d'emblée, un « Poke » a son riz. */
  name?: string;
  /** Liste d'ingrédients telle que saisie (le plan des couches en découle). */
  ingredients: string;
  enabled: boolean;
  onEnabledChange: (v: boolean) => void;
  /** Ouvre la visionneuse sur la fiche en cours (même non enregistrée). */
  onPreview: () => void;
}) {
  const { layers, form } = React.useMemo(() => planView3d(dish, { name, ingredients }), [dish, name, ingredients]);
  // Ingrédients sans dessin à eux : on les nomme, pour que le restaurateur
  // sache qu'ils apparaîtront sous une forme simple (libellé compris).
  const generic = React.useMemo(() => layers.flatMap((l) => view3dLayerIngredients(l, form).filter((x) => x.generic).map((x) => x.label)), [layers, form]);
  const ready = layers.length >= VIEW3D_MIN[dish];
  const max = VIEW3D_MAX[dish];

  return (
    <div className="forn-item-row forn-item-row--top">
      <span className="forn-item-ico">
        <Box size={16} />
      </span>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span className="forn-item-rowtitle">Vue 3D éclatée</span>
          <p className="forn-item-hint">
            {form === "calzone"
              ? "Le client voit ton calzone fermé, qui s'ouvre pour montrer sa garniture, couche par couche"
              : form === "burger"
                ? "Le client voit ton burger dessiné couche par couche, monté d'après tes ingrédients"
                : form === "salad"
                  ? "Le client voit ta salade dessinée couche par couche, d'après tes ingrédients"
                  : "Le client voit ta pizza dessinée couche par couche, d'après tes ingrédients"}
            {ready ? ` · ${layers.length} couches` : ""}. Active par défaut ; rien à générer : la 3D suit ta fiche.
          </p>
        </div>

        {enabled && (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {layers.map((l, i) => (
                <span
                  key={`${l.label}-${i}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontFamily: "var(--font-text)",
                    fontSize: 12,
                    color: "var(--ink-800)",
                    background: "var(--cream-200)",
                    borderRadius: "var(--radius-pill)",
                    padding: "3px 9px",
                  }}
                >
                  <span style={{ color: "var(--text-muted)" }}>{i + 1}</span>
                  <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", background: layerSwatch(l), boxShadow: "0 0 0 1px rgba(20,18,16,0.15)" }} />
                  {l.label}
                </span>
              ))}
            </div>
            {!ready && (
              <p className="forn-item-hint" style={{ color: "var(--tomato-600)" }}>
                Renseigne les ingrédients, séparés par des virgules : chaque ingrédient devient une couche ({COUNT_WORDS[max] ?? max} au plus{dish === "burger" ? ", pains compris" : ""}).
              </p>
            )}
            {generic.length > 0 && (
              <p className="forn-item-hint" style={{ color: "var(--amber-500)" }}>
                {generic.map((g) => `« ${g} »`).join(", ")} {generic.length > 1 ? "n'ont pas encore de dessin à eux" : "n'a pas encore de dessin à lui"} :{" "}
                {generic.length > 1 ? "ils apparaissent" : "il apparaît"} sous une forme simple, avec {generic.length > 1 ? "leur" : "son"} nom.
              </p>
            )}
            <div>
              <Button variant="outline" size="sm" onClick={onPreview} disabled={!ready} iconLeft={<Layers size={14} />}>
                Voir l&apos;aperçu 3D
              </Button>
            </div>
          </>
        )}
      </div>
      <Switch checked={enabled} onChange={onEnabledChange} style={{ marginTop: 2 }} />
    </div>
  );
}
