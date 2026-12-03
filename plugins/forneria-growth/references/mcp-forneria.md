# La porte MCP de Forneria

Un seul serveur, `/api/mcp`, **trois espaces** : **Contenu** (`contenu_*`,
14 outils), **Prospection** (`prospection_*`, 25 outils) et **Blog**
(`blog_*`, 10 outils) — 49 en tout. Les écritures passent par les mêmes noyaux
que le dashboard — `content-store.ts`, `prospection-store.ts`, `blog-store.ts` :
une seule implémentation des invariants, deux portes d'entrée.

**Le serveur ne pense pas** : il donne le contexte et il enregistre.
**Un seul outil de tout le serveur appelle un modèle et se paie** —
`blog_generer_couverture`. Tous les autres sont gratuits à faire tourner.

Source : `src/app/api/mcp/route.ts`, `src/lib/forneria/mcp/`,
`docs/mcp-forneria.md`.

## Se brancher

**Le plugin ne déclare aucun serveur MCP** (depuis la 0.11.0) : son ancien
`.mcp.json` passait `Bearer ${FORNERIA_MCP_TOKEN}`, que Cowork n'expanse pas → 401
`AUTH_HEADER_REJECTED`, en doublon du serveur autonome qui, lui, marchait. Les skills
utilisent le serveur `forneria` déclaré à côté :

**Claude Code** — le `.mcp.json` à la racine du dépôt. Le jeton vient de
`FORNERIA_MCP_TOKEN` dans l'environnement.

