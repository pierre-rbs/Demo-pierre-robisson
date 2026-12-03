# Les six types de posts

> **`contenu_doctrine` fait foi.** Les types s'éditent depuis
> `/dashboard/contenu` (onglet Types) : structure, règles de copy, exemples et
> consigne de légende peuvent changer sans redéploiement. Cette fiche donne la
> carte, pas le détail — le détail vient de l'outil.

Seed d'origine : `supabase/migrations/20260824120000_forneria_content.sql`.

| | Type | Le métier du type | Fond | Format | Cadence | Boostable |
|---|---|---|---|---|---|---|
| **P1** | La punchline | une phrase sur le problème, zéro produit. Le type qui arrête le pouce. | tomate `#C63D26` | statique | 3 / mois | oui |
| **P2** | La démonstration | des mockups de l'outil, annotés. Répond à « c'est du vent ou ça existe ? ». | crème `#F8F1E2` | carrousel | 2 / mois | oui |
| **P3** | Le calcul | un mécanisme d'argent, posé en chiffres. Transforme une intuition en décision. | encre `#141210` | statique | 1 / mois | oui |
| **P4** | L'objection | une phrase de pizzaiolo, une réponse en quatre mots. Désamorce avant la conversation. | basilic `#2F5D3A` | statique | 2 / mois | oui |
| **P5** | La vitrine | le site d'une pizzeria, redessiné en mockup. La projection : « ça, ce serait moi ». | dégradé trattoria | statique | 1 / mois | oui |
| **P6** | Le visage | Pierre. Fait qu'un DM vient de quelqu'un plutôt que d'un logo. | photo, encre `#322D27` | statique | 1 / mois | **non** |

Dix posts par mois, soit exactement les créneaux disponibles.

## Ce qu'il faut retenir de chacun

**P1 — La punchline.** 50 à 90 signes : au-delà, le corps chute et la vignette
devient illisible. **Un constat, jamais une promesse** — la promesse tue l'effet
miroir. La phrase doit pouvoir être dite à voix haute d'un trait. Légende
courte : deux ou trois phrases qui déroulent le constat, puis **une seule
question ouverte**.

**P2 — La démonstration.** Un mockup = une annotation = un bénéfice, jamais
deux flèches sur la même image. Le mockup redessine la zone qui compte, en
simplifié — jamais un écran entier réduit, jamais une capture, jamais un
téléphone autour (voir « Mockup » plus bas). **Zéro donnée client réelle à l'écran** — noms et
références de démo uniquement. C'est le post à envoyer en DM quand on demande
« ça ressemble à quoi ? ».

**P3 — Le calcul.** Le chiffre est **démontré à l'écran, pas affirmé** : le
lecteur doit pouvoir refaire l'addition. Hypothèses visibles (panier de départ,
nombre de soirs). Aucun résultat client tant qu'aucun client ne l'a mesuré.
C'est le post à envoyer quand un prospect dit « oui mais 79 € par mois ».

**P4 — L'objection.** La réponse **ne contredit jamais** le pizzaiolo : elle lui
donne raison, puis déplace le sujet. Réponse de 30 signes au plus, le
développement va dans la légende. Une objection réellement entendue en
prospection vaut mieux qu'une objection imaginée.

**P5 — La vitrine.** Le visuel montre, il n'explique pas : trois mots au maximum
en plus du nom. La vitrine est un mockup à plat — le nom, deux ou trois pizzas
avec leur prix, le bouton de commande —, sans téléphone autour. Une pizzeria réelle nommée ou reconnaissable exige son **accord
écrit** — sinon, la démo maison `bella-napoli.fr`, toujours disponible. C'est la
légende qui génère le plus de DM entrants.

**P6 — Le visage.** À la première personne : **le seul type où le « je » est
autorisé dans le visuel**, et le seul où le prénom apparaît dans la signature.
Aucune fonctionnalité citée — ce post ne vend rien, il présente quelqu'un. Il
doit rester dans les neuf premières cases en permanence.

## Mockup — ce que le mot veut dire ici

Quand une planche montre le produit (P2, la preuve du P4 en carrousel, P5),
c'est en **mockup** : la fonctionnalité **redessinée en simplifié**, à plat, dans
le style Forneria — cartes blanches en rayon 14 px sur fond crème, tomate /
ambre / basilic pour les états, Oswald pour les titres et les chiffres. Trois à
six éléments, des données de démo vraisemblables. **Jamais une capture
d'écran, jamais un téléphone, un navigateur ni une main autour.** Le ton juste :
le tableau des commandes en trois colonnes (À accepter, En préparation,
Prêtes), la charge du four en barres par créneau. Le brief de planche le
rappelle de lui-même dès que l'anatomie du type parle de mockup.

## Le planning

**Lundi, mercredi, vendredi**, fuseau `Europe/Paris` (`content-schedule.ts`).
`contenu_creneaux_libres` dit lesquels sont encore libres pour un mois donné ;
`contenu_generer_mois` crée les lignes vides du mois suivant aux cadences lues
en base.

## Statuts

**Travail éditorial** (`status`) : `a_faire` (À faire) · `pret` (Prêt) ·
`publie` (Publié) · `abandonne` (Abandonné).

**Envoi** (`publish_state`), délibérément distinct — un envoi qui échoue ne
dégrade pas un post qui, lui, est bel et bien prêt : `none` (Non programmé) ·
`queued` (Programmé) · `sending` (Envoi en cours) · `sent` (Envoyé) ·
`failed` (Échec).

**Format du post** (`POST_MEDIA_FORMATS`) : `statique` · `carrousel` ·
`animation`. Il n'est pas celui du type — le type dit ce qu'on raconte, le
format dit comment on le montre. `null` = hérité (des slides → carrousel, sinon
le format du type). L'animation, elle, ne se devine pas : il faut la déclarer.

## La publication

Un post programmé part sur **les deux réseaux** — la Page Facebook et le compte
Instagram qui lui est rattaché. Le cron `/api/cron/meta-publish` tourne toutes
les 5 minutes : Facebook (un appel), puis Instagram (conteneur → attente →
publication).

- **Un carrousel qui porte une vidéo ne part que sur Instagram.** Un album
  Facebook n'accepte que des photos : une vidéo non publiée y est un média de
  publicité, réservé à `pages_manage_ads`. Le cron saute la Page plutôt que
  d'échouer des deux côtés, et le dit dans le dashboard. Un post qu'on veut
  voir aussi sur Facebook se compose donc en images.
- Une seule liaison Meta (Facebook Login for Business) ; le compte Instagram
  vient avec la Page.
- 100 publications Instagram par 24 h glissantes, un conteneur expire au bout
  de 24 h.
- Une vidéo peut mettre plusieurs minutes côté Instagram ; le tick suivant
  reprend où il s'était arrêté.
- Un échec n'abîme rien et ne double rien : chaque réseau garde sa trace
  (`fb_post_id`, `ig_media_id`), un envoi rejoué ne refait que le réseau
  manquant.
