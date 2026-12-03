import "server-only";
import { styleUsesBackgroundRef, type AiImageStyleId, type AiImageSubject } from "./ai-image-styles";

/**
 * Forneria — prompts de normalisation culinaire d'une photo d'article, un par
 * style du registre (`ai-image-styles.ts`). Utilisés par l'édition d'image
 * OpenAI (`GPT_IMAGE_MODEL`, api-pricing.ts) à partir de la photo fournie par le pizzaiolo. La
 * photo reste la SEULE référence de ce qui est VISIBLE dans l'assiette
 * (quantités, répartition, cuisson) ; la liste d'ingrédients de la fiche est
 * injectée en plus pour lever les ambiguïtés d'identification — sans elle le
 * modèle « devine » les garnitures et les transforme (jambon blanc rendu en
 * jambon cru, ventricina en chorizo…), surtout pour les ingrédients bruts du
 * décor en vue de dessus.
 *
 * Trois sujets : les prompts « pizza » (affinés pour la forme et la croûte),
 * une déclinaison générique pour les autres articles servis (plat, entrée,
 * dessert), et une déclinaison « boisson » pour les produits embouteillés —
 * souvent des marques (Coca-Cola, San Pellegrino…) dont l'étiquette doit
 * être reproduite à l'identique, jamais redessinée. Pour une boisson, les
 * deux styles gardent leur décor respectif mais adoptent une vue de face
 * (une vue zénithale n'a pas de sens pour une bouteille). Le type
 * `AiImageSubject` vit dans `ai-image-styles.ts` (client-safe, partagé avec
 * les labels/descriptions de l'UI).
 *
 * Fond de référence : quand le super admin a lié une image de fond au style
 * (table `platform_ai_background`), elle est passée comme DEUXIÈME image à
 * `images.edit` et `hasBackgroundRef` remplace la section DÉCOR ET
 * COMPOSITION par un bloc « décor de référence » (reproduction à
 * l'identique) — même fond et même cadrage pour toutes les générations du
 * style. Sans fond, le décor reste décrit uniquement en texte, comme avant.
 */
export type AiImageItemContext = {
  name?: string | null;
  ingredients?: string | null;
};

export type AiImagePromptOptions = {
  /** true : une image de fond de référence est fournie en deuxième image. */
  hasBackgroundRef?: boolean;
};

export function buildAiImagePrompt(
  style: AiImageStyleId,
  subject: AiImageSubject = "pizza",
  item?: AiImageItemContext,
  opts?: AiImagePromptOptions,
): string {
  // Le « Fond clair » des boissons et suppléments ignore le fond de référence
  // même s'il est configuré (styleUsesBackgroundRef) : c'est TOUJOURS le fond
  // uni nu décrit par le prompt, pour un rendu identique partout.
  const bg = opts?.hasBackgroundRef === true && styleUsesBackgroundRef(style, subject);
  // Les boissons et suppléments n'ont pas de garnitures à identifier et leur
  // champ « ingrédients » contient souvent du hors-sujet visuel (« · 33cl »,
  // prix) : la règle de fidélité stricte suffit, on n'injecte rien.
  const ctx = subject === "boisson" || subject === "supplement" ? "" : buildItemContextBlock(item);
  switch (style) {
    case "top-down":
      if (subject === "boisson") return buildDrinkTopDownPrompt(bg);
      if (subject === "supplement") return buildSupplementTopDownPrompt();
      if (subject === "burger" || subject === "tacos" || subject === "bowl" || subject === "asiatique") {
        return buildMainProductTopDownPrompt(subject, ctx, bg);
      }
      return subject === "pizza" ? buildPizzaImagePrompt(ctx, bg) : buildDishTopDownPrompt(ctx, bg);
    case "side-bokeh":
      if (subject === "boisson") return buildDrinkSideBokehPrompt(bg);
      if (subject === "supplement") return buildSupplementSideBokehPrompt(bg);
      if (subject === "burger" || subject === "tacos" || subject === "bowl" || subject === "asiatique") {
        return buildMainProductSideBokehPrompt(subject, ctx, bg);
      }
      return subject === "pizza" ? buildSideBokehPrompt(ctx, bg) : buildDishSideBokehPrompt(ctx, bg);
  }
}

/**
 * Bloc « ingrédients de la fiche » inséré dans les prompts nourriture entre la
 * règle de fidélité et le décor. La liste sert uniquement à NOMMER ce que la
 * photo montre (jambon blanc ≠ jambon cru) et à choisir les bons ingrédients
 * bruts du décor — jamais à ajouter ce qui n'est pas visible sur la photo.
 * Vide si la fiche n'a pas d'ingrédients : les prompts restent valables seuls.
 */
function buildItemContextBlock(item?: AiImageItemContext): string {
  const ingredients = item?.ingredients?.trim();
  if (!ingredients) return "";
  const name = item?.name?.trim();
  return `
INGRÉDIENTS DE LA FICHE (pour identifier, jamais pour ajouter) :
- ${name ? `Cet article s'appelle « ${name} » et sa` : "Sa"} fiche indique la
  composition suivante : ${ingredients}.
- Sers-toi de cette liste UNIQUEMENT pour identifier correctement ce que tu
  vois sur la photo et le reproduire tel quel, sans le transformer en un
  ingrédient voisin : si la fiche dit « jambon blanc », la garniture est du
  jambon blanc — ne la change pas en jambon cru ; même exigence pour chaque
  fromage, charcuterie, légume ou herbe de la liste.
- Si le décor comporte des ingrédients bruts, ce sont ceux de cette liste
  (uniquement ceux réellement visibles sur la photo), fidèles à leur nature
  exacte.
- La photo reste la SEULE référence de ce qui est visible, des quantités,
  de la répartition et de la cuisson : un ingrédient de la liste absent ou
  invisible sur la photo ne doit PAS être ajouté.
`;
}

/**
 * Section substituée à DÉCOR ET COMPOSITION quand un fond de référence est
 * fourni : la deuxième image porte le décor, l'exigence « à l'identique »
 * porte l'uniformité du rendu (même fond, même cadrage pour tout le style).
 */
function backgroundRefBlock(placement: string, exception = ""): string {
  return `DÉCOR DE RÉFÉRENCE (identique pour toutes les générations) :
- La DEUXIÈME image fournie est le décor de référence : reproduis-le À
  L'IDENTIQUE — même surface, mêmes objets, mêmes couleurs, même
  perspective. Ne déplace, n'ajoute et ne retire AUCUN élément de ce
  décor.
${placement}
- Aucun accessoire ni élément de décor absent de la deuxième image ne
  doit apparaître${exception}.`;
}

/** Style « top-down » : vue zénithale, pelle de pizzaiolo, ingrédients en arc. */
export function buildPizzaImagePrompt(itemContext = "", backgroundRef = false): string {
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo de la pizza, la
DEUXIÈME est le décor de référence. Génère une photo culinaire appétissante
de cette même pizza dans ce décor, destinée au site d'une pizzeria.`
    : `À partir de la photo de pizza que je te fournis, génère une photo culinaire
appétissante de cette même pizza, destinée au site d'une pizzeria.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(`- Pose la pizza de la première image parfaitement centrée dans ce
  décor, à l'emplacement naturellement prévu pour elle (sur la pelle ou
  la planche si le décor en montre une, sinon au centre du plan de
  travail).`)
    : `DÉCOR ET COMPOSITION (identique pour toutes les pizzas) :
