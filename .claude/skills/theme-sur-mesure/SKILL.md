---
name: theme-sur-mesure
description: Propose un thème sur-mesure (site « custom ») pour la vitrine Forneria d'une pizzeria. Rassemble tout ce que Forneria sait d'elle (MCP forneria), étudie sa fiche Google, son Instagram, son Facebook et son site internet pour relever son style graphique — ou lui crée une vraie identité visuelle si la sienne est faible —, monte le thème sur une copie LOCALE de sa vitrine pour que Pierre valide sur pièces, puis le passe en prod par le MCP. À utiliser quand Pierre demande un thème custom ou sur-mesure, de « regarder le style graphique » d'une pizzeria, d'habiller une démo à ses couleurs, ou de refaire le site d'un prospect à son image (comme Pizza Nonna et Pizzeria Pilote).
---

# Thème sur-mesure d'une vitrine

Le livrable : une vitrine qui ressemble à la pizzeria au premier coup d'œil, posée d'abord en local (`http://localhost:3100/<slug>`), montrée à Pierre avec des captures, puis passée en prod quand il dit « validé ». Le paquet source (`docs/prospection/sites/<slug>/`) est commité à la fin.

Deux exemples aboutis, à relire avant de commencer — ils montrent le niveau attendu et servent de point de départ au CSS :
- `docs/prospection/sites/loulou-pizz/` : fidèle à leur site web. Clair, crème, marine et doré, cadre à carreaux, store rayé, carte sur papier quadrillé.
- `docs/prospection/sites/pizza-power-monclar/` : fidèle à leurs affiches Instagram. Ardoise, rouge et jaune, disque photo cerclé, éclairs, étiquettes au pinceau, cartes sombres.

## Règles non négociables

1. **Local d'abord.** Rien ne s'écrit en prod avant le « validé » explicite de Pierre sur la version locale.
2. **Le thème habille les données, il ne les remplace jamais.** Tout ce que Mes pages règle doit continuer d'agir sur la vitrine : photos, logo, textes, couleurs, police, dégradé. Donc aucune photo, aucun texte, aucune couleur du site en dur dans le CSS. Les couleurs passent par `var(--tomato-*)` / `var(--amber-*)`, la police par le réglage `police`. Seul le décor (fonds, motifs, textures) s'écrit en dur. Détail et techniques : `references/vitrine.md`.
3. **Rien d'inventé.** Textes, horaires, carte, équipe et attribution des photos viennent de leurs sources. La liberté ne porte que sur le visuel. Pas de « depuis 1985 », pas de « feu de bois » ni d'équipe inventés. Une équipe inconnue se vide et sa page se masque.
4. **Ne jamais casser l'interface.** Aucun contexte d'empilement autour de `#carte`, sinon la croix de la visionneuse 3D passe sous la barre. Il faut vérifier, à chaque version, la visionneuse, la fenêtre d'options, le panier et les autres pages.
5. **La prod ne s'écrit que par les outils `mcp__forneria__*`.** Un script vers `forneria.fr/api/mcp` est refusé par le mode auto. `site_lire` juste avant d'écrire, car Pierre retouche souvent en parallèle.

Les scripts sont dans `.claude/skills/theme-sur-mesure/scripts/`. Lance-les depuis le scratchpad, leurs sorties y restent : `K=<racine du dépôt>/.claude/skills/theme-sur-mesure/scripts`.

## 1. Ce que Forneria sait déjà

