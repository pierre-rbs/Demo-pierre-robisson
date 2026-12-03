# Vue 3D éclatée d'une pizza, d'un burger, d'une salade

Sur la vitrine, chaque pizza porte une pastille « 3D » à la place de la loupe : au clic,
elle s'ouvre en trois dimensions — rotation, zoom, vue du dessus — décomposée couche par
couche, avec la liste de ses ingrédients. La photo reste accessible depuis la visionneuse.
C'est le comportement par défaut de toutes les pizzas des pizzerias ; le pizzaiolo peut
le couper pizza par pizza depuis la fiche article.

Depuis le 24/09/2026, **les burgers et les salades** se dessinent de la même façon, dès que
la vitrine en reconnaît un sur la carte (voir « Quel plat ») : le burger se monte entre ses
deux pains et s'éclate en hauteur, la salade se pose dans son saladier et ses garnitures
s'envolent au-dessus de son lit. Même visionneuse, mêmes vignettes, même ardoise.

Un **calzone** (reconnu au nom ou aux ingrédients : « Calzone », « chausson », « pâte
repliée ») se montre fermé — une demi-lune dorée au bord pincé — puis s'ouvre : le dessus
bascule sur la pliure et se pose à plat derrière, la garniture apparaît, et seulement
ensuite les couches s'écartent.

## Le parti pris : dessiner, pas photographier

La pizza n'est pas reconstituée d'après sa photo : elle est **dessinée d'après sa liste
d'ingrédients**, dans le style graphique de Forneria — aplats de la palette (tomate,
basilic, crème, ambre), deux tons d'ombre, contour encre. Une burrata est une boule
blanche nouée, le basilic une feuille pliée sur sa nervure, la pancetta une lanière
rayée, le champignon une lamelle en silhouette. Le client comprend ce qu'il y a dans la
pizza ; la ressemblance avec la photo n'est pas le but.

Conséquences :

- **rien à générer** : pas d'IA, pas de coût, pas d'attente, pas d'échec ; la 3D est
  disponible dès que l'option est activée et qu'un ingrédient est renseigné ;
- **toujours à jour** : la 3D suit la fiche au moment où on la regarde — changer un
  ingrédient change le dessin, il n'y a rien à régénérer ;
- **pas besoin de photo** ;
- **même pizza, même dessin** : la disposition vient d'un hasard à graine (le nom de la
  pizza + ses couches).

## Quel plat (`view3dDish`, `view-3d.ts`)

La vitrine reconnaît le plat d'un article d'après son type, la cuisine du restaurant, son
nom et ses ingrédients :

- jamais pour une boisson, un dessert ou un supplément ;
- un pain à burger dans la fiche (« pain burger », « bun », « pain brioché ») : un burger,
  où qu'il soit rangé — mais pas le « bun » d'un bo bun ;
- le produit principal d'une pizzeria est une pizza — même la « Burger » (tomate,
  mozzarella, viande hachée) ;
- ailleurs, le nom décide : « Burger… », « …burger », « Smash… » ; puis « Salade… »,
  « … bowl », « Poke… », « César… » (sauf un wrap, un sandwich, la salade de fruits) ;
- le produit principal d'une burgerie est un burger ;
- ce qui s'annonce pizza (nom, ou base tomate/crème en tête de liste) n'est jamais dessiné
  en burger : une burgerie qui vend des pizzas (cuisine mal choisie) n'a pas de burger
  « 4 fromages ».

## Comment ça marche

1. **Le plan des couches** (`planPizzaLayers`) : la pâte, puis les bases (sauce, crème…)
   citées avant tout fromage ou garniture, puis fromages et garnitures dans l'ordre de la
   fiche. Au-delà de 6 couches, les fromages fusionnent, puis les dernières garnitures
   (« Olives, câpres & origan ») — chaque ingrédient garde son dessin.
2. **La recette de chaque ingrédient** (`pizza-3d-toppings.ts`) : un dictionnaire de
   règles (du plus précis au plus général — « jambon cru » avant « jambon ») donne une
   forme (feuille, rondelle, ruban, lanière, flaque, boule…), ses couleurs, la taille et le
   nombre de pièces. Une base citée après les garnitures devient un filet (miel, crème
   balsamique, pesto). Un ingrédient inconnu reçoit une forme simple, colorée d'après son
   libellé — la fiche du dashboard le signale.