- La pizza entière est posée sur une pelle à pizza de pizzaiolo en bois
  clair (la pelle ronde et fine utilisée pour enfourner et sortir les
  pizzas du four), parfaitement centrée dans le cadre.
- Le manche de la pelle part vers le bas du cadre et est coupé par le
  bord de l'image : on n'en voit que le départ, jamais toute sa longueur.
- En haut du cadre, disposés en arc : les ingrédients bruts correspondant
  aux garnitures VISIBLES sur la pizza de la photo (par ex. tomates
  fraîches, boule de mozzarella — uniquement ceux réellement présents
  sur la pizza, aucun autre).
- Le reste de la surface est un plan de travail CLAIR et lumineux : bois
  très clair ou pierre claire (blanc cassé, beige), sobre. Aucune
  surface sombre dans l'image.
- Garde toujours cette même disposition : pizza au centre sur la pelle,
  ingrédients en haut, manche de la pelle vers le bas.`;
  const light = backgroundRef
    ? `- Reprends la lumière du décor de la deuxième image : la pizza est
  éclairée de façon parfaitement cohérente avec ce décor (direction,
  chaleur des tons, ombres).`
    : `- Lumière naturelle douce et diffuse venant du dessus, éclairage homogène,
  ombres légères. Image globalement CLAIRE et lumineuse (high-key),
  jamais sombre ni tamisée, ambiance chaleureuse.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- ${src} est la SEULE référence de ce qui se trouve sur la
  pizza. Reproduis exactement la pizza de la photo : mêmes garnitures,
  mêmes quantités, même répartition, même cuisson de la pâte et du
  fromage, mêmes imperfections naturelles.
- N'ajoute, ne retire et ne déplace aucun ingrédient SUR la pizza.
- INTERDIT d'ajouter des garnitures « décoratives » absentes de la photo :
  pas de roquette, burrata, basilic, herbes fraîches, tomates cerises,
  copeaux de parmesan, filet de crème, de sauce ou d'huile, graines ou
  fruits secs.
- Ce n'est PAS une pizza idéalisée ni une photo de banque d'images :
  c'est la pizza de la photo, remise en scène.
${itemContext}
${decor}

CADRAGE ET VUE (identique pour toutes les pizzas) :
- Vue strictement de dessus (vue zénithale, à 90° à la verticale).
- Pizza centrée, occupant environ 65 % du cadre.
- La pizza doit TOUJOURS être visible en entier : entière (aucune part
  manquante, découpée ou soulevée) et aucun bord de la pizza coupé par
  le cadre.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie culinaire réaliste, haute résolution, nette et détaillée.
- Couleurs naturelles et appétissantes, sans sursaturation.

À EXCLURE :
- Aucun ustensile ni couvert : pas de couteau, roulette à pizza,
  fourchette ou cuillère.
- Aucune main, assiette, serviette, texte, logo ni filigrane.
- Aucune part découpée ou soulevée : la pizza est entière.
- Aucun ingrédient sur la pizza qui ne figure pas dans la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ta pizza à ${srcLower} —
mêmes garnitures aux mêmes endroits, aucune garniture en plus (même pas pour
« faire joli »), aucune en moins. Si un élément n'est pas visible sur la
photo, il ne doit pas exister dans l'image.`;
}

/**
 * Style « side-bokeh » : vue de côté, fond de cuisine clair très flou.
 * Pas d'injection d'ingrédients : la photo est la SEULE référence de ce qui
 * se trouve sur la pizza, reprise telle quelle sous un autre angle.
 */
