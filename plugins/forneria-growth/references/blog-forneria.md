# Le blog Forneria

Un canal d'acquisition, pas une vitrine. Les articles vivent **en base**
(`blog_post`) — il n'y a aucun MDX ni fichier d'article dans le repo.

Public : `/blog` (index, ISR 3600) et `/blog/[slug]`. Admin : `/dashboard/blog`.
Sources : `src/lib/forneria/blog-content.ts`, `blog.ts`, `blog-store.ts`,
`blog-html.ts`, migrations `20260809120000`, `20260810120000`, `20260905120000`.

> **La doctrine du blog est en base** (table `blog_guideline`, quatre rayons :
> cadrage · structure · seo · regle_rouge), éditable dans l'onglet « Règles » du
> dashboard et lue par l'outil **`blog_doctrine`**. **L'appeler avant
> d'écrire** — elle fait foi, cette fiche n'est qu'un rappel.

## Le lecteur

Au **gérant de pizzeria**, jamais au mangeur de pizza. Une visite d'amateur de
pizza vaut zéro, une visite de gérant en vaut cent — tout arbitrage de sujet, de
titre et de mot-clé se tranche là. Le lecteur type tient sa boutique depuis des
années, connaît son métier mieux que nous, et cherche une réponse à un problème
précis qu'il a eu cette semaine.

**Ce que le blog vient chercher** : des requêtes que tape un pizzaiolo — « coût
matière pizza », « logiciel de caisse pizzeria », « obligation affichage
allergènes ». Chaque article doit répondre à une question réelle et **se suffire
à lui-même** ; un article qui n'existe que pour placer Forneria ne se lit pas et
ne se classe pas.

**Ce que le blog ne fait pas** : ni recettes ni cuisine (le pizzaiolo n'a rien à
apprendre de nous là-dessus, et lui en parler abîme la crédibilité du reste), ni
actualité chaude — un article doit valoir autant dans dix-huit mois
qu'aujourd'hui.

## La forme d'un article

- un **chapeau** de deux ou trois phrases qui pose le problème, avant le premier
  sous-titre — c'est ce que Google affiche et ce qui décide de la lecture ;
- **trois à cinq H2**, chacun une question ou une étape ;
- du concret et des chiffres : un pourcentage, un euro, une durée valent trois
  phrases d'explication ;
- une **conclusion qui donne le geste suivant**, pas un résumé.

**Où Forneria apparaît** : une fois, à la fin, et seulement si le sujet l'amène
naturellement. Le corps doit rester utile à quelqu'un qui ne deviendra jamais
client. Un article « Nouveautés Forneria » est le seul cas où le produit tient
le premier rôle.

**Maillage** : au moins deux articles liés, choisis parce qu'ils prolongent
vraiment la lecture — pas pour remplir le critère.

## Les sept critères SEO

Mesurés par `blogSeoAnalysis()` (`blog-content.ts`). Chaque critère vaut 1
point ; le score est un pourcentage. **Il n'empêche jamais de publier — il dit
ce qui reste à faire.**

| Critère | Cible |
|---|---|
| Titre | 50 à 60 caractères |
| Méta-description | 140 à 160 caractères |
| Slug | 60 caractères au plus |
| Image de couverture | présente |
| Sous-titre | au moins un `<h2>` |
| Longueur | 800 mots ou plus |
| Articles liés | au moins 2 |

Le titre porte **la requête telle qu'elle se tape**, pas telle qu'elle s'écrit
joliment. La description n'est pas un résumé : c'est l'argument qui fait cliquer
depuis une page de résultats, et elle se termine sur ce que le lecteur va
obtenir.

## Règles rouges du blog

1. **Jamais de mépris pour le métier** — voir `voix-forneria.md`. « Une phrase
   qui pourrait être lue de travers par un gérant fatigué un dimanche soir se
   réécrit. »
2. **Pas de promesse chiffrée qu'on ne tient pas.** Aucun « +30 % de chiffre
   d'affaires » sorti de nulle part : les chiffres viennent d'une source nommée
   ou de nos propres données, et se présentent comme un ordre de grandeur.
3. **Un seul H1, celui de la page.** Le titre de l'article *est* le H1 ; le
   corps commence à H2.