3. **Les formes** (`pizza-3d-shapes.ts`) : géométries construites à la main, sans modèle
   ni texture (feuilles paramétrées, tours, extrusions, tubes), couleur par sommet.
4. **La scène** (`pizza-3d-scene.ts`) : les pièces sont posées sans chevauchement à
   l'intérieur de la corniche, chacune sur ce qu'il y a déjà dessous (carte des hauteurs,
   `pizza-3d-layout.ts`) ;
   une pièce centrale (burrata, œuf) est contournée par les couches suivantes. Chaque
   couche est fusionnée en deux maillages (pièces contourées, détails sans contour) plus
   la coque de son contour : quelques appels de dessin, même sur mobile. Rendu
   `MeshToonMaterial` (deux tons) + coque inversée d'épaisseur constante à l'écran.
   À l'éclatement, les couches montent (d'autant plus que celle du dessous est haute),
   s'inclinent vers la caméra, un anneau pointillé marque leur plan et les étiquettes
   s'alignent en colonne à droite, reliées par un trait de rappel.

## Le burger

Une fiche de burger ne suit pas l'ordre du montage (« Steak, bacon, cheddar, sauce
barbecue ») : `planBurgerLayers` range chaque ingrédient à sa place — le pain (celui de la
fiche, « Pain » sinon) dessous, la sauce (toutes en une couche), les crudités (salade,
tomate, oignon cru, cornichons, coleslaw), le ou les steaks, le fromage fondu dessus, les
garnitures chaudes (bacon, œuf, oignons frits ou confits, champignons…) dans l'ordre de la
fiche, et le pain dessus. Au-delà de huit couches (pains compris), les crudités, puis les
garnitures du dessus, puis les fromages se regroupent. « Steak ou poulet au choix » : la
première proposition fait foi ; « double », « deux steaks » empilent deux steaks ; les
frites ne sont pas dans le burger.

Les formes (`burger-3d-shapes.ts`) : talon et chapeau bombé semé de sésame (brioché : sans
graines, plus sombre ; au charbon : noir), steak épais au bord irrégulier saisi de taches
(smashé : plus fin, plus large), poulet ou poisson pané hérissé de chapelure, viande
effilochée, galette végétale à sa couleur (betterave, pois chiches…), tranche de fromage
carrée qui se replie sur le bord du steak et pend par ses coins, feuille de salade frisée
qui déborde, trois rondelles de tomate, anneaux d'oignon, rondelles de cornichon, coleslaw,
bacon ondulé, flaque de sauce aux bords en lobes, onion rings, tranche d'ananas, rösti. Les
autres garnitures reprennent les pièces de la pizza, agrandies. Fermé, le burger est monté
(chaque couche posée sur la précédente) ; éclaté, ses couches s'écartent d'un pas régulier.

## La salade

`planSaladLayers` : le lit d'abord, dans son saladier — les feuilles (ou céréales, pâtes)
de la fiche ; d'autres feuilles s'y ajoutent ; sans lit nommé, « Salade » (du riz pour un
poke) —, puis les garnitures dans l'ordre de la fiche, l'assaisonnement en dernier (toutes
les sauces en un filet). Au-delà de six couches, les fromages puis les dernières garnitures
fusionnent.

Les garnitures reprennent le dictionnaire de la pizza, avec ce qui change dans une
salade (`resolveSaladIngredient`) : l'œuf est dur (coupé en deux), la mozzarella en
tranches ou en billes, le poulet en aiguillettes, le chèvre chaud sur sa tartine, le thon
et le saumon frais d'un poke en dés, les dés de comté, le bleu émietté ; une vinaigrette
est un filet doré, une sauce César un filet crème. Les formes (`salad-3d-shapes.ts`) : un
saladier crème cerclé de tomate, creux, sur son pied ; un lit en dôme qui dépasse du bord —
des feuilles froissées en trois verts, des grains (riz, quinoa, boulgour, lentilles) ou des
penne ; les garnitures s'y posent en suivant sa pente. Le saladier reste droit quand les
couches s'écartent : on voit son flanc.

## Les fichiers

