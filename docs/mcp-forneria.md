# Brancher Claude Desktop sur Forneria

Forneria expose un serveur MCP à `/api/mcp`. Il ouvre trois espaces de travail,
par la même porte et avec le même jeton :

| Espace | Préfixe | Ce qu'on y fait |
|---|---|---|
| **Contenu** | `contenu_*` | Le planning éditorial Instagram : la doctrine, les trous du planning, l'écriture des posts, les briefs de planche, la programmation des publications. |
| **Prospection** | `prospection_*` | Le vivier de ~6 000 pizzeries, le passage social qui précède un DM, le kanban et son journal. |
| **Blog** | `blog_*` | Les articles de `forneria.fr/blog`, le canal SEO d'acquisition : doctrine, rédaction, images, publication. |

Le serveur ne pense pas : il donne le contexte et il enregistre. Le cerveau,
c'est Claude Desktop. **Un seul outil de tout le serveur appelle un modèle et se
paie** — `blog_generer_couverture`, et sa description le dit en premier mot.
Tous les autres sont gratuits à faire tourner.

---

## 1. Le jeton

Un seul jeton, même posture que `CRON_SECRET` : celui qui le porte est l'admin
plateforme.

```bash
echo "forn_mcp_$(openssl rand -hex 24)"
```

- en local : dans `.env.local`, `MCP_TOKEN=forn_mcp_…`
- en production : dans les variables d'environnement Vercel, puis redéployer

Tant que `MCP_TOKEN` est vide, la route répond 401 à tout le monde — c'est
voulu : les tables `content_*` n'ont aucune policy RLS.

## 2. La configuration de Claude Desktop