**Claude Desktop** — l'UI des connecteurs ne sait pas encore poser un en-tête
statique (elle ne propose qu'OAuth). Le bridge `mcp-remote` s'en charge, dans
`~/Library/Application Support/Claude/claude_desktop_config.json` :

```json
{
  "mcpServers": {
    "forneria": {
      "command": "npx",
      "args": ["-y", "mcp-remote@latest", "https://forneria.fr/api/mcp",
               "--header", "Authorization:${AUTH}"],
      "env": { "AUTH": "Bearer forn_mcp_…" }
    }
  }
}
```

L'en-tête **doit** passer par une variable d'environnement : `mcp-remote`
découpe ses arguments sur les espaces, et `"Authorization: Bearer x"` en un
seul argument ne marche pas. C'est la demi-heure classique.

## L'auth

Jeton statique `MCP_TOKEN`, comparé en temps constant, exactement la posture de
`CRON_SECRET` : **qui le porte est l'admin plateforme**. Tant qu'il est vide, la
route répond 401 à tout le monde — c'est voulu, les tables `content_*`,
`prospect`, `prospect_contact`, `prospect_lead`, `blog_post`,
`blog_post_attachment` et `blog_guideline` n'ont aucune policy RLS.

Scopes annoncés : `forneria:contenu`, `forneria:prospection`, `forneria:blog`.
Le jeton étant unique, ils décrivent plus qu'ils ne filtrent.

Rotation : changer la variable dans Vercel et redéployer.

## Ce qui ne passe PAS par le MCP

À dire plutôt qu'à contourner (`prospection-tools.ts:11-19`) :

- **la recherche assistée de liens** — elle appelle SerpAPI puis Claude Haiku et
  se paie (~1,6 centime la passe, journalisée dans `platform_cost`). Depuis une
  skill : chercher soi-même, puis poser le lien avec `prospection_liens_lead` ;
- **les suppressions** et **l'envoi postal d'un courrier** — à la main dans le
  dashboard ;
- **l'import du classeur** de leads ;
- **la suppression d'un article de blog** — le dépublier avec
  `blog_statut_article` suffit presque toujours, et un article indexé qui
  disparaît laisse un 404 derrière lui.

## L'ordre du démarchage

Il est inscrit dans les instructions du serveur, et une skill ne doit pas
l'inventer autrement :

1. `prospection_taches` — ce qui est en retard ;
2. `prospection_facettes` — où reste-t-il du travail dans le vivier ;
3. **repérer les liens** : `prospection_liens_a_faire` → `prospection_liens_lead`,
   Instagram ET Facebook tranchés à chaque maison — le compte trouvé, ou le
   réseau dans `introuvable` (sans quoi la fiche revient en tête de file le
   lendemain) ;
4. **passage social** : s'abonner et aimer la dernière publication
   (`prospection_social_a_faire` → `prospection_social_fait`) ;
5. **la séquence de DM** : `prospection_dm_a_faire` dit ce qui est dû
   (relances, premiers DM, maisons à commenter) ; chaque message passe par
   `prospection_dm_brouillon` → envoi au navigateur → `prospection_dm_fait` ;
   une réponse se consigne avec `prospection_dm_reponse` ;
6. seulement ensuite, la conversation — par Pierre ;
7. après chaque échange : `prospection_journal` **et** poser la tâche suivante —
   une carte sans tâche en cours est une carte qu'on oublie.

## Catalogue — Prospection (25)

**Vivier, lecture**

| Outil | Ce qu'il rend |
|---|---|
| `prospection_vivier` | Recherche dans la Base (`q`, `departement`, `scores`, `segment`, `confiance`, `source`, `statut`, `tri`, `avec_telephone`, `motif_ecarte`, `page`). |
| `prospection_facettes` | Les compteurs : où reste-t-il du travail. |
| `prospection_lead` | La fiche complète d'un lead. |
| `prospection_motifs` | Le catalogue des motifs d'écartement (et en créer un). |

**Vivier, écriture**

| Outil | Effet |
|---|---|
| `prospection_liens_a_faire` | La file du repérage, et son **total** en première ligne : pizzerias (la réserve exclue), non écartées, dont **Instagram ou Facebook n'est ni connu ni cherché**, du plus chaud au plus froid — à score égal, les fiches déjà fouillées (un réseau manque) d'abord. Chaque ligne dit **quel réseau chercher**. `combien` (défaut 25, max 50), `departement`, `retenter` (repasser sur les réseaux cherchés en vain — sur demande de Pierre seulement). |
| `prospection_liens_lead` | Pose `site` / `instagram` / `facebook`, et/ou déclare `introuvable: ["instagram" \| "facebook"]`. Une chaîne vide efface et rend le réseau à la file. Un ré-import n'écrase pas. **Chaque réseau s'horodate séparément** (`ig_searched_at`, `fb_searched_at`) : la fiche ne sort de la file que quand les deux sont tranchés. Un `introuvable` exige `recherches_instagram` / `recherches_facebook` — les requêtes tapées dans l'application, dont **au moins une au nom seul, sans ville ni code postal** — sinon l'appel est refusé ; `rien_trouve` est retiré. **Deux réseaux introuvables écartent la fiche d'office**, motif « Aucun réseau social » (une carte au pipeline est laissée telle quelle). |
| `prospection_promouvoir` | Fait entrer des leads au kanban, dans l'ordre donné (le plus chaud en premier), 50 au plus. Un lead dont le nom **et** le code postal correspondent à une carte existante est **rattaché**, pas dupliqué. |
| `prospection_ecarter` · `prospection_reintegrer` | Écarter avec motifs, ou annuler. |

**Passage social**

| Outil | Effet |
|---|---|
| `prospection_social_a_faire` | La file, du plus chaud au plus froid, et son **total** en première ligne. `combien` (défaut 25, max 50), `departement`, `etat` (`todo` par défaut ; `partial` = la file de rattrapage, abonné mais rien d'aimé). |
| `prospection_social_fait` | Horodate `gestes: [ig_follow, ig_like, fb_follow, fb_like]`, `note` (≤ 200 signes, vide = effacer), `refaire`. |

**Séquence de DM**

| Outil | Effet |
|---|---|
| `prospection_dm_a_faire` | Les trois listes du jour — relances dues (J+3, J+8), premiers DM des maisons commentées la veille (avec la variante à écrire), maisons à commencer (le commentaire de la veille) — et les totaux. `combien` (défaut 5, max 10), `departement`. Met en pause les séquences à J+10. |
| `prospection_dm_brouillon` | `{ id, type: commentaire \| dm \| relance1 \| relance2, variante?, texte, citation }` — vérifie le texte AVANT l'envoi (variante C par défaut, la question : 200 signes, deux phrases — le fil de la veille, puis « Actuellement, vous prenez toutes les commandes au téléphone ? » —, une seule question, personne de présenté ; 380 signes et deux « ? » au plus pour A et B ; ni lien ni prix au premier DM, une question fermée à la fin, pas de mot de vendeur, jamais deux fois le même texte, **aucune garniture absente de `citation`** — ce qui a été lu mot pour mot, obligatoire pour un commentaire et un premier DM, `""` si la photo seule) et l'état de la fiche ; rend l'id du brouillon. |
| `prospection_dm_fait` | `{ brouillon }` : le message est parti — horodate, journal de la carte (créée au pipeline si besoin), tâche suivante. `{ id, echec }` : envoi impossible — note, brouillons abandonnés, pause de deux mois. |
| `prospection_dm_reponse` | `{ id, texte, quand?, prevenir? }` — une réponse lue dans la boîte : fin des relances, carte « en discussion », tâche « répondre dans l'heure », email à Pierre. |
| `prospection_dm_bilan` | Réponses pour 100 DM, par variante A/B/C, sur sept jours et en tout. |

**Kanban**

| Outil | Effet |
|---|---|
| `prospection_kanban` | Les cartes par étape. |
| `prospection_carte` | Une carte et son journal. |
| `prospection_creer_carte` · `prospection_modifier_carte` · `prospection_deplacer_carte` | |
| `prospection_journal` · `prospection_modifier_entree` | Consigner un échange, un événement ou une tâche. |
| `prospection_taches` · `prospection_tache_faite` | Ce qui est en retard, et le valider. |

## Catalogue — Contenu (14)

**Lire** — `contenu_doctrine` (les six types et toutes les règles, **à lire en
premier**), `contenu_planning`, `contenu_post`, `contenu_creneaux_libres`.

**Écrire** — `contenu_enregistrer_post` (⚠ **tous les champs fournis sont
écrits tels quels** : relire le post d'abord si on ne veut en changer qu'un),
`contenu_statut_post`, `contenu_supprimer_post`, `contenu_dupliquer_post`,
`contenu_generer_mois`, `contenu_attacher_visuels` (ajoute **en fin de liste**,
l'ordre fait foi).

Les visuels ne sont pas pilotés par `contenu_enregistrer_post` : un
enregistrement ne doit jamais les effacer par omission.

**Produire la planche** — `contenu_brief_planche` rend en un appel la consigne
d'édition, l'anatomie du type, le texte exact du post et les invariants de
design. Un canvas Claude Design est une surface de claude.ai, **pas un endpoint
programmable** : aucune API ne permet d'y écrire. Le brief sert à composer la
planche, puis à rattacher l'export.

**Publier** — `contenu_programmer_publication` (jour + heure de Paris, part sur
**les deux réseaux**), `contenu_annuler_publication`, `contenu_etat_publication`.
La programmation refuse un post qui n'est pas « Prêt », sans légende ou sans
visuel, **en disant ce qui manque** — le contrôle a lieu à la programmation, pas
à l'envoi.

La skill `post-social` ne va **pas** jusque-là : elle s'arrête aux écritures, et
la planche, l'export et la programmation se font dans `/dashboard/contenu`. Ces
outils restent exposés pour qui en a besoin.

## Catalogue — Blog (10)

L'ordre de travail, inscrit dans les instructions du serveur :

`blog_doctrine` → `blog_articles` (voir ce qui existe et à quoi se lier) →
`blog_enregistrer_article` (il crée **en brouillon**) → les visuels
(`blog_graphique`, `blog_schema`, `blog_importer_image`) → `blog_article` pour
relire l'analyse SEO → `blog_statut_article` pour publier ou programmer.

**Pour enrichir, dans cet ordre :** un tableau quand ce sont des chiffres (du
texte que Google indexe) · `blog_graphique` quand c'est la forme qui parle ·
`blog_schema` pour un flux ou un comparatif que tu dessines toi-même.

> ⚠️ **Jamais un schéma en PNG base64 dans `blog_importer_image`.** Une
> data-URL, c'est ~30 000 caractères que le modèle écrit un par un — lent, cher,
> et ça ne s'accélère pas. Le même schéma en SVG fait 1 à 4 ko ; un graphique
> passé en données fait 200 caractères. Garde la data-URL pour une vraie image
> raster qu'on ne peut pas redessiner, et préfère alors une URL https.

| Outil | Ce qu'il fait |
|---|---|
| `blog_doctrine` | À qui l'on parle, la forme d'un article, les sept critères SEO, **et le vocabulaire HTML autorisé**. À lire en premier. |
| `blog_articles` | Ce qui existe — et à quoi se lier. |
| `blog_article` | Un article en détail, avec son analyse SEO. |
| `blog_enregistrer_article` | Sans `id` : crée **en brouillon** et rend l'identifiant. Avec `id` : ne modifie **que les champs fournis** (contrairement à `contenu_enregistrer_post`). |
| `blog_statut_article` | `publie` · `brouillon` · `programme` (+ `quand`). Le seul geste qui décide de ce que le public voit. |
| `blog_importer_image` | Télécharge, vérifie, redimensionne à 1600 px, ré-encode en WebP, range dans le stockage Forneria, rend l'URL (et le `<figure>` prêt à coller avec `legende`). |
| `blog_graphique` | Des données (`type`, `titre`, `points`, `unite`, `source`) → un graphique SVG à la charte, **vivant sur la page** (valeur au survol, entrée animée) : le bloc rendu porte les chiffres dans `data-forneria-chart`, à coller entier. `barres` · `barres_horizontales` · `lignes` · `camembert`. |
| `blog_schema` | Un SVG **écrit en texte** → vérifié et rangé : flux, comparatif, anatomie. |
| `blog_generer_couverture` | **PAYANT** — le seul outil du serveur qui appelle un modèle. Image 1536 × 768 (le cadre 2:1 de la couverture), en illustration à aplats à la charte : tu ne donnes que le sujet. |
| `blog_piece_jointe` | Ajouter ou retirer une pièce jointe. |

Quatre pièges que les descriptions d'outils énoncent, et qu'une skill ne doit
pas redécouvrir :

- **Le HTML hors vocabulaire est REFUSÉ**, sans rien enregistrer, en disant quoi
  corriger — parce que l'éditeur du dashboard l'effacerait en silence à la
  relecture. Ce n'est pas un nettoyage, c'est un refus.
- **`blog_importer_image` est un passage obligé.** Une URL extérieure fait
  planter le rendu de la couverture ; une image en data-URL disparaît du corps
  dès que l'article est rouvert. Jamais d'URL trouvée sur le web en
  `couverture_url`.
- **Changer le slug d'un article publié** casse son URL et son référencement.
- **Un article déjà publié ne se programme pas** : le repasser en brouillon
  d'abord. `published_at` n'est jamais remis à zéro, même après dépublication.

`blog_generer_couverture` : une seule fois par article, et seulement si aucune
image existante ne convient. Toutes les couvertures du blog sont des
**illustrations imprimées en aplats** — une sérigraphie à quatre encres, jamais
une photo — bâties sur une ou deux formes principales prises dans le quotidien
d'un gérant. Le paramètre `scene` ne porte QUE le sujet et sa disposition : la
technique, la palette, le cadrage et le rendu sont ajoutés côté serveur et ne
se négocient pas. Jamais de texte ni de logo (un modèle d'image écrit mal, et
un titre incrusté doublonnerait celui de la page — le risque est d'autant plus
grand ici qu'une affiche appelle du lettrage), jamais de personne, et jamais
une pizza en gros plan — ça, c'est une photo de carte.

Ne pas publier un article dont `blog_article` laisse des critères SEO ouverts.

## Le ton, inscrit dans le serveur

> Jamais de mépris pour le métier ou la clientèle d'un pizzaiolo. On valorise ce
> qu'il fait déjà, Forneria vient en plus, pas en remplacement.

Voir `voix-forneria.md`.
