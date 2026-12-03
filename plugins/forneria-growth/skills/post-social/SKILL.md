---
name: post-social
description: Écrire un ou plusieurs posts Instagram/Facebook pour le compte Forneria à la doctrine du compte, en proposant un lot d'angles avant d'écrire, puis en posant les posts en base. Déclencher sur « post Instagram », « post Facebook », « publication Forneria », « contenu social », « planning éditorial », « une punchline », « un carrousel », « P1 P2 P3 P4 P5 P6 », « plusieurs posts », « les posts de la semaine », « remplis le mois », ou toute demande de contenu pour le compte de la plateforme.
---

# Des posts pour le compte Forneria

## Ce que fait cette skill

Le geste qui manque aujourd'hui : **proposer plusieurs angles avant d'écrire**,
au lieu d'arriver avec une seule phrase à prendre ou à laisser. Ensuite,
dérouler jusqu'à la base : créneaux → angles → texte → enregistrement.

Elle sait traiter **plusieurs posts sur plusieurs dates en une passe** — c'est le
cas courant, le planning se remplit par séries, pas post par post.

Elle **s'arrête quand les posts sont en base**. Le visuel, l'export et la
programmation se font dans `/dashboard/contenu`, à la main : l'interface est
faite pour ça et le fait mieux.

