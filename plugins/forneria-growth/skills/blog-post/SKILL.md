---
name: blog-post
description: Écrire un article du blog Forneria pour un gérant de pizzeria — choisir l'angle et la requête, rédiger à la voix plateforme, et passer les sept critères SEO de l'éditeur. Déclencher sur « article de blog », « billet », « post de blog », « écrire un article », « contenu SEO », « rédiger pour le blog », « sujet d'article », ou toute demande de contenu long destiné au référencement de forneria.fr.
---

# Un article du blog Forneria

> 🚧 **Squelette.** La structure, les garde-fous et les références sont posés ;
> le corps de la procédure reste à écrire.

## Ce que fait cette skill

Un article qui répond à une question réelle que se pose un gérant de pizzeria,
qui se suffit à lui-même, et qui passe les sept critères de l'éditeur.

Le blog est un **canal d'acquisition**, pas une vitrine.

## Pré-requis

Le serveur MCP `forneria` répond (`FORNERIA_MCP_TOKEN` posé) — voir le README.
Le blog y est branché : dix outils `blog_*`, scope `forneria:blog`.

## À lire avant d'agir

| Référence | Pourquoi |
|---|---|
| **`blog_doctrine`** (l'outil, pas une fiche) | **Toujours en premier.** À qui l'on parle, la forme, les sept critères SEO, et le vocabulaire HTML autorisé. Elle fait foi. |
| `../../references/blog-forneria.md` | Le lecteur, la forme, les critères, le HTML accepté, le schéma. |
| `../../references/mcp-forneria.md` | Le catalogue `blog_*` et les quatre pièges. |
| `../../references/voix-forneria.md` | La voix plateforme et ses interdits. |
| `../../references/argumentaire.md` | Où Forneria peut apparaître, et comment. |

## La procédure

- [ ] **`blog_doctrine`** — avant tout. Rien ne s'écrit contre elle.
- [ ] **`blog_articles`** — voir ce qui existe : ni doublon de requête, et de
      quoi choisir les articles liés.
- [ ] **Choisir la requête et la catégorie** — ce que tape un pizzaiolo, pas ce
      qui s'écrit joliment ; l'une des six catégories.
- [ ] **Poser le plan** — chapeau (2-3 phrases qui posent le problème), trois à
      cinq H2, conclusion qui donne le geste suivant.
- [ ] **Rédiger** — 800 mots au moins, du concret et des chiffres, à la voix
      plateforme. Titre 50-60, description 140-160, slug ≤ 60.
- [ ] **Enrichir** — un article de chiffres sans un seul visuel se lit mal.
      Dans cet ordre : un **tableau** quand ce sont des chiffres (c'est du texte
      que Google indexe et qui défile sur mobile) · **`blog_graphique`** quand
      c'est la forme qui parle, une progression, un écart, une répartition — tu
      ne donnes que les données · **`blog_schema`** pour un flux, un comparatif
      ou une anatomie, en écrivant le SVG **en texte**. Les trois acceptent une
      `legende` : mets-y la source des chiffres.
      Un graphique se colle **entier**, `<figure>` comprise : l'attribut
      `data-forneria-chart` porte les chiffres, et c'est lui qui le rend vivant
      sur la page — valeur exacte au survol, entrée animée. Sans lui, il
      redevient l'image fixe qui reste en repli.
- [ ] **`blog_enregistrer_article`** — sans `id`, il crée **en brouillon** et
      rend l'identifiant. Le HTML hors vocabulaire est **refusé** en disant quoi
      corriger : un seul H1 (celui de la page), corps à partir de H2, pas de
      `<svg>` inline (il passe par `blog_schema`). Les tableaux et les
      `<figure><figcaption>` sont acceptés.
- [ ] **La couverture** — `blog_importer_image` (passage obligé, jamais une URL
      du web), ou `pour_couverture: true` sur un graphique ou un schéma, ou
      `blog_generer_couverture` **si et seulement si** aucune image ne convient :
      c'est le seul outil payant du serveur, une fois par article. Toutes les
      couvertures du blog sont des **illustrations imprimées en aplats**, jamais
      des photos : une ou deux formes principales, grandes — un four, une pelle,
      un carnet de commandes, une ardoise, un carton de livraison, un comptoir —
      qui évoquent le thème sans le raconter. Tu ne décris QUE le sujet et sa
      disposition : la technique, la palette et le cadrage sont imposés par la
      charte et ajoutés côté serveur. Le dessin permet ce que la photo interdit
      — un objet démesuré, une coupe, une répétition en série. Jamais de texte,
      jamais de logo, jamais de personne, et jamais une pizza en gros plan —
      ça, c'est une photo de carte.
- [ ] **`blog_article`** — relire l'analyse SEO et fermer ce qui reste ouvert.
- [ ] **`blog_statut_article`** — `publie`, ou `programme` avec `quand`. Ne pas
      publier un article dont des critères SEO restent ouverts.

## Garde-fous

- **Ne fabrique jamais un schéma en PNG base64.** Une data-URL, c'est ~30 000
  caractères à écrire un par un : lent, cher, et ça ne s'accélère pas. Le même
  schéma en SVG via `blog_schema` fait 1 à 4 ko, un graphique via
  `blog_graphique` fait 200 caractères de données. Pour un fichier posé sur le
  disque : `curl -H "Authorization: Bearer $FORNERIA_MCP_TOKEN" -F file=@x.png
  https://forneria.fr/api/blog/upload` — instantané, ce sont les octets qui
  voyagent. La data-URL est le dernier recours.
- **Au gérant, jamais au mangeur de pizza.** Une visite d'amateur de pizza vaut
  zéro, une visite de gérant en vaut cent.
- **Ni recettes ni cuisine** : le pizzaiolo n'a rien à apprendre de nous
  là-dessus, et lui en parler abîme la crédibilité du reste.
- **Pas d'actualité chaude** : l'article doit valoir autant dans dix-huit mois.
- **Forneria apparaît une fois, à la fin**, et seulement si le sujet l'amène.
  Le corps reste utile à quelqu'un qui ne deviendra jamais client. (Exception :
  la catégorie « Nouveautés Forneria ».)
- **Pas de promesse chiffrée qu'on ne tient pas** — les chiffres viennent d'une
  source nommée ou de nos données, et se présentent comme un ordre de grandeur.
- **Un seul H1**, celui de la page. Le corps commence à H2.
- **Jamais de mépris pour le métier.**
- Le score SEO **n'empêche jamais de publier** : il dit ce qui reste à faire —
  mais on ne publie pas en le laissant ouvert.
- **Ne jamais changer le slug d'un article publié** : ça casse son URL et son
  référencement.
- **Ne jamais supprimer un article.** Le dépublier suffit — un article indexé
  qui disparaît laisse un 404 derrière lui.
- **Un article déjà publié ne se programme pas** : le repasser en brouillon
  d'abord.

## À décider à l'écriture

- La skill propose-t-elle **plusieurs sujets** avant de rédiger (comme
  `post-social` propose plusieurs angles), ou part-elle du sujet donné ?
- La couverture : demander une image à chaque fois, ou autoriser
  `blog_generer_couverture` d'office ? C'est le seul geste payant — le défaut
  devrait être de demander.
- Publication immédiate, brouillon, ou programmation par défaut ?