| Fichier | Rôle |
| --- | --- |
| `src/lib/forneria/view-3d.ts` | Le plat d'un article (`view3dDish` : pizza, burger, salade), ses couches (`planView3d`), `view3dReady` (ce que la vitrine propose), les ingrédients reconnus d'une couche (`view3dLayerIngredients`, pour la fiche et le labo). |
| `src/lib/forneria/pizza-3d.ts` | Plan des couches d'une pizza depuis la liste d'ingrédients, forme (`pizzaForm` : pizza ou calzone). |
| `src/lib/forneria/burger-3d.ts` | Le burger : place de chaque ingrédient dans la pile et son dessin (`resolveBurgerIngredient`), plan du montage (`planBurgerLayers`). Pur. |
| `src/lib/forneria/salad-3d.ts` | La salade : le lit (`resolveSaladBed`), le dessin d'un ingrédient de salade (`resolveSaladIngredient`), plan des couches (`planSaladLayers`). Pur. |
| `src/lib/forneria/pizza-3d-toppings.ts` | Dictionnaire ingrédient → recette de dessin ; pastille de couleur d'une couche. Pur, partagé avec le dashboard. |
| `src/lib/forneria/pizza-3d-shapes.ts` | Les formes (three) : pâte, sauce, une pièce par recette, filets, pluies d'herbes ; la zone garnie (disque ou demi-lune) ; le calzone (fond au bord pincé, dessus en dôme sur sa charnière, assez haut pour sa garniture). Les briques communes (feuille paramétrée, extrusion, fusion d'une couche). |
| `src/lib/forneria/pizza-3d-layout.ts` | La pose des pièces d'une couche, commune aux trois plats : carte des hauteurs, placement sans chevauchement, pente à suivre (salade). |
| `src/lib/forneria/burger-3d-shapes.ts` | Les formes du burger et `buildBurgerLayers` (la pile montée). |
| `src/lib/forneria/salad-3d-shapes.ts` | Le saladier, le lit en dôme (feuilles, grains, pâtes) et `buildSaladLayers`. |
| `src/lib/forneria/pizza-3d-scene.ts` | `buildPizzaLayers` et `buildDishLayers` (le dessin du plat, sans rendu — testable), `createPizzaScene` (rendu, caméra, éclatement, étiquettes) et `renderPizzaStill` (le plat entier en image, pour les cartes sans photo : un seul contexte WebGL pour toute la page, les vignettes l'une après l'autre, contexte rendu au navigateur 15 s après la dernière). Ce qui change d'un plat à l'autre — encombrement, caméra, bord et attache des étiquettes, écartement — tient dans une fiche par plat (`DISHES`). Chargé dynamiquement. |
| `src/components/forneria/Pizza3DViewer.tsx` | Visionneuse plein écran : commandes, liste des couches, photo. |
| `src/components/forneria/Pizza3DLabels.tsx` | Étiquettes des couches (trait de rappel + pastille), positionnées à chaque image sans setState. |
| `src/components/forneria/PizzaCard.tsx` | Avec la prop `view3d`, la photo de la card ouvre la visionneuse (pastille « 3D » à la place de la loupe) ; sans photo, la pizza dessinée entière en tient lieu, sur l'encre de la visionneuse (sans WebGL : l'initiale, comme avant). |
| `src/components/forneria/Pizza3DStill.tsx` | La vignette d'une carte sans photo : rendue à l'approche de la carte, à la taille du cadre (arrondie au pas de 40 px, plafonnée à 640), gardée pour la session — une même pizza n'est dessinée qu'une fois. |
| `src/components/forneria/storefront/SpecialHero.tsx` | L'ardoise de la pizza du moment : la photo d'abord, le clic ouvre la visionneuse (three n'est chargé qu'à ce moment) ; sans photo, la scène montée en ligne à sa place (entière, en rotation, en pause hors écran, sans capter la molette), le clic ouvre aussi la visionneuse. |
| `src/components/forneria/dashboard/View3dPanel.tsx` | Section de la fiche article, affichée dès que le plat est reconnu : toggle, couches telles que le client les verra, ingrédients sans dessin à eux, aperçu. |

## Données