## Les six catégories

`gestion` (Gestion & rentabilité) · `marketing` (Marketing local) · `digital`
(Commande en ligne & site web) · `reglementation` (Réglementation & hygiène) ·
`metier` (Métier de pizzaiolo) · `produit` (Nouveautés Forneria).

## Le HTML accepté

Le corps est écrit dans TipTap, et **TipTap ne garde à la relecture que ce que
ses extensions savent reparser** : une balise hors vocabulaire disparaît
silencieusement la prochaine fois que l'article est rouvert dans l'éditeur.
`normalizeBlogHtml()` (`blog-html.ts`) est la porte d'entrée.

Vocabulaire autorisé (`BLOG_TAGS`) :
`p` `h2` `h3` `strong` `b` `em` `i` `s` `del` `u` `code` `pre` `ul` `ol` `li`
`blockquote` `hr` `br` `a` `img` `figure` `figcaption` `table` `thead` `tbody`
`tfoot` `tr` `th` `td`.

Deux traitements, et la distinction est tout le module :

- ce qui ne porte pas de sens est **nettoyé en silence** (attributs de style,
  classes, commentaires) ;
- ce qui porte du sens est **refusé, en disant quoi corriger** : balise hors
  vocabulaire (`<section>`, `<iframe>`, `<svg>` inline…), second `<h1>`, lien
  `javascript:`, image non hébergée sur le bucket Forneria.

Attributs conservés : `a` → `href`, `target`, `rel` ; `img` → `src`, `alt`,
`title` ; `th` et `td` → `colspan`, `rowspan`. Les images doivent venir du
bucket public `pizzeria-media`.

**Les tableaux sont acceptés** (depuis que l'éditeur a reçu l'extension table).
Pour des chiffres, c'est souvent le meilleur choix : du texte que Google
indexe, lisible au lecteur d'écran, et le rendu public l'enveloppe dans un
conteneur qui défile sur mobile.

**Les images se légendent** :
`<figure><img src="…" alt="…"><figcaption>La légende et sa source</figcaption></figure>`.
Le `figcaption` est du texte que Google lit, contrairement à ce qui est
*dessiné* dans l'image — c'est là que se met la source des chiffres.

**Et pas d'image venue d'ailleurs** : toute image passe d'abord par
`blog_importer_image`, qui la télécharge, la vérifie, la redimensionne à
1600 px, la ré-encode en WebP et la range dans le stockage Forneria. Une URL
extérieure fait planter le rendu de la couverture ; une data-URL disparaît du
corps à la première réouverture.

## Enrichir un article : le bon outil, dans le bon ordre

**Ne fabrique pas une image quand un tableau suffit.** Trois moyens, dans cet
ordre de préférence :

1. **Un tableau** — pour des chiffres, presque toujours le bon choix.
2. **`blog_graphique`** — quand c'est la *forme* qui parle : une progression,
   un écart, une répartition. Tu ne donnes que les données (`type`, `titre`,
   `points`, `unite`, `source`) ; palette, typographie, axes et marges sont
   tenus dans `blog-chart.ts`, pour que tous les graphiques se ressemblent.
   Types : `barres`, `barres_horizontales`, `lignes`, `camembert`.
   **Il est vivant sur la page** : le bloc rendu porte les données du graphique
   dans `data-forneria-chart`, et la page publique les redessine — valeur exacte
   au survol ou au doigt, marque visée mise en avant, entrée animée quand il
   arrive à l'écran. Colle le bloc **entier** : sans l'attribut, l'image reste,
   fixe. Les valeurs sont dessinées dans le SVG rendu serveur, donc Google les
   lit et un lecteur sans JavaScript voit le graphique complet.
3. **`blog_schema`** — pour tout le reste : un flux, un comparatif
   avant/après, une anatomie. **Tu écris le SVG en texte**, `blog-svg.ts` le
   vérifie avant qu'il touche le stockage.

> ⚠️ **N'encode JAMAIS un schéma en PNG base64 pour `blog_importer_image`.**
> Un PNG en data-URL, c'est ~30 000 caractères que le modèle doit écrire un par
> un : c'est lent, cher, et ça ne s'accélère pas. Le même schéma en SVG fait
> 1 à 4 ko, et un graphique passé en données fait 200 caractères. `blog_schema`
> et `blog_graphique` existent exactement pour ça.

