# La vitrine vue par un thème

Le code : `src/lib/forneria/site-theme.ts` (lecture, scope du CSS), `src/lib/forneria/theme.ts` (polices, couleurs), `src/app/globals.css` (jetons, bloc « VITRINE »), `src/components/forneria/storefront/*` (composants). La structure peut avoir bougé depuis l'écriture de cette fiche : avant de t'appuyer sur un sélecteur, regarde le DOM (headless ou navigateur intégré).

## Comment un thème s'applique

- `pizzeria.site_theme` = `{ tokens, sections, font, css }`, écrit par `site_theme`.
- **Les jetons** (`tokens`) sont posés en style inline sur le wrapper `<Page>` (`[data-forn-theme]`), APRÈS les couleurs du site : ils gagnent sur Mes pages. N'y mets donc jamais une couleur du site. Chaque valeur fait au plus 600 caractères, sans `< > { } ;`.
- **Le CSS** est confiné : chaque sélecteur est préfixé par `[data-forn-theme] `, et `&`, `:root`, `html` et `body` deviennent le wrapper. `@media`, `@supports`, `@layer` et `@container` sont traversés ; `@keyframes`, `@font-face` et `@property` passent tels quels ; `@import` est écarté. Les commentaires et `<` sont retirés. Plafond : 20 000 caractères.
- **La vitrine est en styles inline.** Ce qui les remplace porte `!important`. On cible par structure, ou par attribut `[style*="…"]` en ne gardant que le nom du jeton : le rendu serveur écrit `background:var(--x)`, le client `background: var(--x)`.
- **`sections`** : `topbar` classique|centree, `hero` classique|plein-ecran, `menu` cartes|liste, `footer` classique|minimal.
- `site_theme` avertit « N image(s) en dur » en comptant les `url(`, y compris ceux des sélecteurs `[style*="url("]` : c'est une alerte, pas un refus.

## Ce que Mes pages règle, et comment le thème le lit

| Réglage (`site_modifier`) | Dans la vitrine |
|---|---|
| `couleur_principale` | `--tomato-50 / 100 / 400 / 500 / 600 / 700` (boutons, prix, liens) |
| `couleur_secondaire` | `--amber-100 / 400 / 500` (intitulés, pied de page, icônes) |
| `couleur_appoint` | `--basil-*` (« ouvert », succès) |
| `degrade_haut / milieu / bas` | `--hero-from / --hero-mid / --hero-to`, posés en inline SUR la section du hero et sur chaque en-tête de page |
| `police` | `--font-display` / `--font-text` : trattoria (Oswald + Hanken), elegante (Playfair + Lora), moderne (Poppins + Inter), caractere (Bebas Neue + Work Sans) ; réservées au sur-mesure : editoriale (Cormorant + Karla), atelier (Barlow Condensed + Barlow), bistrot (Fraunces + Inter) |
| `logo` / `logo_clair` / `afficher_logo` | `<img>` de la barre (logo) et du hero (logo clair) ; sinon le nom en texte |
| `photos.hero`, `photos.<page>Header`… | fond inline de la section (hero), `<div>` de couverture (en-têtes) |
| `accroche`, `intro`, `pages.*` | textes rendus |

- La police se règle par `police`, jamais par `theme.font`, qui écraserait le choix du pizzaiolo.
- D'autres polices sont chargées et utilisables dans le CSS pour un accent : `var(--font-rye)` (bois western, titres courts seulement), `var(--font-yellowtail)` (script rétro), et toutes celles des paires (`--font-oswald`, `--font-bebas`, `--font-playfair`, `--font-cormorant`, `--font-fraunces`, `--font-barlow-cond`, `--font-poppins`…).
- Une nouvelle police Google demande du code (`src/app/layout.tsx` + `FONTS`) et un déploiement : seulement si ça change vraiment le résultat, et en le proposant d'abord à Pierre.
- Bebas Neue n'a qu'une graisse : mets `font-weight: 400 !important` sur ses titres, sinon le gras est synthétique et baveux.