Une seule colonne compte : `menu_item.view3d_enabled`, **true par défaut** (migration
`20260923130000_forneria_menu_view3d_default`, qui l'a aussi passée à true sur les pizzas
existantes des pizzerias). Elle dit seulement si le restaurateur a coupé la 3D : la vitrine
la propose si l'option est active, que le plat est reconnu (`view3dReady(item, cuisine)`,
voir « Quel plat ») et que la liste d'ingrédients donne de quoi empiler — une couche en plus
de la pâte ou du lit, un ingrédient entre les deux pains. Un article requalifié en boisson,
dessert ou supplément perd l'option (`applyView3dConvention`) ; un nouvel article l'a
d'office (`defaultView3d`). La migration `20260924150000_forneria_menu_view3d_burgers_salads`
l'a rallumée sur les plats, entrées, accompagnements et produits principaux hors pizzeria,
où l'ancienne règle (« pizzas seulement ») l'avait éteinte sans que personne ne l'ait choisi.

Les colonnes de l'ancienne version (atlas généré par gpt-image-1 d'après la photo) ne
sont plus lues : `view3d_status`, `view3d_atlas_url`, `view3d_layers`, `view3d_error`,
`view3d_job_token`. À supprimer par une migration, une fois ce code déployé partout.

## Ajouter ou corriger un ingrédient

Dans `pizza-3d-toppings.ts`, ajouter une règle `[regex, v(id, forme, couleurs, taille,
nombre)]` à sa place dans la liste (avant toute règle plus générale qui l'attraperait).
Les libellés sont comparés en minuscules, sans accents ni ligatures (« œuf » → « oeuf »).
Une forme nouvelle se construit dans `pizza-3d-shapes.ts` (`buildPiece`). Les tests
(`pizza-3d-toppings.test.ts`, `pizza-3d-scene.test.ts`) vérifient la reconnaissance et
que chaque pizza type se dessine dans la pâte, sans valeur aberrante.

Ce dictionnaire sert aussi aux burgers et aux salades. Ce qui s'y dessine autrement a sa
règle à part : dans `burger-3d.ts` (la place dans la pile et les formes propres au burger :
pains, steaks, fromages en tranche, sauces étalées, crudités) et dans `salad-3d.ts`
(`SALAD_TOPPINGS` : œuf dur, mozzarella en tranches, aiguillettes de poulet… ; `BEDS` : ce
qui fait le lit ; `DRESSINGS` : la couleur des assaisonnements).

## Vérifier

- `npm run test:unit` couvre le plan des couches (dont les pièges relevés sur de vraies
  cartes : « Tomates San Marzano DOP » en base, « et à la sortie du four », tailles et
  consignes ignorées), le dictionnaire, le dessin de seize pizzas types (géométrie saine,
  pièces dans la pâte, posées dessus, déterminisme), la reconnaissance du plat
  (`view-3d.test.ts` : la pizza « Burger », les burgers des plats, la burgerie qui vend des
  pizzas, le wrap César…), le montage des burgers et le plan des salades, le dessin de
  sept burgers et sept salades types (couches empilées, rien hors du saladier), la
  visionneuse (scène mockée), la pastille de la card et l'ardoise.
- **Le labo** (`scripts/pizza-3d-lab.*`) : un terrain de jeu interactif sur tous les
  plats dessinés de la base de `.env.local` — pizzas, burgers, salades, reconnus comme sur
  la vitrine (lecture publique, pizzerias publiées) — plus des exemples de chaque plat.
  Pour le plat choisi : la vraie visionneuse de la vitrine, l'ardoise « … du moment » ou
  une grille de neuf plats qui tournent ; le nom et la liste d'ingrédients sont modifiables
  (le dessin suit la frappe, rien n'est enregistré) et les ingrédients sans dessin à eux
  sont cerclés d'ambre. Flèches ↑ ↓ pour passer d'un plat à l'autre.

  ```bash
  node scripts/pizza-3d-lab-server.mjs
  ```

  puis `http://127.0.0.1:4317` (ou la config `pizza-3d-lab` de `.claude/launch.json`). Le
  serveur n'écoute que 127.0.0.1, ne sert que le labo (jamais `.env.local`, seulement l'URL
  et la clé publiques de Supabase) et reconstruit le bundle à chaque chargement : recharger
  la page suffit après une modification des sources.