Le compte visé est celui de **la plateforme Forneria**, jamais celui d'une
pizzeria cliente (voix différente, et rien n'est exposé en MCP côté tenant).

## Pré-requis

- Le serveur MCP `forneria` répond (`FORNERIA_MCP_TOKEN` posé) — voir le README.

## À lire avant d'agir

| Référence | Pourquoi |
|---|---|
| **`contenu_doctrine`** (l'outil, pas une fiche) | **Toujours en premier.** Les six types et toutes les règles y sont la référence vivante. |
| `../../references/types-de-posts.md` | La carte des six types, les cadences, les statuts. |
| `../../references/voix-forneria.md` | Le test « gérant à gérant », les cinq règles rouges, la forme. |
| `../../references/argumentaire.md` | Quel argument porte, dans quel ordre — la matière des punchlines. |

## Les valeurs qui font foi ici

| Règle | Valeur |
|---|---|
| Angles proposés avant d'écrire | **N + 2** pour N posts, jamais zéro |
| Légende | 2200 signes au plus, **aucun lien** |
| Carrousel | 10 éléments au plus |
| Créneaux | lundi, mercredi, vendredi — `Europe/Paris` |

## Étape 1 — La doctrine

`contenu_doctrine`, avant tout le reste. Elle rend les six fiches types — job,
fond, cadence, format, anatomie du visuel, règles de copy, exemples, guidance de
légende — puis les règles de cadrage, les invariants et les règles rouges.

Elle s'édite depuis `/dashboard/contenu` sans redéploiement : **c'est elle qui
fait foi**, pas les fiches de `references/`, et rien ne s'écrit contre elle.
`contenu_doctrine { type_id: "P3" }` pour n'en relire qu'une.

## Étape 2 — Les créneaux et les cadences

```
contenu_creneaux_libres { mois: "2026-09" }
contenu_planning
```

Le premier donne les lundis/mercredis/vendredis encore libres du mois, le second
ce qui est déjà posé, les posts en retard et l'autonomie du planning.

**Prendre autant de créneaux qu'il y a de posts demandés**, dans l'ordre du
calendrier, à partir du plus proche encore libre. Si le mois n'en offre pas
assez, `contenu_generer_mois` crée le mois suivant. « Trois posts » sans plus de
précision veut dire les trois prochains créneaux libres — le dire, ne pas le
deviner en silence.

**Compter soi-même les cadences.** Aucun outil ne rend « P4 : 2/2 » : c'est le
`monthlyTarget` de chaque type, lu dans la doctrine, confronté aux posts du mois
rendus par `contenu_planning` — **plus ceux du lot en cours**, sans quoi on
propose trois P1 pour une cadence de trois et on la crève d'un coup. Un type
dont la cadence est atteinte **se propose quand même**, suffixé « cadence pleine
ce mois » — c'est Pierre qui tranche, pas la skill.

Annoncer les créneaux visés et l'état des cadences **avant** de proposer quoi
que ce soit.

## Étape 3 — Le lot d'angles

L'étape à ne jamais escamoter : c'est la raison d'être de cette skill.

Pour N posts : **N + 2 angles**, un par ligne, chacun **rattaché à une date**,
chacun annonçant le type qu'il appelle et ce qu'il met en jeu. Les deux angles
en trop sont la marge d'arbitrage — Pierre en retire, en remplace, en déplace.
Le type sort des angles, il ne les précède pas.

```
Créneaux libres : lun. 7, mer. 9, ven. 11 septembre — 3 posts, 5 angles.

**A — ven. 11 · P1 · punchline**  « Le téléphone sonne pendant le coup de feu. »
   Met en jeu : le miroir. Aucun produit, arrête le pouce.

**B — lun. 7 · P3 · le calcul**  Le dessert proposé à chaque commande, 40 soirs.
   Met en jeu : la démonstration. Refaisable à l'écran.

**C — mer. 9 · P4 · objection**  « J'ai déjà Uber. » → « Justement. »
   Met en jeu : le désamorçage avant DM.

**D — mer. 9 · P2 · la preuve**  L'écran cuisine pendant un rush de 20 h.
   Met en jeu : ce que Forneria fait, montré plutôt que dit.

**E — lun. 7 · P6 · le visage**  Pourquoi j'ai écrit ce logiciel-là.
   Met en jeu : la confiance. Cadence pleine ce mois.

Tu retires, tu remplaces, tu déplaces — j'écris ensuite.
```

Le lot doit **se tenir comme une série** : sur la période, les types varient, les
entrées varient, et deux angles qui disent la même chose n'en font qu'un. La
matière vient de l'argumentaire et des objections réellement entendues en
prospection — une objection imaginée sonne faux.

Un seul post demandé retombe sur le cas simple : **trois angles pour une date**.

**Attendre l'arbitrage.** Ne rédiger aucune phrase de visuel avant.

## Étape 4 — Rédiger

La phrase du visuel suit les **règles de copy du type choisi** : elles vivent
dans la doctrine, avec leurs longueurs et leurs interdits, et elles ne se
recopient pas ici.

La légende, elle, obéit toujours aux mêmes contraintes : 2200 signes au plus,
**aucun lien** (il est en bio), prix en HT, guillemets français « » et tiret
cadratin —. Un post = une idée : pas deux arguments, pas de liste à puces dans
le visuel.

Sur un lot, **chaque post s'écrit pour lui-même** : pas de phrase recyclée d'un
créneau à l'autre, pas de légende passe-partout déclinée trois fois. Une série
se tient par ses angles, pas par ses tournures.

Avant de montrer quoi que ce soit, relire au test « gérant à gérant » : est-ce
qu'un gérant dirait cette phrase à un autre gérant ? Sinon, réécrire.

## Étape 5 — Enregistrer

**Un appel par post**, dans l'ordre des dates :

```
contenu_enregistrer_post {
  jour: "2026-09-07", type_id: "P3", phrase: "…", legende: "…",
  note_visuel?: "…", format?: "carrousel", slides?: [{ n: 1, label: "…" }]
}
```

Sans `id`, il crée et rend l'identifiant ; le statut par défaut est « À faire ».

⚠ **Tous les champs fournis sont écrits tels quels.** Pour ne corriger qu'un mot
plus tard : relire d'abord avec `contenu_post`, puis tout renvoyer, sinon les
champs omis sont vidés. Les visuels font exception — ils ne se pilotent que par
`contenu_attacher_visuels` et un enregistrement ne les efface jamais.

Le format est **hérité** si on ne le déclare pas : des slides décrites en font un
carrousel, sinon c'est le format du type. Une animation, elle, se déclare et
demande un `storyboard`.

**Récapituler à la fin** : une ligne par post — date, type, identifiant rendu,
phrase. C'est ce tableau qui permet de retrouver les posts dans le dashboard.

## La main passe au dashboard

Les posts sont en base, au statut « À faire ». **Ici, la skill s'arrête.**

La suite se fait dans `/dashboard/contenu`, à la main : composer le visuel de
chaque planche, l'exporter, déposer les fichiers sur le post (il passe seul en
« Prêt » quand il a tous ses visuels), puis le programmer. L'envoi part sur **les
deux réseaux** — la Page Facebook et le compte Instagram qui lui est rattaché — à
14:30 heure de Paris par défaut, et le cron d'envoi passe toutes les cinq minutes.

La programmation refuse un post qui n'est pas « Prêt », sans légende ou sans
visuel, **en disant ce qui manque** : c'est là que le contrôle a lieu, pas à
l'envoi.

## Garde-fous

- **Un post = une idée.** Pas deux arguments, pas de liste à puces dans le
  visuel : chaque post organique est un créa testable en payant.
- **Les cinq règles rouges** ne se négocient pas — en particulier : aucun
  témoignage non consenti (les `fallbackTestimonials` du code sont des exemples,
  pas des avis), aucun pourcentage attribué à une plateforme nommée, le « +15 % »
  est un mécanisme et non un résultat, accord écrit pour toute pizzeria
  reconnaissable, prix toujours en HT.
- **Jamais de mépris pour le métier ou la clientèle d'un pizzaiolo.**
- **Lisible en vignette, sans zoom** : le pizzaiolo regarde la grille, pas les
  posts.
- **Ne jamais choisir à la place de Pierre.** Le lot se propose, il s'arbitre.
- **Ne jamais enregistrer un post dont l'angle n'a pas été retenu.**

## Ce que la skill ne fait pas

- Elle ne compose **pas la planche**, ne rattache **pas les visuels** et ne
  **programme rien** : tout cela se fait dans `/dashboard/contenu`. Les gabarits
  de planche, pour mémoire, sont rangés hors ligne dans `../../gabarits/`.
- Elle n'écrit **pas pour le compte d'une pizzeria cliente** : c'est la voix
  vitrine, une autre affaire, et rien n'en est exposé en MCP.
- Elle ne fait **pas de publicité payante** : elle prépare des créas testables,
  elle ne les met pas en boost.
- Elle ne **supprime pas** un post — le statut « abandonné » garde la trace.
- Elle n'écrit **jamais en SQL** : toutes les écritures passent par le MCP
  `forneria`, qui applique les invariants du noyau `content-store.ts`.

## Pour aller plus loin

- `../../references/mcp-forneria.md` — le catalogue `contenu_*` et ses pièges.
- `../../references/types-de-posts.md` — les cadences, les statuts, la
  publication Meta.
- `../../references/design-forneria.md` — les invariants de planche, pour relire
  un visuel composé dans le dashboard.