## Jetons de la vitrine (globals.css)

- **Gabarit** : `--page-max` 1120px, `--page-pad-x`, `--page-pad-b`, `--page-block-gap`.
- **Hero et en-têtes** : `--hero-min-h`, `--hero-align`, `--hero-pad-b`, `--hero-shape`, `--hero-veil-photo`, `--hero-veil-flat`, `--hero-title-size / -weight / -case / -color`, `--hero-text-color`, `--hero-eyebrow-color`, `--pageheader-shape`, `--pageheader-veil-photo`, `--pageheader-veil-flat`, `--pageheader-pad`, `--pageheader-title-size`.
- **Intitulés et titres** : `--eyebrow-color` (tomato), `--eyebrow-size`, `--eyebrow-tracking`, `--section-title-size / -case`, `--group-title-size`.
- **Carte** : `--menu-item-size`, `--menu-col-min`, `--menu-gap`, `--menu-pad-t`, `--card-bg / -border / -radius / -shadow / -shadow-hover / -lift / -image-ratio / -image-fallback`.
- **Barre du haut** : `--topbar-bg / -blur / -border / -pad / -name-size / -name-case`.
- **Pied de page** : `--footer-bg / -color / -pad / -title-color / -text-color / -rule`.

## Plan de la page d'accueil

```
[data-forn-theme]                                  wrapper <Page>, fond var(--cream-100)
├─ header                                          TopBar, sticky, z-index 30
│   ├─ > div > a:first-child > img                 logo (34 px) — ou > span:first-child : le nom
│   ├─ nav a                                       liens ; l'actif porte [style*="tomato-600"]
│   ├─ [style*="ink-900"]                          bouton Panier (fond encre) ; > span = pastille du nombre
│   ├─ button[aria-label="Menu"]                   burger (mobile)
│   └─ > nav                                       menu mobile déplié (fond --cream-50)
├─ section:has(+ #carte)                           HERO — fond inline : photo ([style*="url("]) ou var(--hero-shape)
│   ├─ > div:first-child                           voile (var(--hero-veil-*)), position absolute
│   └─ > div + div                                 contenu
│       ├─ > div:first-child                       l'accroche (tagline)
│       ├─ h1                                      logo clair (img) ou nom
│       ├─ p                                       intro
│       └─ > div:last-child                        bouton « Voir la carte », note, pastille d'ouverture
├─ main#carte
│   ├─ > div:first-child                           en-tête de la carte
│   │   ├─ > div > div:first-child                 intitulé (« Notre carte »)
│   │   ├─ h2                                      titre de la carte
│   │   ├─ > div > div:last-child                  mention des prix
│   │   └─ > div:last-child > *                    filtres ; le choisi porte [style*="ink-900"]
│   ├─ > div[style*="page-block-gap"] > section    l'ardoise « pizza du moment » (fond --ink-900, bouton --tomato-500)
│   ├─ > section                                   un groupe (« En ce moment » puis un par type)
│   │   ├─ > h3 (> span = le filet)                titre du groupe
│   │   └─ > div                                   grille ; la visionneuse 3D et la loupe s'y ouvrent, en position fixe
│   │       └─ [style*="card-bg"]                  carte d'article
│   │           ├─ > div:first-child               visuel : photo, plat dessiné (fond sombre) ou [style*="card-image-fallback"] (> span initiale, > div badges)
│   │           ├─ h3                              nom
│   │           ├─ [style*="text-muted"]           ingrédients (et « dès »)
│   │           ├─ [style*="text-subtle"]          allergènes
│   │           ├─ [style*="tabular-nums"]         prix
│   │           └─ button[aria-label^="Ajouter"]   bouton Ajouter (--tomato-500)
│   └─ > aside                                     « Bon à savoir » (fond --surface-card)
├─ section (avis clients, s'il y en a)             cartes en var(--card-bg) sur fond CLAIR
├─ fenêtre d'options, panier                       hors #carte, fixes, clairs : on n'y touche pas
└─ footer                                          jetons --footer-* ; > div > div:first-child > div:first-child span = le nom
```