Claude Desktop ne sait pas encore poser un en-tête statique sur un connecteur
distant (son UI ne propose qu'OAuth). Le bridge `mcp-remote` s'en charge :

`~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "forneria": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote@latest",
        "https://forneria.fr/api/mcp",
        "--header", "Authorization:${AUTH}"
      ],
      "env": { "AUTH": "Bearer forn_mcp_…" }
    }
  }
}
```

Deux détails qui coûtent une demi-heure si on les rate :

- l'en-tête passe par une **variable d'environnement**, parce que `mcp-remote`
  découpe ses arguments sur les espaces — `"Authorization: Bearer x"` en un
  seul argument ne marche pas ;
- pour travailler contre le dev local, remplacer l'URL par
  `http://localhost:3100/api/mcp`.

Redémarrer Claude Desktop, puis vérifier que les outils `contenu_*`
apparaissent.

Le jour où l'UI des connecteurs acceptera un en-tête statique, le bridge `npx`
disparaîtra sans rien changer côté Forneria — c'est le même serveur.

## 3. Vérifier sans Claude

```bash
TOK=$(grep '^MCP_TOKEN=' .env.local | cut -d= -f2)

curl -s -X POST http://localhost:3100/api/mcp \
  -H "Authorization: Bearer $TOK" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Sans l'en-tête, la même requête doit rendre `401`.

La réponse arrive en **SSE** : chaque ligne utile est préfixée `data: `. Un petit
helper évite de relire du JSON collé sur une ligne, et sert aussi à appeler un
outil :

```bash
MCP=http://localhost:3100/api/mcp
call() {
  curl -s -X POST "$MCP" \
    -H "Authorization: Bearer $TOK" \
    -H "Content-Type: application/json" \
    -H "Accept: application/json, text/event-stream" \
    -d "$1" | sed -n 's/^data: //p' | jq -r '.result.content[0].text // .'
}

call '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"blog_doctrine","arguments":{}}}'
```

---

## Les outils du contenu

### Lire

| Outil | Ce qu'il rend |
|---|---|
| `contenu_doctrine` | Les six types de posts et toutes les règles. À lire en premier. |
| `contenu_planning` | Les posts d'une fenêtre, les retards, l'autonomie du planning. |
| `contenu_post` | Un post en détail : phrase, légende, slides, storyboard, visuels, envoi. |
| `contenu_creneaux_libres` | Les lundis / mercredis / vendredis encore libres d'un mois. |

### Écrire

| Outil | Effet |
|---|---|
| `contenu_enregistrer_post` | Crée ou remplace un post. **Tous les champs fournis sont écrits tels quels** — relire le post d'abord si on ne veut en changer qu'un. |
| `contenu_statut_post` | Change le seul statut. |
| `contenu_supprimer_post` · `contenu_dupliquer_post` | |
| `contenu_generer_mois` | Crée les lignes vides du mois suivant, aux cadences lues en base. |
| `contenu_attacher_visuels` | Ajoute des visuels en fin de liste (l'ordre fait foi). |

Les visuels ne sont pas pilotés par `contenu_enregistrer_post` : un
enregistrement ne doit jamais les effacer par omission.

### Produire la planche

`contenu_brief_planche` rend, en un seul appel, la consigne d'édition,
l'anatomie de la planche du type, le texte exact du post et les invariants de
design (format, typographie, palette, signature).

Un canvas Claude Design est une surface de claude.ai, **pas un endpoint
programmable** : aucune API ne permet à Forneria d'y écrire. Le brief sert donc
à Claude à composer la planche lui-même, puis à rattacher l'export avec
`contenu_attacher_visuels`.

### Publier

| Outil | Effet |
|---|---|
| `contenu_programmer_publication` | Met le post en file pour un jour et une heure (Paris). Il partira sur **les deux réseaux**. |
| `contenu_annuler_publication` | Le retire de la file. |
| `contenu_etat_publication` | Ce qui est en file, parti sur chaque réseau, ou en échec — et pourquoi. |

La programmation refuse un post qui n'est pas « Prêt », sans légende ou sans
visuel, **en disant ce qui manque**. Ce contrôle a lieu à la programmation, pas
au moment de l'envoi.

---

## Les outils de la prospection

Le démarchage des pizzerias partenaires. **La Base** est le vivier d'environ
6 000 fiches extraites de Google Places et appariées SIRENE ; **le kanban** est
la liste de travail, quelques dizaines de cartes.

Une session commence par `prospection_taches` (ce qui est en retard) puis
`prospection_facettes` (où reste-t-il du travail dans le vivier). L'ordre du
démarchage ne change pas : repérer les liens → passage social (s'abonner, aimer
la dernière publication) → la séquence de DM (commentaire de la veille, premier
DM, deux relances) → seulement ensuite la conversation.

| Outil | Ce qu'il fait |
|---|---|
| `prospection_vivier` · `prospection_facettes` | Chercher dans la Base, et ses compteurs en un appel. |
| `prospection_lead` · `prospection_liens_lead` | La fiche d'un lead ; enregistrer son site, son Instagram, son Facebook. |
| `prospection_social_a_faire` · `prospection_social_fait` | La file du passage social (`etat: "partial"` pour rattraper les likes manquants), et l'horodatage par réseau. |
| `prospection_dm_a_faire` · `prospection_dm_brouillon` · `prospection_dm_fait` · `prospection_dm_reponse` · `prospection_dm_bilan` | La séquence de DM Instagram : ce qui est dû aujourd'hui (relances J+3 / J+8, premiers DM, maisons à commenter), le texte vérifié avant l'envoi, l'horodatage après, la réponse consignée (email à Pierre), le bilan par variante. La synchro Meta (`/api/cron/instagram-dm-sync`) consigne les réponses d'elle-même quand l'app a l'accès avancé à `instagram_manage_messages`. |
| `prospection_promouvoir` · `prospection_ecarter` · `prospection_reintegrer` · `prospection_motifs` | Faire entrer au kanban, écarter avec motif, annuler une mise à l'écart. |
| `prospection_kanban` · `prospection_carte` · `prospection_creer_carte` · `prospection_modifier_carte` · `prospection_deplacer_carte` | Le pipeline et ses cartes. |
| `prospection_journal` · `prospection_modifier_entree` · `prospection_taches` · `prospection_tache_faite` | Consigner, corriger, et tenir les tâches à jour. |

Après chaque échange, consigner **et** poser la tâche suivante : une carte sans
tâche en cours est une carte qu'on oublie.

Ne passent pas par ce serveur : la recherche assistée de liens (elle appelle un
modèle et se paie — cherche toi-même, puis pose le lien), l'import d'un
classeur, les suppressions et l'envoi postal.

---

## Les outils du blog

L'ordre de travail : `blog_doctrine` → `blog_articles` (voir ce qui existe et à
quoi se lier) → `blog_enregistrer_article` (il crée en brouillon) →
`blog_importer_image` pour la couverture → `blog_article` pour relire l'analyse
SEO → `blog_statut_article` pour publier ou programmer.

### Lire

| Outil | Ce qu'il rend |
|---|---|
| `blog_doctrine` | La doctrine lue en base (cadrage, structure, cibles SEO, règles rouges), les six catégories, le vocabulaire HTML et la règle des images. À lire en premier. |
| `blog_articles` | Tous les articles avec leur état, leur score SEO, leur maillage — et les publiés que personne ne cite. |
| `blog_article` | Un article en détail : méta, analyse SEO critère par critère, maillage entrant et sortant, images du corps, pièces jointes, corps HTML. |

### Écrire

| Outil | Effet |
|---|---|
| `blog_enregistrer_article` | Sans `id`, crée **en brouillon**. Avec `id`, ne modifie **que les champs fournis**. La couverture n'est jamais effacée par omission. |
| `blog_statut_article` | `publie` · `brouillon` · `programme` (avec `quand`, heure de Paris). Un seul outil pour les quatre gestes. |
| `blog_importer_image` | URL https ou data-URL → réhébergée en WebP 1600 px, rend l'URL publique (et le `<figure>` prêt à coller si on donne une légende). |
| `blog_graphique` | Des chiffres → un graphique à la charte Forneria (barres, barres horizontales, courbe, camembert), **vivant sur la page** : le bloc rendu porte les données dans `data-forneria-chart`, et l'article le redessine en SVG interactif. |
| `blog_schema` | Un SVG écrit par Claude → vérifié et rangé : flux, comparatif, anatomie. |
| `blog_generer_couverture` | **PAYANT.** Génère une couverture 1536 × 768 et la range dans le stockage. La grammaire visuelle (illustration sérigraphiée en aplats, sur papier crème) est imposée côté serveur par `blog-image-prompt.ts` : `scene` ne porte que le sujet. Journalisé dans `platform_cost` (`kind = 'blog-cover'`). |
| `blog_piece_jointe` | `ajouter` / `retirer` les fichiers téléchargeables de fin d'article. |

**Il n'y a pas d'outil de suppression d'article**, et c'est voulu : un article
indexé qui disparaît laisse un 404. Dépublier suffit presque toujours ; la
suppression se fait à la main dans le dashboard.

### Enrichir un article : tableau, graphique, schéma

Trois moyens, dans cet ordre de préférence :

1. **Un tableau.** Pour des chiffres, c'est presque toujours le meilleur choix :
   c'est du texte que Google indexe, ça se lit au lecteur d'écran, et le rendu
   public l'enveloppe dans un conteneur qui défile sur mobile.
2. **`blog_graphique`** quand c'est la *forme* qui parle — une progression, un
   écart, une répartition. Claude ne fournit que les données ; la palette, la
   typographie, les axes et les marges sont tenus dans `blog-chart.ts`, pour que
   tous les graphiques du blog se ressemblent. Les graduations tombent sur des
   nombres ronds, et une série se trace d'une seule couleur : la couleur porte
   du sens, elle ne décore pas.
   Le bloc rendu porte **les données** en plus de l'image (`data-forneria-chart`
   sur le `<figure>`) : la page publique s'en sert pour redessiner le graphique
   avec `buildChartModel` — la même géométrie que le SVG stocké — et y ajouter
   la valeur au survol, la mise en avant de la marque visée et l'entrée animée.
   Le rendu reste serveur : les valeurs sont dans le HTML initial, l'image
   demeure le repli si l'attribut est perdu.
3. **`blog_schema`** pour tout le reste — un flux, un comparatif avant/après,
   une anatomie. Claude écrit le SVG, `blog-svg.ts` le vérifie avant qu'il
   touche le stockage.

Les trois acceptent une `legende` et rendent le `<figure><img><figcaption>`
tout prêt : la légende est du texte que Google lit, contrairement à ce qui est
*dessiné* dans l'image. C'est là que se met la source des chiffres.

**Pourquoi du SVG.** Claude Desktop ne sait pas produire un binaire, mais il
écrit du SVG en texte, et très bien. Le SVG a en prime les qualités qu'une
capture n'a pas : net à tout zoom, quelques kilo-octets, et son texte reste du
texte. Il est stocké tel quel pour le corps ; `pour_couverture: true` produit
**en plus** un WebP, parce que la couverture passe par `next/image`, qui ne sert
pas de SVG.

**Ce que le nettoyage refuse** (`normalizeBlogSvg`) : `<script>`,
`<foreignObject>`, les animations SMIL, les images imbriquées, les gestionnaires
`on…`, les références externes et les `<style>` qui chargent une police
au-dehors. Un SVG en `<img>` s'exécute déjà en mode restreint — mais le même
fichier ouvert directement dans un onglet n'a pas ce garde-fou, et on ne stocke
que du balisage qu'on a relu.

### Poser un fichier sans passer par le modèle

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

### Pourquoi le corps est validé

Ce n'est pas une question de sécurité — seul l'admin écrit ici. C'est une
question de **fidélité**.

Le corps est relu par TipTap dès qu'un humain rouvre l'article dans
`/dashboard/blog`, et ce qui sort du vocabulaire de l'éditeur disparaît alors
**sans aucune erreur** : un `<table>` est aplati en paragraphes, et une image en
data-URL est purement supprimée (`@tiptap/extension-image` est configurée
`allowBase64: false`). Un article écrit par le MCP serait donc amputé au premier
passage d'un humain.

C'est pour cette raison que l'éditeur a reçu **l'extension table** et une
**image légendée** (`CaptionedImage`) en même temps que le MCP a su les écrire :
ce qu'un article peut contenir se décide dans `BlogEditor.tsx`, et la validation
du MCP ne fait que s'y aligner. Le test
`BlogEditor.roundtrip.test.ts` charge dans un vrai éditeur tout ce que
`blog-html.ts` autorise et vérifie que rien ne tombe — s'il casse, ce n'est pas
lui qu'il faut corriger, c'est que le vocabulaire a dépassé ce que l'éditeur
sait relire.

`normalizeBlogHtml` (`src/lib/forneria/blog-html.ts`) tient donc deux registres :
il **nettoie en silence** ce qui ne porte pas de sens (`style`, `class`, `id`,
commentaires) et **refuse en nommant le fautif** ce qui en porte (balise hors
vocabulaire, `<h1>` dans le corps, `href` en `javascript:`, image non hébergée).

La validation vit dans `blog-tools.ts` et **pas** dans le noyau : le noyau sert
aussi le dashboard, et y poser le contrôle rendrait insauvegardable un vieil
article contenant du collé-hors-éditeur — pour le protéger d'un problème qu'il
n'a pas. Le jour où un audit confirme que tous les articles en base passent, le
contrôle peut descendre d'un cran.

### Pourquoi les images sont réhébergées

Trois raisons, dans l'ordre de gravité :

- la couverture est rendue par `next/image`, qui **refuse tout hôte absent des
  `remotePatterns`** de `next.config.ts` : une URL trouvée sur le web fait
  planter le rendu de l'article ;
- dans le corps, une image en data-URL est effacée par l'éditeur (ci-dessus) ;
- une image restée chez un tiers meurt à la première rotation de son hébergeur,
  en silence, sur un canal SEO.

`blog_importer_image` télécharge (15 s de délai, 10 Mo au plus), vérifie le type
réel d'après les octets, redimensionne à 1600 px, ré-encode en WebP et range
sous `platform/blog/` — le même dossier que les envois du navigateur.

⚠️ **Les data-URLs sont plafonnées à 3 Mo** d'octets bruts. Ce n'est pas une
limite métier : une fonction Vercel plafonne le corps d'une requête autour de
4,5 Mo, et `bodySizeLimit` de `next.config.ts` ne vaut que pour les server
actions. Au-delà, passer une URL https.

### La doctrine est en base

Les règles de rédaction vivent dans la table `blog_guideline` et s'éditent dans
l'onglet **Règles** de `/dashboard/blog` — pas dans le code. Une règle changée
s'applique au prochain article, sans redéploiement. C'est le même modèle que
`content_guideline` pour l'espace Contenu.

---

## Comment la publication marche vraiment

Un post programmé part sur **les deux réseaux de Forneria** : la Page Facebook
et le compte Instagram qui lui est rattaché.

Facebook sait publier en différé nativement, Instagram non. On ne se sert pas de
la programmation Facebook : deux horloges, ce serait un post qui part d'un côté
et pas de l'autre. Le cron `/api/cron/meta-publish` tourne toutes les 5 minutes,
prend ce qui est dû, envoie Facebook (un appel), puis Instagram (conteneur →
attente → publication), et passe le post en « Publié ».

Ce qu'il faut savoir :

- **Une seule liaison** — le bandeau du haut de l'onglet Contenu relie la Page
  Forneria via *Facebook Login for Business*. Le compte Instagram vient avec,
  parce qu'il est rattaché à la Page ; il n'y a rien à autoriser deux fois.
- **Deux couples de clés dans la même app Meta.** `FACEBOOK_APP_ID` /
  `FACEBOOK_APP_SECRET` sont ceux du tableau de bord de l'app et servent à la
  publication. `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET` sont l'ID et la clé
  **Instagram**, d'un autre écran, et ne servent qu'au parcours des pizzerias
  (lecture de leur feed). Les intervertir est l'erreur classique.
- **Pas d'App Review** pour publier sur ses propres page et compte, tant qu'on a
  un rôle sur l'app.
- **JPEG obligatoire** — Instagram n'accepte que ça, Facebook refuse le WebP.
  Les planches sortent en PNG ou WebP : elles sont converties à la publication
  et réhébergées, l'original n'est pas touché. Le second réseau réutilise la
  conversion du premier.
- **Les vidéos prennent du temps côté Instagram** — un conteneur peut mettre
  plusieurs minutes. L'envoi reste en « Envoi en cours » et le tick suivant
  reprend là où il s'était arrêté. Facebook, lui, est déjà parti.
- **Les limites de Meta** — 10 éléments par carrousel, 100 publications
  Instagram par 24 h glissantes, un conteneur expire au bout de 24 h.
- **Un échec n'abîme rien, et ne double rien** — chaque réseau garde sa trace
  (`fb_post_id`, `ig_media_id`). Un envoi rejoué ne refait que le réseau
  manquant. Le post repasse en « Échec » avec sa raison, reste « Prêt », et se
  reprogramme.
- **Un post déjà parti se REPROGRAMME** — la faute d'orthographe repérée trop
  tard. Ni Instagram ni Facebook ne savent corriger la légende d'un post en
  ligne : le bouton « Reprogrammer » du dashboard retire les publications tout
  de suite (`DELETE` sur les deux réseaux) et remet le post dans la file pour
  la date demandée, avec la légende corrigée. Le retrait est immédiat et pas
  différé jusqu'au renvoi — laisser en ligne quelques heures un post qu'on sait
  fautif est exactement ce qu'on veut éviter. Ce qui se perd avec l'ancien
  post : ses J'aime, ses commentaires, son permalien. D'où la confirmation
  exigée avant. Le retrait Instagram n'existe que sur le chemin *Facebook
  Login*, celui de Forneria ; il se fait réseau par réseau, et si le second
  refuse, la base dit la vérité sur ce qui reste en ligne et une seconde
  tentative ne redemande que ce qui manque.
- **Le retrait Instagram demande sa propre permission** — `instagram_manage_contents`,
  que publier ne donne pas. Sans elle Meta répond « (#10) Insufficient
  permissions » sur le `DELETE` ; la modale de reprogrammation prévoit alors le
  retrait à la main.
- **Toute permission demandée doit être AJOUTÉE au cas d'utilisation de l'app**
  (tableau de bord Meta → Cas d'utilisation → Personnaliser → Autorisations et
  fonctionnalités → « Ajouter »), sinon la fenêtre de connexion refuse en bloc
  (« Invalid Scopes », montré au développeur seulement) et aucune reconnexion
  n'aboutit — c'est ce qui a bloqué du 03/09 au 22/09/2026 avec
  `instagram_manage_contents`. Avec `FACEBOOK_LOGIN_CONFIG_ID`, c'est la
  configuration de connexion qui porte la liste. Un jeton déjà émis ne gagne
  jamais une permission : il faut **refaire la liaison** depuis l'onglet Contenu.
- **La messagerie Instagram (lecture des DM de prospection)** demande
  `instagram_manage_messages` et `pages_manage_metadata` ;
  `/api/platform/meta/connect?messagerie=non` relie sans elles pour ne jamais
  laisser la publication à l'arrêt.