Les trois acceptent une `legende` et rendent le `<figure>` tout prêt à coller.
`pour_couverture: true` produit **en plus** un WebP, parce que la couverture
passe par `next/image`, qui ne sert pas de SVG.

Ce que `normalizeBlogSvg` refuse : `<script>`, `<foreignObject>`, les
animations SMIL, les images imbriquées, les gestionnaires `on…`, les références
externes, et les `<style>` qui chargent une police au-dehors.

## Poser un fichier sans passer par le modèle

`blog_importer_image` accepte une data-URL, mais **c'est le dernier recours** :
dans un appel MCP, le base64 est écrit par le modèle, caractère par caractère.
Une image de 100 ko fait ~30 000 caractères à produire un par un — plusieurs
minutes, et ça ne s'accélère pas.

Pour un fichier déjà sur le disque, il y a une porte directe :

```bash
curl -H "Authorization: Bearer $FORNERIA_MCP_TOKEN" \
     -F file=@schema.png \
     https://forneria.fr/api/blog/upload
# → {"ok":true,"url":"https://…/platform/blog/1772….webp","width":1600,"height":900}
```

Un SVG est reconnu à son contenu, nettoyé comme par `blog_schema`, et
`-F raster=1` produit en plus la version WebP pour une couverture :

```bash
curl -H "Authorization: Bearer $FORNERIA_MCP_TOKEN" \
     -F file=@schema.svg -F raster=1 \
     https://forneria.fr/api/blog/upload
```

Même jeton que le serveur MCP. Ce n'est **pas** le serveur qui lit un fichier
« posé localement » — il tourne sur Vercel, le fichier est sur ta machine, les
octets doivent traverser dans tous les cas. Ce qui change, ce n'est pas le
trajet : c'est **qui les écrit**.

L'ordre à retenir, du plus rapide au plus lent :
`blog_graphique` (200 caractères) · `blog_schema` (1 à 4 ko de SVG) ·
une URL https · `/api/blog/upload` (les octets, pas des jetons) ·
la data-URL en dernier.

## Schéma et cycle de vie

`blog_post` : `slug` (unique), `title`, `description`, `content_html`,
`cover_image_url`, `category`, `tags[]`, `author_name` (défaut « L'équipe
Forneria »), `reading_time_minutes` (recalculé à 200 mots/min), `related_slugs[]`,
`status`, `scheduled_at`, `published_at`.
Plus `blog_post_attachment` (5 Mo par pièce).

Statuts : `draft` · `scheduled` · `published`. Le cron
`/api/cron/blog-publish` tourne toutes les 5 minutes et pose
`published_at = scheduled_at`.

Invariants tenus par `blog-store.ts` : `published_at` est posé à la première
publication et **jamais remis à zéro** ; le temps de lecture est recalculé ;
l'ancien slug est revalidé quand un article est renommé.

RLS : aucune policy sur les tables `blog_*` — tout passe par le service role
après gate. **Les brouillons ne doivent jamais être lisibles du navigateur.**

## Le blog est branché au MCP

Dix outils `blog_*`, scope `forneria:blog` — voir le catalogue dans
`mcp-forneria.md`. `blog-store.ts` a été extrait pour ça : les server actions
dépendaient de `requireAdmin()`, qui lit la session dans les cookies, alors que
le MCP s'authentifie par jeton et n'a pas de session à présenter. Le gate et
l'écriture sont séparés, les invariants tenus à un seul endroit.

L'ordre de travail : `blog_doctrine` → `blog_articles` →
`blog_enregistrer_article` (crée en brouillon) → les visuels
(`blog_graphique` / `blog_schema` / `blog_importer_image`) →
`blog_article` (relire l'analyse SEO) → `blog_statut_article`.

Deux gestes ne passent pas par là : **la suppression d'un article** (le
dépublier suffit presque toujours — un article indexé qui disparaît laisse un
404) et la génération de couverture, qui existe mais **se paie**
(`blog_generer_couverture`, journalisée dans `platform_cost` sous le kind
`blog-cover`) : le seul outil payant de tout le serveur.