- `site_liste` (q = nom), puis `site_lire` (`theme_complet: true`) et `site_carte` de la démo de prod si elle existe. Note ce qui est encore aux textes par défaut de la plateforme : « Vraie napolitaine · feu de bois », « Pâte maturée 48h », « Une trattoria de quartier », l'équipe Giulia Rossi / Marco Bianchi…
- La carte prospect : `prospection_carte` (journal, ce qui s'est dit, la prochaine visio) et la fiche de la Base (`prospection_vivier` → `prospection_lead`) pour les liens Instagram, Facebook, site et Google.
- Sans démo en prod : le site se monte d'abord en local (étape 5), la carte relevée sur leurs sources. En prod, après validation, on part de `site_creer` sur la carte prospect.

## 2. Les sources, dans le navigateur intégré

Pour chaque source, garde les URLs et les fichiers téléchargés (scratchpad, sous-dossier `sources/`). Chaque fait repris ira dans le `_source` de `site.json`.

- **Site internet** (le meilleur gisement s'il existe) : logo en SVG ou PNG transparent, polices et couleurs réelles. Lis-les avec `getComputedStyle` via `javascript_tool`, ainsi que les photos et les textes de présentation.
- **Fiche Google** (Google Maps, « <nom> <ville> ») : catégorie, horaires, photos de devanture et de salle (couleurs de l'enseigne, du local), photos de la carte, avis (ce que les clients retiennent).
- **Instagram** (le compte Forneria y est connecté) : bio, grille, légendes. Récupère les liens de posts, les `alt` et `img.src` par `javascript_tool` sur la grille. Prends `src`, pas `srcset`, puis télécharge par `curl` les 4 à 8 visuels qui portent la charte. Ne tape pas l'API interne (`/api/v1/…`) : elle répond 429. La photo de profil (150 px) suffit à la barre du haut, pas au hero.
- **Facebook** : photo de profil et couverture (souvent le logo en meilleure définition), « À propos », publications.

Ne publie rien, ne like rien, ne suis personne : la prospection a ses propres skills.

## 3. Relever le style, puis trancher : fidèle ou identité

Relève, preuves à l'appui :
- **Palette.** `node $K/palette.mjs sources/logo.png sources/affiche-*.jpg --nuancier nuancier.png`, puis tes choix : couleur principale (boutons et prix, du blanc doit s'y lire), secondaire (accents), teinte de fond du décor.
- **Typographie.** Rapproche leurs lettres des polices chargées : `references/identite-visuelle.md`.
- **Gestes graphiques récurrents** (rayures, damier, pinceau, éclairs, tampons, ardoise…), slogans et ton.
- **Logo.** Fichier propre ? Sinon, détourable d'une affiche : `node $K/detourer-logo.mjs affiche.jpg --crop x,y,l,h --fond sombre --out logo.png [--masque …]`. Regarde l'aperçu produit.
- **Photos utilisables** : vraies photos plutôt que visuels IA couverts de texte. Les photos des plats de leur carte Forneria valent pour l'accueil.

Puis le verdict, avec la grille de `references/identite-visuelle.md` :
- **Style solide → fidèle.** On transpose leur charte sur la vitrine, sans la réinventer.
- **Style faible ou absent → identité à créer.** Pierre t'y autorise : prends des libertés pour leur donner une vraie identité, construite sur des ancrages réels (nom, lieu, produits, devanture), et explique en une phrase pourquoi, sans dénigrer leur travail.

## 4. Le paquet source

`docs/prospection/sites/<slug>/`, sur le modèle des deux exemples :
- `theme.json` : `tokens` (jetons de la vitrine), `sections` si une variante sert, `cssFile`.
- `theme.css` : commenté comme les exemples (ce que chaque bloc reprend de leur charte, et pourquoi telle technique). Les images de décor s'écrivent `{{media:<fichier>}}` ou, mieux, en SVG inline (grain, motifs). Plafond : 20 000 caractères.
- `site.json` : `_source` (d'où vient chaque chose, ce qui reste à confirmer), l'apparence (couleurs, dégradé, police, logo `{{media:logo.png}}`, photos), les textes et horaires proposés.
- `media/` : le logo et les seules images qui ne sont pas déjà sur Forneria.

Le plan de la page, les sélecteurs, les jetons, les pièges et les recettes (grain, éclair, pinceau, disque photo, lettrage) sont dans `references/vitrine.md`.

## 5. La copie locale

Le serveur local tourne déjà sur 3100 (ne jamais lancer `npm run dev`). `mcp-local.mjs` parle au MCP local avec le jeton de `.env.local`. Une valeur `"@fichier:<chemin>"` devient un data-URL : c'est ainsi qu'un logo local entre.

1. Si le site n'existe pas en local : `node $K/mcp-local.mjs prospection_creer_carte '{"nom":…,"ville":…,"adresse":…,"telephone":…,"notes":"Copie LOCALE de la démo prod"}'` puis `site_creer` (même slug que la prod).
2. La carte : colle la sortie de `site_carte` (prod) dans `carte-prod.txt`, lance `node $K/carte-locale.mjs carte-prod.txt --site <slug>`, puis `node $K/mcp-local.mjs site_carte_remplacer @carte-locale.json`. Les photos de prod sont réhébergées en local.
3. Les réglages de prod que le thème touche (accroche, intro, horaires, photos…) : `site_modifier` local avec les mêmes valeurs. Puis l'apparence proposée : couleurs, dégradé, `police`, `afficher_logo`, `"logo": "@fichier:…/media/logo.png"` et `"logo_clair"` pareil.
4. Le thème : `node $K/build-theme.mjs docs/prospection/sites/<slug> [nom=url …]`, puis `node $K/mcp-local.mjs site_theme @theme-<slug>.json`.
5. Les textes, s'ils sont encore ceux par défaut ou faux : propose les leurs (slogan en accroche, page concept tirée de leurs légendes, page infos), en vouvoyant comme eux s'ils vouvoient. Équipe inconnue : `site_equipe` vide et `pages.equipe.enabled: false`.

## 6. Vérifier

- `node $K/captures.mjs http://localhost:3100/<slug> --out cap` : accueil pleine page (ordinateur et mobile), autres pages, visionneuse 3D (la croix doit être « cliquable »), fenêtre d'options, panier, et un `planche.jpg` à regarder en premier. Lis les images, ne te contente pas du « ok ».
- Les deux états de l'accueil, avec et sans photo d'accueil, si ton CSS les distingue.
- Que les réglages restent vivants : change la couleur principale en local (`site_modifier`), recapture, vérifie que la vitrine suit, puis remets-la.
- Les contrastes que le thème crée : bouton principal sur un fond de même couleur, texte clair sur crème…
- Itère jusqu'à ce que ce soit beau, pas seulement correct.

## 7. Présenter à Pierre

Envoie `planche.jpg` et le haut de l'accueil ordinateur et mobile (`SendUserFile`, display render). Puis, court :
- le lien local ;
- la direction artistique en deux ou trois lignes : fidèle ou créée, palette, typo, motif signature, et d'où ça vient ;
- ce qui change hors thème (apparence, textes, horaires, équipe) ;
- ce qui reste à confirmer avec la pizzeria (fichier du logo, livraison, réservation…) ;
- la question : je passe en prod ?

## 8. En prod, après « validé »

1. `site_lire` en prod : si Pierre a retouché depuis, garde ses choix.
2. `site_modifier` : apparence, photos (les URLs du stockage de prod passent telles quelles), textes, horaires. Puis `site_equipe` si besoin.
3. **Le logo ne passe pas** : un data-URL est trop lourd pour un appel d'outil, et le script vers la prod est refusé. Envoie `media/logo.png` à Pierre (`SendUserFile`, display attach) pour qu'il le pose dans Mes pages, en logo ET en logo clair. Il peut aussi passer par une URL https publique, s'il en existe une (leur site).
4. `site_theme` (mode `remplacer`) avec le JSON de `build-theme.mjs` : recopie-le intégralement. Un décor en `{{media:}}` doit d'abord passer par `site_importer_image` avec une URL https ; sinon, préfère le SVG inline.
5. `node $K/captures.mjs --hash http://localhost:3100/<slug> https://forneria.fr/<slug>` : les deux empreintes doivent être identiques, sinon la recopie a dérivé. Puis `captures.mjs` sur la prod, et lis les images.
6. Commit du paquet sur la branche courante, en ne stageant QUE `docs/prospection/sites/<slug>/`. Message à la manière du dépôt, sans pousser. Si la carte prospect a une tâche liée, propose à Pierre de la consigner (`prospection_journal`).

## Scripts

| Script | Rôle |
|---|---|
| `mcp-local.mjs` | Appelle le MCP local ; `--liste` pour les outils ; `"@fichier:…"` devient un data-URL |
| `carte-locale.mjs` | Sortie de `site_carte` (prod) → arguments de `site_carte_remplacer` |
| `build-theme.mjs` | `theme.json` + CSS → arguments de `site_theme`, `{{media:}}` remplacés |
| `captures.mjs` | Captures pleine page, autres pages, 3D, options, panier ; `--hash` compare local et prod |
| `palette.mjs` | Couleurs dominantes d'images (vives, sombres, claires), nuancier |
| `detourer-logo.mjs` | Logo d'affiche → PNG transparent, avec aperçu sur fond sombre et clair |
