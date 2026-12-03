/**
 * Labo de la vue 3D — le terrain de jeu.
 *
 * Les plats dessinés de la base (celle de .env.local : la base locale en
 * dev) — pizzas, burgers, salades, reconnus comme sur la vitrine — plus des
 * exemples ; pour le plat choisi, la vraie visionneuse de la vitrine,
 * l'ardoise « … du moment », ou une grille pour en parcourir plusieurs d'un
 * coup. Le nom et la liste d'ingrédients sont modifiables : le dessin suit la
 * frappe, et les ingrédients sans dessin à eux sont cerclés d'ambre. Rien
 * n'est enregistré. Servi par scripts/pizza-3d-lab-server.mjs.
 */
import * as React from "react";
import { createRoot } from "react-dom/client";
import { Pizza3DViewer } from "@/components/forneria/Pizza3DViewer";
import { SpecialHero } from "@/components/forneria/storefront/SpecialHero";
import type { PizzaScene } from "@/lib/forneria/pizza-3d-scene";
import { layerSwatch } from "@/lib/forneria/pizza-3d-toppings";
import type { MenuItem, MenuType } from "@/lib/forneria/types";
import { DISH_WORDS, VIEW3D_MIN, planView3d, view3dDish, view3dLayerIngredients, type View3dDish } from "@/lib/forneria/view-3d";

/** Un article de la base (ou un exemple), avec ce qu'il faut pour reconnaître son plat. */
type Pizza = { key: string; group: string; name: string; ingredients: string; type: MenuType; cuisine: string };
type Mode = "viewer" | "hero" | "grid";

/** Le plat dessiné d'un article du labo : celui de la vitrine, une pizza à défaut (le labo dessine tout). */
const dishOf = (p: Pick<Pizza, "name" | "ingredients" | "type" | "cuisine">): View3dDish => view3dDish(p, p.cuisine) ?? "pizza";

const PIZZA_EXAMPLES: [string, string][] = [
  ["Margherita", "Sauce tomate San Marzano, fior di latte, basilic frais, huile d'olive"],
  ["Burrata", "Sauce tomate, burrata des Pouilles, pancetta, basilic"],
  ["Reine", "Sauce tomate, mozzarella, jambon blanc, champignons de Paris, olives noires"],
  ["Savoyarde", "Crème fraîche, mozzarella, lardons, oignons, pommes de terre, reblochon"],
  ["Parma", "Tomate, mozzarella, jambon cru de Parme, roquette, copeaux de parmesan"],
  ["Diavola", "Tomate, fior di latte, spianata piccante, piments, origan"],
  ["4 fromages", "Tomate, mozzarella, gorgonzola, chèvre, parmesan"],
  ["Végétarienne", "Tomate, mozzarella, poivrons, courgettes, aubergines, tomates cerises, olives noires"],
  ["Chèvre miel", "Crème, mozzarella, chèvre, miel, noix"],
  ["Mortadella", "Pesto, stracciatella, mortadelle, pistaches, crème balsamique"],
  ["Fruits de mer", "Tomate, mozzarella, crevettes, calamars, moules, persil"],
  ["Truffe", "Crème de truffe, mozzarella, champignons, copeaux de truffe, roquette"],
  ["Calzone", "Sauce tomate, mozzarella, jambon, champignons, œuf"],
];

const BURGER_EXAMPLES: [string, string][] = [
  ["Classic Smash", "Double steak smashé, cheddar affiné, oignons, pickles, sauce club"],
  ["Bacon Stack", "Steak, bacon fumé croustillant, cheddar, sauce barbecue, salade, tomates"],
  ["Crispy Chicken", "Poulet fermier pané, coleslaw, cheddar, sauce ranch"],
  ["Garden Smash", "Galette pois chiches & betterave, chèvre, roquette, sauce herbes"],
  ["Le Montagnard", "Pain brioché, steak charolais, raclette, lardons, onion rings, œuf, champignons"],
  ["Fish Burger", "Filet de cabillaud, sauce tartare, salade iceberg, tomates, cheddar"],
];

const SALAD_EXAMPLES: [string, string][] = [
  ["Salade César", "Sucrine, poulet grillé, parmesan, croûtons, sauce César"],
  ["Salade de chèvre chaud", "Mesclun, chèvre chaud, noix, tomates cerises, miel, vinaigrette balsamique"],
  ["Salade niçoise", "Salade, tomates, œuf dur, thon, anchois, olives noires, poivrons, oignons rouges"],
  ["Poke thon", "Riz vinaigré, thon frais, mangue, concombre, oignon frit, sésame"],
  ["Buddha bowl", "Quinoa, pois chiches rôtis, betterave, avocat, graines de courge"],
  ["Salade de pâtes", "Penne, tomates cerises, billes de mozzarella, basilic, pesto"],
];

