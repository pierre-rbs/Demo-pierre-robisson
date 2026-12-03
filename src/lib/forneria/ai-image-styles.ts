/**
 * Forneria — registre des styles de visuels IA proposés pour les articles.
 * Métadonnées uniquement (client-safe) : les prompts eux-mêmes vivent côté
 * serveur dans `ai-image-prompt.ts`. Labels et descriptions sont déclinés par
 * sujet : le même style n'a pas le même rendu pour une pizza, un plat ou une
 * boisson (une bouteille est montrée de face, jamais de dessus). Ajouter un
 * style = une entrée ici + son builder de prompt.
 */
import { normalizeCuisine, type Cuisine } from "./cuisines";

export type AiImageStyleId = "top-down" | "side-bokeh";

/** Sujet du prompt, dérivé du type d'article ET de la cuisine
 * (`subjectForMenuType`) : le produit principal (type technique 'pizza')
 * route vers le sujet de son concept. */
export type AiImageSubject = "pizza" | "burger" | "tacos" | "bowl" | "asiatique" | "plat" | "boisson" | "supplement";

/**
 * Fond de référence global d'un style (table `platform_ai_background`) tel
 * qu'exposé au dashboard : URL publique + point focal par défaut (en %,
 * 50/50 = centre) copié sur l'article à chaque application d'une image IA.
 */
export type AiBackgroundConfig = { url: string; focusX: number; focusY: number };

/** Sujet du produit principal (type technique 'pizza') par cuisine. */
const MAIN_SUBJECT: Record<Cuisine, AiImageSubject> = {
  pizzeria: "pizza",
  burger: "burger",
  tacos: "tacos",
  asiatique: "asiatique",
  sain: "bowl",
};

/** Type d'article (`MenuType`) + cuisine → sujet de prompt. Sans cuisine
 * (appels historiques), le produit principal reste « pizza ». */
export function subjectForMenuType(type?: string | null, cuisine?: string | null): AiImageSubject {
  if (type === "boisson") return "boisson";
  if (type === "supplement") return "supplement";
  if (!type || type === "pizza") return MAIN_SUBJECT[normalizeCuisine(cuisine)];
  return "plat";
}

/**
 * Le style utilise-t-il le fond de référence global (`platform_ai_background`)
 * pour ce sujet ? Le « Fond clair » (top-down) des boissons et suppléments est
 * TOUJOURS un fond uni nu décrit par le prompt — jamais le décor de référence,
 * sinon le rendu dépend du fond lié en base (planche, cuisine…) et diverge
 * d'un environnement à l'autre. Le « Fond cuisine » (side-bokeh) garde le
 * décor de référence partout, comme les pizzas et les plats.
 */
export function styleUsesBackgroundRef(style: AiImageStyleId, subject: AiImageSubject): boolean {
  return !(style === "top-down" && (subject === "boisson" || subject === "supplement"));
}

export type AiImageStyleMeta = {
  id: AiImageStyleId;
  label: Record<AiImageSubject, string>;
  description: Record<AiImageSubject, string>;
  /** Image d'exemple du rendu (chemin public), affichée à la place de la description quand elle existe pour le sujet. */
  example: Partial<Record<AiImageSubject, string>>;
};

export const AI_IMAGE_STYLES: AiImageStyleMeta[] = [
  {
    id: "top-down",
    label: {
      pizza: "Vue de dessus",
      burger: "Vue de dessus",
      tacos: "Vue de dessus",
      bowl: "Vue de dessus",
      asiatique: "Vue de dessus",
      plat: "Vue de dessus",
      boisson: "Fond clair",
      supplement: "Fond clair",
    },
    description: {
      pizza: "Pizza vue du dessus sur pelle de pizzaiolo, fond clair, ingrédients bruts en arc.",
      burger: "Burger vu du dessus sur papier kraft, fond clair, garnitures bruts en arc.",
      tacos: "Tacos vus du dessus sur assiette en émail, fond clair, condiments en arc.",
      bowl: "Bowl vu du dessus, fond clair, ingrédients bruts en arc.",
      asiatique: "Plat vu du dessus dans son bol, fond clair, condiments en arc.",
      plat: "Plat vu du dessus sur planche en bois, fond clair, ingrédients bruts en arc.",
      boisson: "Bouteille ou canette de face sur fond uni clair, verre servi à droite, étiquette reproduite à l'identique.",
      supplement: "Ingrédient brut centré sur fond uni clair, sans accessoire.",
    },
    example: { pizza: "/ai-styles/pizza-top-down.jpg" },
  },
  {
    id: "side-bokeh",
    label: {
      pizza: "Vue de côté",
      burger: "Vue de côté",
      tacos: "Vue de côté",
      bowl: "Vue de côté",
      asiatique: "Vue de côté",
      plat: "Vue de côté",
      boisson: "Fond cuisine",
      supplement: "Fond cuisine",
    },
    description: {
      pizza: "Pizza vue de côté, arrière-plan clair et flou (bokeh), très appétissante.",
      burger: "Burger vu de côté, hauteur et couches en valeur, arrière-plan flou (bokeh).",
      tacos: "Tacos vus de trois quarts, garniture apparente, arrière-plan flou (bokeh).",
      bowl: "Bowl vu de côté en légère plongée, fraîcheur en valeur, arrière-plan flou (bokeh).",
      asiatique: "Plat vu de côté dans son bol, vapeur et brillance, arrière-plan flou (bokeh).",
      plat: "Plat vu de côté, arrière-plan clair et flou (bokeh), très appétissant.",
      boisson: "Bouteille ou canette de face sur marbre, verre servi à droite, cuisine claire et floue (bokeh) en arrière-plan.",
      supplement: "Ingrédient brut sur marbre, cuisine claire et floue (bokeh) en arrière-plan.",
    },
    example: { pizza: "/ai-styles/pizza-side-bokeh.jpg" },
  },
];

export function isAiImageStyle(id: string): id is AiImageStyleId {
  return AI_IMAGE_STYLES.some((s) => s.id === id);
}

export function aiImageStyleLabel(id: string, subject: AiImageSubject = "pizza"): string {
  return AI_IMAGE_STYLES.find((s) => s.id === id)?.label[subject] ?? id;
}

export function aiImageStyleDescription(id: string, subject: AiImageSubject = "pizza"): string {
  return AI_IMAGE_STYLES.find((s) => s.id === id)?.description[subject] ?? "";
}