Autres pages : un en-tête `section[style*="--hero-from"]` (fond `var(--pageheader-shape)`, éventuel `<div>` de couverture, voile, puis l'intitulé, le `h1` et le `p`), puis un corps sur fond crème. Les mêmes `header` et `footer`.

## Pièges connus

1. **Contexte d'empilement autour de la carte.** Pas d'`isolation`, de `transform`, de `z-index`, de `filter`, de `will-change` ni d'`opacity` < 1 sur `#carte`, ses `section` ou leurs grilles. Sinon la visionneuse 3D (z-index 200, ouverte depuis un article) passe sous la barre et sa croix disparaît. Un fond derrière le contenu se fait par `#carte::before` + `#carte > * { position: relative }`. Un `transform` sur un `h3` ou une carte reste permis : ce n'est pas un ancêtre de la visionneuse.
2. **La photo d'accueil.** On ne l'écrit jamais dans le CSS. On la cache dans la section (`background-size: 0 0 !important`, sans toucher `background-image`), puis on la reprend dans un pseudo-élément ou dans le voile par `background-image: inherit` + `background-size: cover`. Jamais de taille forcée sur les deux axes : la photo se déformerait.
3. **Le dégradé de Mes pages ne s'affiche pas** (bug de la plateforme, constaté le 25/09/2026). `--hero-shape` et `--pageheader-shape` sont calculés au `:root`, où `--hero-from` n'existe pas, donc l'en-tête reste beige. Il faut redéclarer la forme SUR la section : `section[style*="--hero-from"] { --pageheader-shape: … var(--hero-from) … }`, et dessiner le fond du hero dans son `::before` avec `var(--hero-from/mid/to)`. Vérifie s'il a été corrigé (`globals.css`, `PageHeader.tsx`) avant de recopier le contournement.
4. **Jetons de carte globaux.** `--card-*` sert aussi aux avis clients, sur fond clair. Une carte sombre se redéfinit DANS `#carte { --card-bg: … }`, pas dans `tokens`.
5. **N'inverse jamais `--ink-*` et `--cream-*`.** La visionneuse 3D, ses étiquettes, l'ardoise et les boutons s'en servent comme couleurs absolues. Un fond sombre se peint (pseudo-éléments, fonds), et les textes posés dessus se corrigent un par un (`color: … !important`).
6. **Fond pleine largeur.** `left: calc(50% - 50vw); right: calc(50% - 50vw)` dans un pseudo-élément, avec `& { overflow-x: clip }` (pas `hidden`, qui casserait la barre collante).
7. **Contrastes nés du thème.** Si la couleur principale est celle d'un fond (ardoise marine et principale marine), le bouton disparaît. Une secondaire claire en intitulé sur crème devient illisible : `--eyebrow-color` reste rouge sur les pages claires.
8. **Captures.** Les pizzas dessinées se chargent à l'approche : il faut défiler avant de capturer (`captures.mjs` le fait). Le panneau du navigateur intégré ne capture pas une page entière, d'où le Chrome headless.

## Images

- **Logo et photos** = Mes pages (`site_modifier`), réhébergés par le serveur.
  - En local : `"@fichier:chemin"` via `mcp-local.mjs`.
  - En prod : une URL https publique (leur site, leur Facebook ; le serveur réhéberge aussitôt, une URL signée qui expire passe donc), ou le fichier envoyé à Pierre, qui le pose dans Mes pages.
  - Une photo du stockage Forneria (`…supabase.co/storage/v1/object/public/pizzeria-media/…`) est gardée telle quelle.
- **Décor** = CSS seulement, jamais une photo du site.
  - De préférence en SVG inline : rien à héberger, et une texture translucide laisse passer la couleur de dessous.
  - Sinon `site_importer_image` (URL https ou data-URL) → l'URL à mettre dans `{{media:…}}`.

## Recettes

**Grain d'ardoise translucide** (Pizzeria Pilote). Le déclarer une fois sur le wrapper, puis l'utiliser comme couche de fond : `background: var(--pp-grain), #171412;` ou par-dessus un dégradé. Pour que la tuile se raccorde, `filterUnits='userSpaceOnUse'` doit avoir la taille de la tuile. Les stries suivent `baseFrequency` (x petit = horizontales).

```css
& {
  --pp-grain:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='600'%3E%3Cfilter id='s' filterUnits='userSpaceOnUse' x='0' y='0' width='600' height='600'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.005 0.02' numOctaves='4' seed='9' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0.42 0 0 0 -0.2'/%3E%3C/filter%3E%3Crect width='600' height='600' filter='url(%23s)'/%3E%3C/svg%3E") 0 0 / 600px 600px repeat,
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='g' filterUnits='userSpaceOnUse' x='0' y='0' width='160' height='160'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' seed='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0.4 0 0 0 -0.17'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23g)'/%3E%3C/svg%3E") 0 0 / 160px 160px repeat;
}
```

Pour un papier clair, inverser les canaux (`0 0 0 0 0` sur les trois premières lignes = grain noir) et baisser l'alpha.

**Éclair** (pseudo-élément) :

```css
clip-path: polygon(42% 0, 100% 0, 64% 38%, 96% 38%, 14% 100%, 36% 53%, 4% 53%);
```

**Coup de pinceau** (étiquette, soulignement). Un `clip-path` aux bords dentelés sur un aplat de `var(--tomato-500)` ou `var(--amber-400)`, plus `transform: rotate(-2deg)` :

```css
clip-path: polygon(0 12%, 4% 0, 58% 7%, 100% 0, 97% 50%, 100% 96%, 42% 100%, 3% 93%, 1% 50%);
```

**Photo d'accueil dans un disque** (Pizzeria Pilote) : le voile devient le disque, son `::before` porte la photo.

```css
section:has(+ #carte) { background-size: 0 0 !important; }
section:has(+ #carte)[style*="url("] > div:first-child {
  inset: auto !important; top: 50% !important; right: …; width: …; height: …; transform: translateY(-50%);
  border-radius: 50%; overflow: hidden;
  background: none !important; background-image: inherit !important; background-size: 0 0 !important;
}
section:has(+ #carte)[style*="url("] > div:first-child::before {
  content: ""; position: absolute; inset: 0;
  background-image: inherit; background-size: cover; background-position: center; transform: scale(1.1);
}
```

Prévoir l'état sans photo (`:not([style*="url("])`) : masquer le disque, poser autre chose.

**Photo d'accueil dans un cadre** (Pizza Nonna) : le voile devient le cadre (motif en damier), `section::after` porte la photo par `background-image: inherit`.

**Motifs en CSS pur** :
- store rayé : `linear-gradient(90deg, A 0 50%, B 50% 100%) 0 0 / 64px 32px repeat-x` plus festons en `radial-gradient` ;
- papier quadrillé : deux `linear-gradient` de 1px à 28px ;
- damier : `repeating-conic-gradient(A 0 25%, B 0 50%) 0 0 / 20px 20px` ;
- tampon : `outline: dashed` + rotation.

**Le nom en lettrage**, quand il n'y a pas de logo exploitable (`afficher_logo: false`) : on stylise le `h1` du hero, `header > div > a:first-child > span:first-child` et le nom du pied de page. Le nom reste la donnée, seul le style est du thème :

```css
section:has(+ #carte) h1:not(:has(img)) {
  font-style: italic; color: var(--tomato-500) !important; -webkit-text-stroke: 2px #fff;
  text-shadow: 5px 5px 0 #0b0908, 7px 7px 0 var(--amber-400);
}
```
