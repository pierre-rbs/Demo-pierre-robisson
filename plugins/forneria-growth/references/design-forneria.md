# Le design system Forneria

« Trattoria moderne : crème, encre noire, tomate, basilic. »

Source des tokens : `src/app/globals.css` (Tailwind v4, `@theme inline` — **il
n'y a pas de `tailwind.config`**). Invariants des planches : en base
(`content_guideline`), lus par `contenu_doctrine` et `contenu_brief_planche`.

## Couleurs

```
Crème / papier    --cream-50  #fcf8f0   --cream-100 #f8f1e2
                  --cream-200 #f0e7d3   --cream-300 #e6d9bf

Encre             --ink-900   #141210   --ink-800   #211e1a
                  --ink-700   #322d27   --ink-600   #4a433b

Pierre chaude     --stone-100 #efeae0   --stone-200 #ded7c8   --stone-300 #c4baa6
                  --stone-400 #9a8f7b   --stone-500 #756b59   --stone-600 #574f41

Tomate (primary)  --tomato-50 #fbeae5   --tomato-100 #f6cfc4  --tomato-400 #db5238
                  --tomato-500 #c63d26  --tomato-600 #ab3019  --tomato-700 #8a2613

Basilic (second)  --basil-50  #e8efe6   --basil-100 #cddDC8   --basil-500 #2f5d3a
                  --basil-600 #244a2e   --basil-700 #1b3922

Croûte / ambre    --amber-100 #f6e2bb   --amber-400 #e0a23a   --amber-500 #c9871f

Statuts           --success #2f5d3a   --warning #c9871f   --danger #c63d26   --info #3a5a6b
```

⚠ La rampe **`--admin-*`** (violet, `#6f4da4` et voisins) est **réservée au
marquage admin plateforme, jamais au métier**. Elle n'a rien à faire sur un
visuel public.

Dégradé trattoria (bannière par défaut, `theme.ts`) :
`from #E0A23A → mid #C63D26 → to #7c220f`.

## Typographies

Chargées par `next/font/google` dans `src/app/layout.tsx`, toutes deux
préchargées.

- **Display : Oswald** — poids 300/400/500/600/700
- **Texte : Hanken Grotesk** — poids 400/500/600/700/800

```css
--font-display: var(--font-oswald), "Arial Narrow", sans-serif;
--font-text:    var(--font-hanken), system-ui, -apple-system, sans-serif;
--font-num:     var(--font-hanken), system-ui, sans-serif;
```

**Aucune troisième police** sur un visuel Forneria.

(Les six presets alternatifs de `theme.ts` — Élégante, Moderne, Caractère,
Éditoriale, Atelier — servent aux **vitrines des pizzerias**, jamais à la
marque Forneria.)

## Échelles

Tailles : display `clamp(48px, 6vw, 84px)` · h1 `clamp(38px, 4.4vw, 60px)` ·
h2 `clamp(30px, 3.2vw, 44px)` · h3 `26px` · h4 `21px` · lead `20px` ·
base `16px` · sm `14px` · xs `12.5px` · eyebrow `13px`.

Interlignes : tight `1.02` · snug `1.15` · normal `1.55` · relaxed `1.7`.
Tracking : display `-0.01em` · eyebrow `0.18em` · caps `0.06em`.

Rayons : xs `6` · sm `10` · md `14` · lg `20` · xl `28` · pill `999` px.

Ombres — **chaudes, jamais bleutées** :
`--shadow-md: 0 8px 20px -6px rgba(33,26,18,0.12)` ·
`--shadow-lg: 0 18px 40px -12px rgba(33,26,18,0.18)`.

Espacement sur base 4 px. Container `1200px`, narrow `760px`.

Classes utilitaires de marque : `.fr-display`, `.fr-eyebrow`, `.fr-price`.
Lecture longue du blog : `.forn-article` (17 px / 1.75).

## Les planches sociales

**Format 1080 × 1350 px (4:5).** Le message principal reste dans le **carré
central 1080 × 1080** — la zone qui survit à tous les recadrages (vignette de
grille, aperçu d'ads, partage en story). Les 135 px du haut et du bas ne
portent que du décor et la signature.

**Typographie de planche** — display : Oswald 700, capitales, tracking −0,01 em,
interligne 1,0. eyebrow : Oswald 500, capitales, tracking 0,18 em. price :
Oswald 500, chiffres tabulaires. body : Hanken Grotesk 400/500.

**Signature** — le lockup Forneria à gauche, `forneria.fr` à droite. Crème sur
fond sombre, encre sur fond crème. **Même hauteur sur les six types** : c'est le
fil qui coud la grille.

**Un type, un fond** — tomate `#C63D26`, encre `#141210`, basilic `#2F5D3A`,
crème `#F8F1E2`, ambre `#E0A23A`. Un visuel dont on ne sait pas dire à quel type
il appartient rien qu'à sa couleur est un visuel raté.

**Le produit se montre en mockup** — la fonctionnalité redessinée à plat, en
simplifié, avec ces tokens-là : jamais une capture d'écran, jamais un téléphone
ni un navigateur autour. Voir `types-de-posts.md`, « Mockup ».

**Détails** — cadres de mockup en `--radius-md` 14 px, pastilles en
`--radius-sm` 10 px, ombre `--shadow-md`. Grille de 4 px, marge des planches
96 px.

**Lisible en vignette, sans zoom.** Le pizzaiolo ne lit pas les posts : il
regarde la grille et il décide.

## La planche se fait dans Claude Design

Canvas des gabarits (`content_post_type.template_url`, mis à jour par la
migration `20260825120000`) :

```
https://claude.ai/design/p/2e795f58-a966-45fc-ad33-87a93170b521?file=Instagram+Templates.dc.html
```

Un canvas Claude Design est une surface de claude.ai, **pas un endpoint
programmable** : aucune API ne permet à Forneria d'y écrire.
`contenu_brief_planche` rend en un appel la consigne d'édition, l'anatomie du
type, le texte exact du post et les invariants — la planche se compose à partir
de ce brief, puis l'export se rattache avec `contenu_attacher_visuels`.

## Le canvas de production

Les gabarits sont rangés hors ligne dans
`plugins/forneria-growth/gabarits/` — `planches.dc.html` (les 20 planches
statiques et carrousels) et `animations.dc.html` (les 4 slides animées du P2),
décodés depuis l'export HTML du canvas.

Une planche est un `<div data-post="…">` autonome, en HTML à styles inline :
`P1-1`…`P1-4`, `P2-1`…`P2-4`, `P3`, `P4-1`…`P4-4`, `P4b-1`…`P4b-5`, `P5`, `P6`,
et `A1`…`A4` pour les animations. C'est cette clé que la capture cherche.

**Les boutons d'export sont écrits à la main dans le `data-dc-script`**, et
c'est par eux que la planche finie sort du canvas : `shoot(key)` capture
`[data-post="<key>"]` en PNG 1080 × 1350 via `window.htmlToImage.toPng`,
`download(keys, label)` enchaîne un groupe, `record` / `recordP5` filment via
`MediaRecorder` (mp4, repli webm). Les noms de fichiers viennent de la table
`FILES`.

**`data-noexport="1"`** est la convention qui rend un nœud invisible à la
capture — le `filter` passé à `htmlToImage` l'écarte. Un bouton ou un repère qui
perd cet attribut s'imprime dans la planche.

Un post se compose donc dans **son propre canvas**, dérivé du gabarit : on
extrait le bloc de sa planche, on y substitue le texte, on garde le `<helmet>`
(il porte tout le design system) et les boutons. Les gabarits, eux, ne se
réécrivent pas.

## Les fichiers

- Visuels redimensionnés à **1400 px** sur le grand côté, déposés dans le bucket
  `pizzeria-media`, dossier `platform/contenu`.
- **JPEG obligatoire à la publication** : Instagram n'accepte que ça et Facebook
  refuse le WebP. Les planches sortent en PNG ou WebP — elles sont converties et
  réhébergées à l'envoi, l'original n'est pas touché.
- Carrousel : **10 éléments au plus** (plafond Instagram).

## Logo

`public/Forneria_logo.svg`, `public/Forneria_logo_court.svg`, et le wordmark
inline `src/components/forneria/ForneriaLogo.tsx` — lettres en `currentColor`,
**le point reste tomate**.