const EXAMPLES: Pizza[] = [
  ...PIZZA_EXAMPLES.map(([name, ingredients]) => ({ group: "Exemples — pizzas", name, ingredients, type: "pizza" as const, cuisine: "pizzeria" })),
  ...BURGER_EXAMPLES.map(([name, ingredients]) => ({ group: "Exemples — burgers", name, ingredients, type: "pizza" as const, cuisine: "burger" })),
  ...SALAD_EXAMPLES.map(([name, ingredients]) => ({ group: "Exemples — salades", name, ingredients, type: "plat" as const, cuisine: "pizzeria" })),
].map((p, i) => ({ ...p, key: `ex-${i}` }));

const GRID_PAGE = 9;

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Ingrédients sans dessin à eux (forme simple). */
function genericLabels(p: Pizza): string[] {
  const { layers, form } = planView3d(dishOf(p), p);
  return layers.flatMap((l) =>
    view3dLayerIngredients(l, form)
      .filter((x) => x.generic)
      .map((x) => x.label),
  );
}

type Loaded = { pizzas: Pizza[]; source: string };

/** Les plats dessinés des pizzerias publiées (lecture publique, clé anon), reconnus comme sur la vitrine ; sinon les exemples seuls. */
async function loadPizzas(): Promise<Loaded> {
  try {
    const cfg = (await (await fetch("/config.json")).json()) as { url: string | null; anonKey: string | null };
    if (!cfg.url || !cfg.anonKey) throw new Error("pas de NEXT_PUBLIC_SUPABASE_* dans .env.local");
    const res = await fetch(
      `${cfg.url}/rest/v1/menu_item?select=id,name,type,ingredients,position,pizzeria(slug,name,cuisine)&type=in.(pizza,plat,entree,side)&order=position`,
      { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}` } },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    type Row = { id: string; name: string; type: MenuType; ingredients: string | null; pizzeria: { slug: string; name: string; cuisine: string } | null };
    const rows = (await res.json()) as Row[];
    // Seuls les plats que la vitrine dessinerait : la reconnaissance est celle de view3dDish.
    const items = rows
      .map((r) => ({ key: r.id, group: r.pizzeria?.name || r.pizzeria?.slug || "?", name: r.name, ingredients: r.ingredients ?? "", type: r.type, cuisine: r.pizzeria?.cuisine ?? "pizzeria" }))
      .filter((p) => p.ingredients.trim() && view3dDish(p, p.cuisine))
      .sort((a, b) => a.group.localeCompare(b.group, "fr"));
    const count = (d: View3dDish) => items.filter((p) => dishOf(p) === d).length;
    return { pizzas: [...items, ...EXAMPLES], source: `${count("pizza")} pizzas, ${count("burger")} burgers, ${count("salad")} salades de ${new URL(cfg.url).host}` };
  } catch (e) {
    return { pizzas: EXAMPLES, source: `Base injoignable (${e instanceof Error ? e.message : String(e)}) : exemples seuls.` };
  }
}

/** Une vignette de la grille : le plat composé, qui tourne ; le clic l'ouvre en grand. */
function Thumb({ pizza, onPick }: { pizza: Pizza; onPick: () => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    const dish = dishOf(pizza);
    const { layers, form } = planView3d(dish, pizza);
    if (!el || layers.length < VIEW3D_MIN[dish]) return;
    let scene: PizzaScene | null = null;
    let cancelled = false;
    import("@/lib/forneria/pizza-3d-scene")
      .then((m) => m.createPizzaScene(el, { layers, seed: pizza.name, form }))
      .then((s) => {
        if (cancelled) return s.dispose();
        scene = s;
        s.setAutoRotate(true);
      })
      .catch((e) => console.error(e));
    return () => {
      cancelled = true;
      scene?.dispose();
    };
  }, [pizza]);
  return (
    <div className="thumb" role="button" tabIndex={0} onClick={onPick} onKeyDown={(e) => e.key === "Enter" && onPick()}>
      <div ref={ref} style={{ position: "absolute", inset: 0 }} />
      <span className="cap">
        <b>{pizza.name}</b>
        {pizza.group}
      </span>
    </div>
  );
}

function App() {
  const [data, setData] = React.useState<Loaded | null>(null);
  const [filter, setFilter] = React.useState("");
  const [selected, setSelected] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<Mode>("viewer");
  const [page, setPage] = React.useState(0);
  // Liste repliable : sur un petit écran, la visionneuse a besoin de toute la largeur.
  const [listOpen, setListOpen] = React.useState(() => window.innerWidth >= 1100);
  const [draft, setDraft] = React.useState({ name: "", ingredients: "" });
  const [applied, setApplied] = React.useState(draft);

  React.useEffect(() => {
    loadPizzas().then((d) => {
      setData(d);
      setSelected(d.pizzas[0]?.key ?? null);
    });
  }, []);

  const all = React.useMemo(() => data?.pizzas ?? [], [data]);
  const warnings = React.useMemo(() => new Map(all.map((p) => [p.key, genericLabels(p)])), [all]);
  const visible = React.useMemo(() => {
    const f = fold(filter.trim());
    return f ? all.filter((p) => fold(`${p.name} ${p.group} ${p.ingredients}`).includes(f)) : all;
  }, [all, filter]);
  const current = all.find((p) => p.key === selected) ?? null;

  // La fiche choisie devient le brouillon ; le dessin suit la frappe sans se refaire à chaque lettre.
  React.useEffect(() => {
    if (!current) return;
    const d = { name: current.name, ingredients: current.ingredients };
    setDraft(d);
    setApplied(d);
  }, [current]);
  React.useEffect(() => {
    const t = setTimeout(() => setApplied(draft), 350);
    return () => clearTimeout(t);
  }, [draft]);
  React.useEffect(() => setPage(0), [filter]);
  // La liste suit la pizza choisie (flèches du clavier, boutons, vignettes).
  React.useEffect(() => {
    document.querySelector('.item[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, listOpen]);

  // Le plat de la fiche en cours : renommer « Salade… » un plat de pizzeria en fait une salade, comme sur la vitrine.
  const dish = current ? dishOf({ ...current, ...applied }) : "pizza";
  const { layers, form } = React.useMemo(() => planView3d(dish, applied), [dish, applied]);
  const ready = layers.length >= VIEW3D_MIN[dish];
  const words = DISH_WORDS[dish];
  const index = visible.findIndex((p) => p.key === selected);
  const move = React.useCallback(
    (delta: number) => {
      const next = visible[Math.min(visible.length - 1, Math.max(0, index + delta))];
      if (next) setSelected(next.key);
    },
    [visible, index],
  );

  // ↑ ↓ : pizza précédente / suivante (hors champs de saisie et hors scène, qui a ses flèches).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, canvas")) return;
      if (e.key === "ArrowDown") move(1);
      else if (e.key === "ArrowUp") move(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  const pick = (key: string) => {
    setSelected(key);
    if (mode === "grid") setMode("viewer");
  };
  const flagged = [...warnings.values()].filter((w) => w.length > 0).length;
  const groups = visible.reduce<[string, Pizza[]][]>((acc, p) => {
    const last = acc[acc.length - 1];
    if (last && last[0] === p.group) last[1].push(p);
    else acc.push([p.group, [p]]);
    return acc;
  }, []);
  const gridPizzas = visible.slice(page * GRID_PAGE, (page + 1) * GRID_PAGE);
  const pages = Math.ceil(visible.length / GRID_PAGE);

  return (
    <div className="lab" style={listOpen ? undefined : { gridTemplateColumns: "minmax(0, 1fr)" }}>
      <aside className="side" hidden={!listOpen}>
        <header>
          <div className="eyebrow">Forneria · labo</div>
          <h1>Vue 3D des plats</h1>
          <div className="muted">
            {data ? data.source : "Chargement…"}
            {data && flagged > 0 && ` · ${flagged} avec un ingrédient sans dessin (cerclé d'ambre)`}
          </div>
        </header>
        <input className="search" placeholder="Chercher un plat, une pizzeria, un ingrédient…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <div className="list">
          {groups.map(([group, items]) => (
            <React.Fragment key={group}>
              <div className="group">{group}</div>
              {items.map((p) => {
                const miss = warnings.get(p.key)?.length ?? 0;
                return (
                  <button key={p.key} className="item" aria-current={p.key === selected} onClick={() => pick(p.key)} title={p.ingredients}>
                    <span className="name">{p.name}</span>
                    {miss > 0 && <span className="warn">{miss} ?</span>}
                  </button>
                );
              })}
            </React.Fragment>
          ))}
          {visible.length === 0 && <div className="muted" style={{ padding: 12 }}>Aucun plat ne correspond.</div>}
        </div>
      </aside>

      <main className="main">
        <div className="toolbar">
          <button className="tab" aria-pressed={listOpen} onClick={() => setListOpen((o) => !o)} title="Afficher ou masquer la liste des plats">
            ☰ Liste
          </button>
          {(
            [
              ["viewer", "Visionneuse"],
              ["hero", "Ardoise « du moment »"],
              ["grid", "Grille"],
            ] as [Mode, string][]
          ).map(([m, label]) => (
            <button key={m} className="tab" aria-pressed={mode === m} onClick={() => setMode(m)}>
              {label}
            </button>
          ))}
          <span className="spacer" />
          {mode !== "grid" && (
            <>
              <span className="muted">
                {index + 1} / {visible.length} · <kbd>↑</kbd> <kbd>↓</kbd>
              </span>
              <button className="tab" onClick={() => move(-1)} disabled={index <= 0}>
                Précédente
              </button>
              <button className="tab" onClick={() => move(1)} disabled={index >= visible.length - 1}>
                Suivante
              </button>
            </>
          )}
        </div>

        {mode !== "grid" && current && (
          <div className="editor">
            <input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} aria-label="Nom du plat" />
            <textarea
              rows={2}
              value={draft.ingredients}
              onChange={(e) => setDraft((d) => ({ ...d, ingredients: e.target.value }))}
              aria-label="Ingrédients"
              placeholder="Ingrédients, séparés par des virgules"
            />
            <div className="chips">
              <span className="chip" title="Le plat reconnu, comme sur la vitrine">
                {form === "calzone" ? "Calzone" : words.noun.charAt(0).toUpperCase() + words.noun.slice(1)}
              </span>
              {layers.map((l, i) =>
                l.kind === "dough" ? (
                  <span key={i} className="chip">
                    <i style={{ background: layerSwatch(l) }} />1 Pâte
                  </span>
                ) : (
                  view3dLayerIngredients(l, form).map(({ label, color, generic }, j) => (
                    <span key={`${i}-${j}`} className={`chip${generic ? " generic" : ""}`} title={generic ? "Pas de dessin à lui : forme simple" : "Dessiné"}>
                      <i style={{ background: color }} />
                      {i + 1} {label}
                    </span>
                  ))
                ),
              )}
              {(draft.name !== current.name || draft.ingredients !== current.ingredients) && (
                <button className="tab" onClick={() => setDraft({ name: current.name, ingredients: current.ingredients })}>
                  Rétablir la fiche
                </button>
              )}
              <span className="muted">Modifie la liste : le dessin suit. Rien n&apos;est enregistré.</span>
            </div>
          </div>
        )}

        <div className="stage">
          {mode === "viewer" &&
            current &&
            (ready ? (
              <Pizza3DViewer key={current.key} name={applied.name || "Aperçu"} layers={layers} form={form} onClose={() => {}} />
            ) : (
              <div className="muted" style={{ padding: 24, color: "var(--cream-100)" }}>
                Pas assez d&apos;ingrédients pour une couche : la vitrine ne proposerait pas la 3D.
              </div>
            ))}
          {mode === "hero" && current && (
            <div className="hero-wrap">
              <SpecialHero
                key={current.key}
                item={{ id: current.key, name: applied.name || "Aperçu", type: current.type, ingredients: applied.ingredients, price: 13.5, dispo: true } as MenuItem}
                label={`${words.noun.charAt(0).toUpperCase() + words.noun.slice(1)} du moment`}
                untilLabel="Jusqu'au dimanche 27 septembre"
                view3d={ready ? { layers, form } : null}
                onAdd={() => {}}
              />
            </div>
          )}
          {mode === "grid" && (
            <div className="grid-wrap">
              <div className="grid">
                {gridPizzas.map((p) => (
                  <Thumb key={p.key} pizza={p} onPick={() => pick(p.key)} />
                ))}
              </div>
              {pages > 1 && (
                <div className="pager">
                  <button className="tab" onClick={() => setPage((n) => Math.max(0, n - 1))} disabled={page === 0}>
                    Précédentes
                  </button>
                  <span>
                    {page + 1} / {pages} · un clic ouvre le plat en grand
                  </span>
                  <button className="tab" onClick={() => setPage((n) => Math.min(pages - 1, n + 1))} disabled={page >= pages - 1}>
                    Suivantes
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
