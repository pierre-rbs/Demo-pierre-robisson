# Les gabarits de planche

D'où ils viennent : l'**export HTML** du canvas Claude Design des planches
Forneria. Le bundle exporté embarque le document dans un
`<script type="__bundler/template">` et ses fichiers dans un `__bundler/manifest`
— ce qui est rangé ici, c'est le document décodé, avec les identifiants d'assets
remplacés par des noms lisibles.

| Fichier | Ce qu'il porte |
|---|---|
| `planches.dc.html` | Les **20 planches** statiques et carrousels, 1080 × 1350. |
| `animations.dc.html` | Les **4 slides animées** du P2 (`A1`…`A4`), écran cuisine et courbe de four. |
| `assets/logo-solid.svg` | Le lockup monochrome, seul asset dont une planche a besoin par défaut. |
| `assets/html-to-image.js` | La bibliothèque de capture dont dépendent les boutons d'export. |

## Les clés

Chaque planche porte un `data-post` : c'est par lui que la capture la trouve.

```
P1-1 … P1-4     la punchline en carrousel
P2-1 … P2-4     la démonstration (slides 2 et 3 : un mockup à dessiner)
P3              le calcul
P4-1 … P4-4     l'objection
P4b-1 … P4b-5   l'objection, variante longue
P5              la vitrine (téléphone + vidéo : à remplacer par un mockup)
P6              le visage
A1 … A4         les slides animées, dans animations.dc.html
```

`FILES`, en tête du `data-dc-script`, donne le nom de fichier de chaque clé.

## Les boutons d'export — ce qui compte

Ils sont écrits à la main dans le `data-dc-script`, et c'est par eux que la
planche finie sort du canvas :

- `shoot(key)` capture `[data-post="<key>"]` en PNG 1080 × 1350 via
  `window.htmlToImage.toPng`, puis déclenche un `<a download>` ;
- `download(keys, label)` enchaîne un groupe de planches ;
- `record(key)` / `recordAll(keys)` / `recordP5()` filment via `MediaRecorder`,
  en mp4 quand le navigateur sait, en webm sinon.

**`data-noexport="1"`** est la convention qui les rend invisibles à la capture :
le `filter` passé à `htmlToImage` écarte tout nœud qui le porte. Un bouton, un
libellé de spec ou une pastille de repère sans cet attribut finit imprimé dans
l'image.

## Ce qu'on n'y trouve pas

Les captures d'écran d'exemple (P2, P4b), la photo de Pierre (P6) et la vidéo de
vitrine (P5) — 5,7 Mo à eux tous, et ce sont des médias à refaire à chaque post
plutôt qu'à figer. Leurs `src` pointent vers des noms parlants
(`assets/capture-p2-2.webp`, `assets/pierre.webp`, `assets/vitrine-demo.mp4`) :
c'est la liste de ce qu'un canvas de production doit fournir quand il reprend
ces planches-là. Les récupérer depuis le canvas d'origine, ou en refaire.

Depuis le 25/09/2026, le produit ne se montre plus en capture ni dans un
téléphone : l'emplacement de capture des P2 et P4b, et le téléphone du P5,
laissent place à un **mockup** — la fonctionnalité redessinée à plat en HTML,
comme les slides animées `A1` … `A4`. Voir `references/types-de-posts.md`.

Le design system React et le starter que le bundle chargeait ont été retirés :
aucune planche ne les utilise, elles sont en HTML brut à styles inline.

## La règle

**Ces fichiers ne se réécrivent pas.** Ils sont la référence hors ligne du canvas
Claude Design : une trace lisible de ce que porte chaque planche, à consulter
quand on compose un visuel. Une planche qui doit changer se change dans le canvas
Claude Design, et on ré-exporte ici.

Aucune skill ne s'en sert : les visuels se composent dans `/dashboard/contenu` et
dans le canvas, pas en session.