export function buildSideBokehPrompt(itemContext = "", backgroundRef = false): string {
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo de la pizza, la
DEUXIÈME est le décor de référence. Montre CETTE MÊME PIZZA sous un autre
angle (vue de côté), posée dans le décor de la deuxième image, pour le site
d'une pizzeria.`
    : `À partir de la photo de pizza que je te fournis, montre CETTE MÊME PIZZA sous un
autre angle (vue de côté) et dans un autre décor, pour le site d'une pizzeria.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(`- Pose la pizza entière dans l'assiette ou sur le support que montre le
  décor de référence, sans modifier ce support.`)
    : `DÉCOR ET COMPOSITION (identique pour toutes les pizzas) :
- La pizza entière est posée sur une assiette ronde en céramique blanche
  mate, elle-même posée sur un plan de travail en marbre blanc aux fines
  veines gris clair.
- Arrière-plan : l'intérieur d'une cuisine lumineuse, volontairement très
  flou (fort bokeh) — tons clairs et chauds : blanc cassé, beige, crème,
  quelques touches dorées ; de doux ronds de lumière (bokeh circulaire)
  dans le flou. Aucun élément net, reconnaissable ou distrayant en
  arrière-plan.
- Aucun accessoire net autour de l'assiette : pas d'ustensile, de verre,
  de bouteille ni de serviette.`;
  const light = backgroundRef
    ? `- Reprends la lumière et le flou d'arrière-plan (bokeh) du décor de la
  deuxième image : la pizza est éclairée de façon parfaitement cohérente
  avec ce décor (direction, chaleur des tons, reflets sur le fromage).`
    : `- Lumière naturelle chaude et douce venant d'une grande fenêtre sur le
  côté, avec un très léger contre-jour qui fait briller le fromage fondu
  et souligne le relief de la croûte.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- Tu changes UNIQUEMENT le point de vue et le décor. La pizza elle-même
  reste strictement identique à la photo : mêmes garnitures, mêmes
  quantités, même répartition, même cuisson de la pâte et du fromage,
  mêmes imperfections naturelles.
- ${src} est la SEULE référence de ce qui se trouve sur la
  pizza. Tout élément visible sur la pizza de la photo doit se retrouver
  dans l'image ; rien de ce qui n'y est pas ne doit apparaître.
- INTERDIT d'ajouter des garnitures « décoratives » absentes de la photo :
  pas de roquette, burrata, basilic, herbes fraîches, tomates cerises,
  copeaux de parmesan, filet de crème, de sauce ou d'huile, graines ou
  fruits secs.
- N'ajoute, ne retire et ne déplace aucun ingrédient SUR la pizza.
- Ce n'est PAS une pizza idéalisée ni une photo de banque d'images :
  c'est la pizza de la photo, vue de côté.
${itemContext}
${decor}

CADRAGE ET VUE (identique pour toutes les pizzas) :
- Vue de côté en légère plongée (caméra basse, environ 20° au-dessus de
  l'horizontale, léger trois-quarts), au niveau de la table, qui met en
  valeur l'épaisseur de la croûte, le moelleux de la pâte et le relief
  des garnitures.
- La pizza entière, assiette comprise, est parfaitement centrée dans le
  cadre, horizontalement ET verticalement.
- La pizza occupe environ 55 % de la largeur du cadre ; laisse une large
  respiration tout autour : au moins 25 % de marge entre l'ensemble
  pizza + assiette et chaque bord du cadre (haut et bas compris).
- Aucun bord de la pizza ni de l'assiette n'est coupé par le cadre —
  l'ensemble doit rester entièrement visible même si l'image est ensuite
  recadrée en bande horizontale centrée.
- Profondeur de champ très courte : le bord avant de la pizza est
  parfaitement net, l'arrière de la pizza légèrement adouci,
  l'arrière-plan totalement flou.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie culinaire réaliste, haute résolution, nette et détaillée
  sur la pizza, rendu très appétissant.
- Couleurs naturelles, chaleureuses et appétissantes, sans sursaturation.

À EXCLURE :
- Aucune main, couvert, ustensile, texte, logo ni filigrane.
- Aucune part découpée ou soulevée : la pizza est entière.
- Aucun ingrédient sur la pizza qui ne figure pas dans la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ta pizza à ${srcLower} —
mêmes garnitures aux mêmes endroits, aucune garniture en plus (même pas pour
« faire joli »), aucune en moins. Si un élément n'est pas visible sur la
photo, il ne doit pas exister dans l'image.`;
}

/**
 * Déclinaison générique du style « top-down » pour un article qui n'est pas
 * une pizza (burger, pâtes, entrée, dessert, boisson…). Même décor et même
 * discipline de fidélité, sans le vocabulaire pizza (croûte, roulette…).
 */
export function buildDishTopDownPrompt(itemContext = "", backgroundRef = false): string {
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo du plat, la
DEUXIÈME est le décor de référence. Génère une photo culinaire appétissante
de ce même plat dans ce décor, destinée au site d'un restaurant.`
    : `À partir de la photo du plat que je te fournis, génère une photo culinaire
appétissante de ce même plat, destinée au site d'un restaurant.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(`- Pose le plat de la première image parfaitement centré dans ce décor
  (dans son contenant d'origine — assiette, bol, verre — si la photo en
  montre un), à l'emplacement naturellement prévu pour lui.`)
    : `DÉCOR ET COMPOSITION (identique pour tous les plats) :
- Le plat entier est posé sur une planche à découper en bois clair (ou,
  si la photo le montre dans un contenant — assiette, bol, verre —, ce
  même contenant posé sur la planche), parfaitement centré dans le cadre.
- En haut du cadre, disposés en arc : les ingrédients bruts correspondant
  aux éléments VISIBLES du plat de la photo (uniquement ceux réellement
  présents, aucun autre).
- Le reste de la surface est un plan de travail CLAIR et lumineux : bois
  très clair ou pierre claire (blanc cassé, beige), sobre. Aucune
  surface sombre dans l'image.
- Garde toujours cette même disposition : plat au centre, ingrédients
  en haut.`;
  const light = backgroundRef
    ? `- Reprends la lumière du décor de la deuxième image : le plat est
  éclairé de façon parfaitement cohérente avec ce décor (direction,
  chaleur des tons, ombres).`
    : `- Lumière naturelle douce et diffuse venant du dessus, éclairage homogène,
  ombres légères. Image globalement CLAIRE et lumineuse (high-key),
  jamais sombre ni tamisée, ambiance chaleureuse.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- ${src} est la SEULE référence de ce qui compose le plat.
  Reproduis exactement le plat de la photo : mêmes ingrédients, mêmes
  quantités, même disposition, même cuisson, mêmes imperfections
  naturelles.
- N'ajoute, ne retire et ne déplace aucun élément DU plat.
- INTERDIT d'ajouter des touches « décoratives » absentes de la photo :
  pas de salade, herbes fraîches, tomates cerises, copeaux de parmesan,
  filet de crème, de sauce ou d'huile, graines ou fruits secs.
- Ce n'est PAS un plat idéalisé ni une photo de banque d'images :
  c'est le plat de la photo, remis en scène.
${itemContext}
${decor}

CADRAGE ET VUE (identique pour tous les plats) :
- Vue strictement de dessus (vue zénithale, à 90° à la verticale).
- Plat centré, occupant environ 65 % du cadre.
- Le plat doit TOUJOURS être visible en entier : servi complet (aucune
  portion manquante, découpée ou soulevée) et aucun bord du plat ni de
  son contenant coupé par le cadre.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie culinaire réaliste, haute résolution, nette et détaillée.
- Couleurs naturelles et appétissantes, sans sursaturation.

À EXCLURE :
- Aucun ustensile ni couvert : pas de couteau, fourchette ou cuillère.
- Aucune main, serviette, texte, logo ni filigrane.
- Aucune portion découpée ou soulevée : le plat est entier, tel que servi.
- Aucun élément dans le plat qui ne figure pas dans la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ton plat à ${srcLower} —
mêmes éléments aux mêmes endroits, aucun ajout (même pas pour « faire
joli »), aucun manque. Si un élément n'est pas visible sur la photo, il ne
doit pas exister dans l'image.`;
}

/**
 * Déclinaison générique du style « side-bokeh » pour un article qui n'est pas
 * une pizza : vue de côté, fond de cuisine clair très flou.
 */
export function buildDishSideBokehPrompt(itemContext = "", backgroundRef = false): string {
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo du plat, la
DEUXIÈME est le décor de référence. Montre CE MÊME PLAT sous un autre angle
(vue de côté), posé dans le décor de la deuxième image, pour le site d'un
restaurant.`
    : `À partir de la photo du plat que je te fournis, montre CE MÊME PLAT sous un
autre angle (vue de côté) et dans un autre décor, pour le site d'un restaurant.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(`- Pose le plat entier dans l'assiette ou sur le support que montre le
  décor de référence (ou dans son contenant d'origine — bol, verre — si
  la photo en montre un), sans modifier ce support.`)
    : `DÉCOR ET COMPOSITION (identique pour tous les plats) :
- Le plat entier est posé sur une assiette ronde en céramique blanche
  mate (ou dans son contenant d'origine si la photo en montre un — bol,
  verre…), sur un plan de travail en marbre blanc aux fines veines gris
  clair.
- Arrière-plan : l'intérieur d'une cuisine lumineuse, volontairement très
  flou (fort bokeh) — tons clairs et chauds : blanc cassé, beige, crème,
  quelques touches dorées ; de doux ronds de lumière (bokeh circulaire)
  dans le flou. Aucun élément net, reconnaissable ou distrayant en
  arrière-plan.
- Aucun accessoire net autour de l'assiette : pas d'ustensile, de verre,
  de bouteille ni de serviette.`;
  const light = backgroundRef
    ? `- Reprends la lumière et le flou d'arrière-plan (bokeh) du décor de la
  deuxième image : le plat est éclairé de façon parfaitement cohérente
  avec ce décor (direction, chaleur des tons, reflets).`
    : `- Lumière naturelle chaude et douce venant d'une grande fenêtre sur le
  côté, avec un très léger contre-jour qui souligne le relief et les
  textures du plat.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- Tu changes UNIQUEMENT le point de vue et le décor. Le plat lui-même
  reste strictement identique à la photo : mêmes ingrédients, mêmes
  quantités, même disposition, même cuisson, mêmes imperfections
  naturelles.
- ${src} est la SEULE référence de ce qui compose le plat.
  Tout élément visible sur la photo doit se retrouver dans l'image ;
  rien de ce qui n'y est pas ne doit apparaître.
- INTERDIT d'ajouter des touches « décoratives » absentes de la photo :
  pas de salade, herbes fraîches, tomates cerises, copeaux de parmesan,
  filet de crème, de sauce ou d'huile, graines ou fruits secs.
- N'ajoute, ne retire et ne déplace aucun élément DU plat.
- Ce n'est PAS un plat idéalisé ni une photo de banque d'images :
  c'est le plat de la photo, vu de côté.
${itemContext}
${decor}

CADRAGE ET VUE (identique pour tous les plats) :
- Vue de côté en légère plongée (caméra basse, environ 20° au-dessus de
  l'horizontale, léger trois-quarts), au niveau de la table, qui met en
  valeur la hauteur et le relief du plat.
- Le plat entier, contenant compris, est parfaitement centré dans le
  cadre, horizontalement ET verticalement.
- Le plat occupe environ 55 % de la largeur du cadre ; laisse une large
  respiration tout autour : au moins 25 % de marge entre l'ensemble
  plat + contenant et chaque bord du cadre (haut et bas compris).
- Aucun bord du plat ni du contenant n'est coupé par le cadre —
  l'ensemble doit rester entièrement visible même si l'image est ensuite
  recadrée en bande horizontale centrée.
- Profondeur de champ très courte : l'avant du plat est parfaitement
  net, l'arrière légèrement adouci, l'arrière-plan totalement flou.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie culinaire réaliste, haute résolution, nette et détaillée
  sur le plat, rendu très appétissant.
- Couleurs naturelles, chaleureuses et appétissantes, sans sursaturation.

À EXCLURE :
- Aucune main, couvert, ustensile, texte, logo ni filigrane.
- Aucune portion découpée ou soulevée : le plat est entier, tel que servi.
- Aucun élément dans le plat qui ne figure pas dans la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ton plat à ${srcLower} —
mêmes éléments aux mêmes endroits, aucun ajout (même pas pour « faire
joli »), aucun manque. Si un élément n'est pas visible sur la photo, il ne
doit pas exister dans l'image.`;
}

/**
 * Déclinaison « boisson » du style « top-down » : même décor clair que les
 * autres articles, mais vue de face (une bouteille vue de dessus n'a pas de
 * sens). Produits souvent de marque : l'étiquette est reproduite à
 * l'identique, jamais réinterprétée.
 */
export function buildDrinkTopDownPrompt(backgroundRef = false): string {
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo de la boisson, la
DEUXIÈME est le décor de référence. Génère une photo culinaire soignée de ce
même produit dans ce décor, destinée au site d'un restaurant.`
    : `À partir de la photo de boisson que je te fournis, génère une photo
culinaire soignée de ce même produit, destinée au site d'un restaurant.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(
        `- Pose le produit debout, parfaitement vertical, dans le décor de
  référence, légèrement à gauche du centre du cadre.
- À droite du produit, légèrement en retrait : un verre simple et élégant
  adapté à la boisson, rempli de cette même boisson (même couleur, même
  aspect que le contenu du produit), sans glaçons, paille ni décoration.
  Le verre est plus bas que le produit : le produit reste le sujet
  principal.`,
        " (à la seule exception du verre servi décrit ci-dessus)",
      )
    : `DÉCOR ET COMPOSITION (identique pour toutes les boissons) :
- Le produit est posé debout, parfaitement vertical, légèrement à gauche
  du centre du cadre, sur un plan de travail CLAIR et lumineux : bois
  très clair ou pierre claire (blanc cassé, beige), sobre.
- À droite du produit, légèrement en retrait : un verre simple et élégant
  adapté à la boisson, rempli de cette même boisson (même couleur, même
  aspect que le contenu du produit), sans glaçons, paille ni décoration.
  Le verre est plus bas que le produit : le produit reste le sujet
  principal.
- Aucun autre objet ni accessoire.
- Arrière-plan : un fond uni clair et doux (blanc cassé, beige). Aucune
  surface sombre dans l'image.`;
  const light = backgroundRef
    ? `- Reprends la lumière du décor de la deuxième image : produit et verre
  éclairés de façon parfaitement cohérente avec ce décor (direction,
  chaleur des tons, ombre portée légère au pied du produit).`
    : `- Lumière naturelle douce et diffuse, éclairage homogène, ombre portée
  légère au pied du produit. Image globalement CLAIRE et lumineuse
  (high-key), jamais sombre ni tamisée.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- ${src} est la SEULE référence du produit. Reproduis le
  contenant à l'identique : même bouteille, canette ou verre, même forme,
  même couleur, même niveau de remplissage.
- L'ÉTIQUETTE, LE LOGO ET TOUS LES TEXTES doivent être reproduits
  EXACTEMENT comme sur la photo : même typographie, mêmes mots, mêmes
  couleurs, sans aucune déformation, invention ni approximation. Un logo
  de marque doit rester parfaitement fidèle et lisible.
- Sur le produit lui-même, n'ajoute rien : pas de glaçons, rondelle de
  citron, paille, condensation ou éclaboussure absents de la photo. La
  seule addition autorisée est le verre servi décrit plus bas.
- Ce n'est PAS un produit idéalisé ni une photo de banque d'images :
  c'est le produit de la photo, remis en scène.

${decor}

CADRAGE ET VUE (identique pour toutes les boissons) :
- Vue de face, à hauteur du produit, avec une très légère plongée
  (environ 10°).
- Le produit occupe environ 60 % de la hauteur du cadre ; l'ensemble
  produit + verre est visuellement centré, avec une marge confortable
  tout autour ; rien n'est coupé par le cadre.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie de produit réaliste, haute résolution, nette et détaillée,
  reflets naturels sur le verre ou le métal.
- Couleurs naturelles, sans sursaturation.

À EXCLURE :
- Aucun ustensile, couvert, serviette ou aliment ; aucun autre verre que
  celui décrit dans le décor.
- Aucune main, texte ajouté, logo ajouté ni filigrane.

VÉRIFICATION FINALE avant de générer : compare ton produit à ${srcLower}
— même contenant, étiquette identique lettre par lettre, logo
parfaitement fidèle. Si un détail de l'étiquette n'est pas lisible sur la
photo, reste le plus proche possible de ce qui est visible sans rien
inventer.`;
}

/**
 * Déclinaison « boisson » du style « side-bokeh » : même décor marbre +
 * cuisine floue que les autres articles, produit debout vu de face.
 */
export function buildDrinkSideBokehPrompt(backgroundRef = false): string {
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo de la boisson, la
DEUXIÈME est le décor de référence. Montre CE MÊME PRODUIT dans le décor de
la deuxième image, pour le site d'un restaurant.`
    : `À partir de la photo de boisson que je te fournis, montre CE MÊME PRODUIT
dans un autre décor, pour le site d'un restaurant.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(
        `- Pose le produit debout, parfaitement vertical, dans le décor de
  référence, légèrement à gauche du centre du cadre.
- À droite du produit, légèrement en retrait : un verre simple et élégant
  adapté à la boisson, rempli de cette même boisson (même couleur, même
  aspect que le contenu du produit), sans glaçons, paille ni décoration.
  Le verre est plus bas que le produit : le produit reste le sujet
  principal.`,
        " (à la seule exception du verre servi décrit ci-dessus)",
      )
    : `DÉCOR ET COMPOSITION (identique pour toutes les boissons) :
- Le produit est posé debout, parfaitement vertical, légèrement à gauche
  du centre du cadre, sur un plan de travail en marbre blanc aux fines
  veines gris clair.
- À droite du produit, légèrement en retrait : un verre simple et élégant
  adapté à la boisson, rempli de cette même boisson (même couleur, même
  aspect que le contenu du produit), sans glaçons, paille ni décoration.
  Le verre est plus bas que le produit : le produit reste le sujet
  principal.
- Arrière-plan : l'intérieur d'une cuisine lumineuse, volontairement très
  flou (fort bokeh) — tons clairs et chauds : blanc cassé, beige, crème,
  quelques touches dorées ; de doux ronds de lumière (bokeh circulaire)
  dans le flou. Aucun élément net, reconnaissable ou distrayant en
  arrière-plan.
- Aucun autre accessoire autour du produit : pas de bouteille
  supplémentaire, ustensile ni serviette.`;
  const light = backgroundRef
    ? `- Reprends la lumière et le flou d'arrière-plan (bokeh) du décor de la
  deuxième image : produit et verre éclairés de façon parfaitement
  cohérente avec ce décor (direction, chaleur des tons, reflets sur le
  contenant).`
    : `- Lumière naturelle chaude et douce venant d'une grande fenêtre sur le
  côté, avec un léger reflet qui souligne la matière du contenant (verre,
  métal). Image claire et lumineuse, jamais sombre.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- Tu changes UNIQUEMENT le décor. Le produit lui-même reste strictement
  identique à la photo : même bouteille, canette ou verre, même forme,
  même couleur, même niveau de remplissage.
- ${src} est la SEULE référence du produit.
- L'ÉTIQUETTE, LE LOGO ET TOUS LES TEXTES doivent être reproduits
  EXACTEMENT comme sur la photo : même typographie, mêmes mots, mêmes
  couleurs, sans aucune déformation, invention ni approximation. Un logo
  de marque doit rester parfaitement fidèle et lisible.
- Sur le produit lui-même, n'ajoute rien : pas de glaçons, rondelle de
  citron, paille, condensation ou éclaboussure absents de la photo. La
  seule addition autorisée est le verre servi décrit plus bas.
- Ce n'est PAS un produit idéalisé ni une photo de banque d'images :
  c'est le produit de la photo, remis en scène.

${decor}

CADRAGE ET VUE (identique pour toutes les boissons) :
- Vue de face, à hauteur du produit, avec une très légère plongée
  (environ 10°).
- Le produit occupe environ 60 % de la hauteur du cadre ; l'ensemble
  produit + verre est visuellement centré, avec une marge confortable
  tout autour ; rien n'est coupé par le cadre.
- Profondeur de champ courte : le produit et le verre sont parfaitement
  nets, l'arrière-plan totalement flou.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie de produit réaliste, haute résolution, nette et détaillée.
- Couleurs naturelles, chaleureuses, sans sursaturation.

À EXCLURE :
- Aucun ustensile, couvert, serviette ou aliment ; aucun autre verre que
  celui décrit dans le décor.
- Aucune main, texte ajouté, logo ajouté ni filigrane.

VÉRIFICATION FINALE avant de générer : compare ton produit à ${srcLower}
— même contenant, étiquette identique lettre par lettre, logo
parfaitement fidèle. Si un détail de l'étiquette n'est pas lisible sur la
photo, reste le plus proche possible de ce qui est visible sans rien
inventer.`;
}

/**
 * Déclinaison « supplément » du style « top-down » : l'ingrédient brut
 * (burrata, œuf, jambon…) centré sur fond uni clair, sans accessoire —
 * vignette du sélecteur de suppléments du panier. JAMAIS de fond de
 * référence (styleUsesBackgroundRef), comme le « Fond clair » des boissons :
 * rendu identique quel que soit l'environnement.
 */
export function buildSupplementTopDownPrompt(): string {
  return `À partir de la photo d'ingrédient que je te fournis, génère une photo
culinaire soignée de ce même ingrédient, destinée au site d'un restaurant
(vignette d'un supplément à ajouter sur un plat).

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- La photo fournie est la SEULE référence de l'ingrédient. Reproduis-le
  strictement à l'identique : même produit, même quantité, même aspect,
  même découpe, mêmes imperfections naturelles.
- N'ajoute AUCUN autre aliment ni élément « décoratif » : pas d'herbes
  fraîches, filet d'huile, fleur de sel, légumes ou fruits absents de la
  photo.
- Ce n'est PAS un ingrédient idéalisé ni une photo de banque d'images :
  c'est l'ingrédient de la photo, remis en scène.

DÉCOR ET COMPOSITION (identique pour tous les suppléments) :
- L'ingrédient est posé au centre du cadre, seul, à même un plan de
  travail CLAIR et lumineux : bois très clair ou pierre claire (blanc
  cassé, beige), sobre. S'il ne tient pas seul (produit crémeux, liquide),
  une petite coupelle simple en céramique blanche est autorisée.
- Aucun autre objet ni accessoire.
- Arrière-plan : un fond uni clair et doux (blanc cassé, beige). Aucune
  surface sombre dans l'image.

CADRAGE ET VUE (identique pour tous les suppléments) :
- Vue en plongée douce (environ 30° au-dessus de l'horizontale), qui met
  en valeur le volume et la texture de l'ingrédient.
- L'ingrédient est parfaitement centré et occupe environ 50 % de la
  largeur du cadre ; large respiration tout autour, rien n'est coupé.
- Format carré 1:1.

LUMIÈRE ET STYLE :
- Lumière naturelle douce et diffuse, éclairage homogène, ombre portée
  légère. Image globalement CLAIRE et lumineuse (high-key), jamais sombre.
- Photographie culinaire réaliste, haute résolution, nette et détaillée,
  texture de l'ingrédient très lisible et appétissante.
- Couleurs naturelles, sans sursaturation.

À EXCLURE :
- Aucune main, couvert, ustensile, texte, logo ni filigrane.
- Aucun aliment ou accessoire absent de la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ton ingrédient à la photo
fournie — même produit, même quantité, aucun ajout (même pas pour « faire
joli »), aucun manque.`;
}

/**
 * Déclinaison « supplément » du style « side-bokeh » : l'ingrédient brut sur
 * marbre, cuisine claire et floue en arrière-plan — même décor que les
 * autres articles pour une carte cohérente.
 */
export function buildSupplementSideBokehPrompt(backgroundRef = false): string {
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo de l'ingrédient, la
DEUXIÈME est le décor de référence. Montre CE MÊME INGRÉDIENT dans le décor
de la deuxième image, pour le site d'un restaurant (vignette d'un supplément
à ajouter sur un plat).`
    : `À partir de la photo d'ingrédient que je te fournis, montre CE MÊME
INGRÉDIENT dans un autre décor, pour le site d'un restaurant (vignette d'un
supplément à ajouter sur un plat).`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(`- Pose l'ingrédient seul, parfaitement centré dans ce décor. S'il ne
  tient pas seul (produit crémeux, liquide), une petite coupelle simple en
  céramique blanche est autorisée.`)
    : `DÉCOR ET COMPOSITION (identique pour tous les suppléments) :
- L'ingrédient est posé seul, parfaitement centré, sur un plan de travail
  en marbre blanc aux fines veines gris clair. S'il ne tient pas seul
  (produit crémeux, liquide), une petite coupelle simple en céramique
  blanche est autorisée.
- Arrière-plan : l'intérieur d'une cuisine lumineuse, volontairement très
  flou (fort bokeh) — tons clairs et chauds : blanc cassé, beige, crème,
  quelques touches dorées ; de doux ronds de lumière (bokeh circulaire)
  dans le flou. Aucun élément net, reconnaissable ou distrayant en
  arrière-plan.
- Aucun autre accessoire autour de l'ingrédient : pas d'ustensile, de
  verre ni de serviette.`;
  const light = backgroundRef
    ? `- Reprends la lumière et le flou d'arrière-plan (bokeh) du décor de la
  deuxième image : l'ingrédient est éclairé de façon parfaitement
  cohérente avec ce décor (direction, chaleur des tons, reflets).`
    : `- Lumière naturelle chaude et douce venant d'une grande fenêtre sur le
  côté, avec un très léger contre-jour qui souligne le relief et la
  texture de l'ingrédient.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- Tu changes UNIQUEMENT le décor. L'ingrédient lui-même reste strictement
  identique à la photo : même produit, même quantité, même aspect, même
  découpe, mêmes imperfections naturelles.
- ${src} est la SEULE référence de l'ingrédient.
- N'ajoute AUCUN autre aliment ni élément « décoratif » : pas d'herbes
  fraîches, filet d'huile, fleur de sel, légumes ou fruits absents de la
  photo.
- Ce n'est PAS un ingrédient idéalisé ni une photo de banque d'images :
  c'est l'ingrédient de la photo, remis en scène.

${decor}

CADRAGE ET VUE (identique pour tous les suppléments) :
- Vue en plongée douce (environ 30° au-dessus de l'horizontale), qui met
  en valeur le volume et la texture de l'ingrédient.
- L'ingrédient est parfaitement centré et occupe environ 50 % de la
  largeur du cadre ; large respiration tout autour, rien n'est coupé.
- Profondeur de champ courte : l'ingrédient est parfaitement net,
  l'arrière-plan totalement flou.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie culinaire réaliste, haute résolution, nette et détaillée,
  texture de l'ingrédient très lisible et appétissante.
- Couleurs naturelles, chaleureuses, sans sursaturation.

À EXCLURE :
- Aucune main, couvert, ustensile, texte, logo ni filigrane.
- Aucun aliment ou accessoire absent de la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ton ingrédient à ${srcLower}
— même produit, même quantité, aucun ajout (même pas pour « faire joli »),
aucun manque.`;
}

/* ------------------------------------------------------------------------- */
/* Produits principaux des autres cuisines (burger, tacos, bowl, asiatique)  */
/* ------------------------------------------------------------------------- */

/**
 * Spécificités visuelles du produit principal de chaque cuisine : les deux
 * builders génériques ci-dessous portent la structure commune (fidélité
 * stricte à la photo, décor par style, cadrage carré), le spec porte ce qui
 * distingue un burger d'un bowl — support, angle, mise en valeur, interdits.
 */
type MainSubjectSpec = {
  /** « le burger », « les tacos »… (avec article, singulier d'usage) */
  name: string;
  /** Reprise sans article pour les titres de sections (« tous les burgers »). */
  plural: string;
  /** Support du décor top-down décrit en texte (sans fond de référence). */
  topDownSupport: string;
  /** Consignes de vue/cadrage du style side-bokeh, propres au produit. */
  sideView: string;
  /** Interdits spécifiques (en plus des interdits communs). */
  extraExclusions: string;
};

const MAIN_SPECS: Record<"burger" | "tacos" | "bowl" | "asiatique", MainSubjectSpec> = {
  burger: {
    name: "le burger",
    plural: "les burgers",
    topDownSupport:
      "une feuille de papier kraft légèrement froissée posée sur un plan de travail clair (bois très clair ou pierre claire)",
    sideView: `- Vue de côté à hauteur du produit (caméra basse, environ 10° au-dessus
  de l'horizontale), qui met en valeur la HAUTEUR du burger et ses
  couches : pain, garnitures, fromage éventuellement fondant — exactement
  celles de la photo.
- Le burger est parfaitement monté et droit, sans être écrasé ni penché
  davantage que sur la photo.`,
    extraExclusions: `- Aucune pique ni brochette plantée dans le pain si la photo n'en montre pas.
- Aucune frite ni accompagnement absents de la photo.`,
  },
  tacos: {
    name: "les tacos",
    plural: "les tacos",
    topDownSupport:
      "une assiette en émail clair ou une planche claire posée sur un plan de travail clair (bois très clair ou pierre claire)",
    sideView: `- Vue de trois quarts en très légère plongée (environ 20°), qui montre
  la garniture à l'ouverture de la tortilla — exactement celle de la
  photo, ni plus garnie ni moins.
- Respecte le nombre de pièces et le pliage de la photo : ne referme,
  ne coupe et n'ouvre rien différemment.`,
    extraExclusions: `- Aucun quartier de citron vert, coriandre ou salsa absents de la photo.
- Aucune pièce supplémentaire « pour remplir le cadre ».`,
  },
  bowl: {
    name: "le bowl",
    plural: "les bowls",
    topDownSupport:
      "son bol d'origine posé sur un plan de travail clair (bois très clair ou pierre claire), un torchon en lin clair plié à peine visible sur un bord",
    sideView: `- Vue en plongée douce (environ 30° au-dessus de l'horizontale), qui
  montre les sections d'ingrédients rangées dans le bol — exactement
  celles de la photo, aux mêmes emplacements.
- La fraîcheur prime : textures nettes, couleurs naturelles, aucun
  aliment luisant de sauce si la photo ne le montre pas.`,
    extraExclusions: `- Aucune graine, herbe, fleur comestible ou filet de sauce absents de la photo.
- Aucun couvert planté dans le bol.`,
  },
  asiatique: {
    name: "le plat",
    plural: "les plats",
    topDownSupport:
      "son bol ou son assiette d'origine posé sur un plan de travail clair (bois très clair ou pierre claire)",
    sideView: `- Vue de côté en légère plongée (environ 25°), au niveau du bol, qui met
  en valeur le relief du plat et la brillance naturelle des sauces —
  celles de la photo uniquement.
- Un très léger voile de vapeur est autorisé UNIQUEMENT si le plat de la
  photo est manifestement servi chaud (bouillon, wok) — subtil, jamais
  théâtral.`,
    extraExclusions: `- Aucune baguette, cuillère ni condiment (sauce soja, gingembre…) absents de la photo.
- Aucun bol ou accompagnement supplémentaire.`,
  },
};

/** Style « top-down » du produit principal d'une cuisine non-pizza. */
export function buildMainProductTopDownPrompt(
  subject: "burger" | "tacos" | "bowl" | "asiatique",
  itemContext = "",
  backgroundRef = false,
): string {
  const spec = MAIN_SPECS[subject];
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo du produit, la
DEUXIÈME est le décor de référence. Génère une photo culinaire appétissante
de ce même produit dans ce décor, destinée au site d'un restaurant.`
    : `À partir de la photo que je te fournis, génère une photo culinaire
appétissante de ce même produit, destinée au site d'un restaurant.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(`- Pose ${spec.name} de la première image parfaitement centré dans ce
  décor (dans son contenant d'origine si la photo en montre un), à
  l'emplacement naturellement prévu pour lui.`)
    : `DÉCOR ET COMPOSITION (identique pour ${spec.plural}) :
- Le produit entier est posé sur ${spec.topDownSupport},
  parfaitement centré dans le cadre.
- En haut du cadre, disposés en arc : les ingrédients bruts correspondant
  aux éléments VISIBLES du produit de la photo (uniquement ceux réellement
  présents, aucun autre).
- Le reste de la surface reste clair et sobre. Aucune surface sombre
  dans l'image.`;
  const light = backgroundRef
    ? `- Reprends la lumière du décor de la deuxième image : le produit est
  éclairé de façon parfaitement cohérente avec ce décor (direction,
  chaleur des tons, ombres).`
    : `- Lumière naturelle douce et diffuse venant du dessus, éclairage homogène,
  ombres légères. Image globalement CLAIRE et lumineuse (high-key),
  jamais sombre ni tamisée, ambiance chaleureuse.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- ${src} est la SEULE référence de ce qui compose le produit.
  Reproduis exactement ${spec.name} de la photo : mêmes ingrédients, mêmes
  quantités, même disposition, même cuisson, mêmes imperfections
  naturelles.
- N'ajoute, ne retire et ne déplace aucun élément DU produit.
- INTERDIT d'ajouter des touches « décoratives » absentes de la photo :
  pas de salade, herbes fraîches, graines, filet de sauce ou d'huile.
- Ce n'est PAS un produit idéalisé ni une photo de banque d'images :
  c'est ${spec.name} de la photo, remis en scène.
${itemContext}
${decor}

CADRAGE ET VUE (identique pour ${spec.plural}) :
- Vue strictement de dessus (vue zénithale, à 90° à la verticale).
- Produit centré, occupant environ 65 % du cadre.
- Le produit doit TOUJOURS être visible en entier : servi complet (aucune
  portion manquante, découpée ou soulevée) et aucun bord du produit ni de
  son contenant coupé par le cadre.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie culinaire réaliste, haute résolution, nette et détaillée.
- Couleurs naturelles et appétissantes, sans sursaturation.

À EXCLURE :
- Aucun ustensile ni couvert : pas de couteau, fourchette ou cuillère.
- Aucune main, serviette, texte, logo ni filigrane.
${spec.extraExclusions}
- Aucun élément dans le produit qui ne figure pas dans la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ton produit à ${srcLower} —
mêmes éléments aux mêmes endroits, aucun ajout (même pas pour « faire
joli »), aucun manque. Si un élément n'est pas visible sur la photo, il ne
doit pas exister dans l'image.`;
}

/** Style « side-bokeh » du produit principal d'une cuisine non-pizza. */
export function buildMainProductSideBokehPrompt(
  subject: "burger" | "tacos" | "bowl" | "asiatique",
  itemContext = "",
  backgroundRef = false,
): string {
  const spec = MAIN_SPECS[subject];
  const intro = backgroundRef
    ? `Je te fournis DEUX images : la PREMIÈRE est la photo du produit, la
DEUXIÈME est le décor de référence. Montre CE MÊME PRODUIT sous un autre
angle, posé dans le décor de la deuxième image, pour le site d'un restaurant.`
    : `À partir de la photo que je te fournis, montre CE MÊME PRODUIT sous un
autre angle et dans un autre décor, pour le site d'un restaurant.`;
  const src = backgroundRef ? "La PREMIÈRE image" : "La photo fournie";
  const srcLower = backgroundRef ? "la première image" : "la photo fournie";
  const decor = backgroundRef
    ? backgroundRefBlock(`- Pose ${spec.name} entier (dans son contenant d'origine si la photo en
  montre un) dans le décor de la deuxième image, parfaitement centré, à
  l'emplacement naturellement prévu pour lui.`)
    : `DÉCOR ET COMPOSITION (identique pour ${spec.plural}) :
- Le produit entier est posé sur un plan de travail en marbre blanc aux
  fines veines gris clair (dans son contenant d'origine si la photo en
  montre un), parfaitement centré dans le cadre.
- Arrière-plan : l'intérieur d'une cuisine lumineuse, volontairement très
  flou (fort bokeh) — tons clairs et chauds : blanc cassé, beige, crème,
  quelques touches dorées ; de doux ronds de lumière (bokeh circulaire)
  dans le flou. Aucun élément net, reconnaissable ou distrayant en
  arrière-plan.
- Aucun accessoire net autour du produit : pas d'ustensile, de verre,
  de bouteille ni de serviette.`;
  const light = backgroundRef
    ? `- Reprends la lumière et le flou d'arrière-plan (bokeh) du décor de la
  deuxième image : le produit est éclairé de façon parfaitement cohérente
  avec ce décor (direction, chaleur des tons, reflets).`
    : `- Lumière naturelle chaude et douce venant d'une grande fenêtre sur le
  côté, avec un très léger contre-jour qui souligne le relief et les
  textures du produit.`;
  return `${intro}

RÈGLE ABSOLUE, AVANT TOUT LE RESTE :
- Tu changes UNIQUEMENT le point de vue et le décor. Le produit lui-même
  reste strictement identique à la photo : mêmes ingrédients, mêmes
  quantités, même disposition, même cuisson, mêmes imperfections
  naturelles.
- ${src} est la SEULE référence de ce qui compose le produit.
  Tout élément visible sur la photo doit se retrouver dans l'image ;
  rien de ce qui n'y est pas ne doit apparaître.
- INTERDIT d'ajouter des touches « décoratives » absentes de la photo.
- Ce n'est PAS un produit idéalisé ni une photo de banque d'images :
  c'est ${spec.name} de la photo, vu sous un autre angle.
${itemContext}
${decor}

CADRAGE ET VUE (identique pour ${spec.plural}) :
${spec.sideView}
- Le produit entier, contenant compris, est parfaitement centré dans le
  cadre, horizontalement ET verticalement.
- Le produit occupe environ 55 % de la largeur du cadre ; laisse une large
  respiration tout autour : au moins 25 % de marge entre le produit et
  chaque bord du cadre (haut et bas compris).
- Aucun bord du produit ni du contenant n'est coupé par le cadre.
- Profondeur de champ très courte : l'avant du produit est parfaitement
  net, l'arrière légèrement adouci, l'arrière-plan totalement flou.
- Format carré 1:1.

LUMIÈRE ET STYLE :
${light}
- Photographie culinaire réaliste, haute résolution, nette et détaillée
  sur le produit, rendu très appétissant.
- Couleurs naturelles, chaleureuses et appétissantes, sans sursaturation.

À EXCLURE :
- Aucune main, couvert, ustensile, texte, logo ni filigrane.
${spec.extraExclusions}
- Aucune portion découpée ou soulevée : le produit est entier, tel que servi.
- Aucun élément dans le produit qui ne figure pas dans la photo d'origine.

VÉRIFICATION FINALE avant de générer : compare ton produit à ${srcLower} —
mêmes éléments aux mêmes endroits, aucun ajout (même pas pour « faire
joli »), aucun manque. Si un élément n'est pas visible sur la photo, il ne
doit pas exister dans l'image.`;
}
