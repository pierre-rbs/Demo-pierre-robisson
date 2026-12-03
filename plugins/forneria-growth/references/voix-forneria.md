# La voix de Forneria

> **La version qui fait foi est en base.** La doctrine s'édite depuis
> `/dashboard/contenu` (onglet Règles) et depuis `/dashboard/blog` sans
> redéploiement. Avant d'écrire quoi que ce soit : `contenu_doctrine` pour les
> posts, la doctrine du blog pour un article. Cette fiche est un rappel, pas
> une source.

## Deux voix, à ne jamais confondre

| | À qui | Registre |
|---|---|---|
| **Voix plateforme** | Forneria s'adresse à un gérant de pizzeria | tutoiement, vocabulaire de métier, gérant à gérant |
| **Voix vitrine** | une pizzeria s'adresse à ses clients | c'est le *brand-voice* du design system, une autre affaire |

Instagram, Facebook, le blog et les emails de prospection sont **voix
plateforme**. Une vitrine de tenant ne l'est jamais.

## Le test

> Est-ce qu'un gérant dirait cette phrase à un autre gérant ?

Si la réponse est non, la phrase est à réécrire.

**On dit** : four, créneau, coup de feu, carte, pizzaiolo, service, comptoir.
**On ne dit jamais** : solution, digitalisation, optimiser, révolutionner.

## Jamais de mépris pour le métier

C'est la règle la plus souvent enfreinte, et celle qui coûte le plus cher. Elle
est inscrite dans les instructions du serveur MCP **et** dans les règles rouges
du blog :

> Ni pour le pizzaiolo, ni pour sa clientèle, ni pour sa façon de travailler. On
> ne dit pas qu'il s'y prend mal, qu'il est en retard ou que ses clients sont
> difficiles. On valorise ce qu'il fait déjà, et Forneria vient **en plus**,
> jamais en remplacement. Une phrase qui pourrait être lue de travers par un
> gérant fatigué un dimanche soir se réécrit.

Le motif qui marche : **reconnaître l'acquis, puis nommer la difficulté.**

- ✅ « Tu as déjà une clientèle fidèle — mais pas simple d'attirer de nouveaux clients. »
- ❌ « Les clients filent chez ceux qui l'ont. » (agressif, et pas forcément vrai)
- ❌ « Toujours les mêmes clients. » (péjoratif — les habitués sont une fierté)

De même : « le téléphone garde sa place, il n'a juste pas besoin d'être le
seul ». Jamais « tu perds » (accusatoire), plutôt « ça reste sur la table ».

## Les cinq règles rouges du contenu social

1. **Aucun témoignage tant qu'aucun client n'a parlé.** Les avis présents dans
   le code (`fallbackTestimonials` de `marketing.ts`) sont des exemples
   d'attente. Publiés sur Instagram, ce sont de faux avis.
2. **Pas de pourcentage attribué à une plateforme nommée.** Décrire le modèle —
   « un pourcentage sur chaque commande, tous les mois, à vie » — sans nommer
   personne. La publicité comparative est licite en France, mais doit être
   objective, vérifiable et non trompeuse.
3. **Le « +15 % de panier » est un ordre de grandeur, pas un résultat.** Le
   formuler comme un mécanisme (« en ligne, le dessert est proposé à chaque
   commande »), jamais comme une performance garantie.
4. **Une pizzeria reconnaissable exige son accord écrit** — nom, enseigne,
   devanture, son site — même redessiné en mockup. Pour une démo non sollicitée : montrer le
   site sans identifier l'établissement tant que le gérant n'a pas répondu.
5. **Le prix s'affiche toujours en HT.** « 79 € HT/mois », jamais « 79 € ». On
   s'adresse à des professionnels ; l'omission se retourne contre nous au
   moment de la facture.

## Forme

**Posts sociaux** (`content-types.ts`, `content-assistant.ts`) :

- légende **2200 signes au plus** (limite Instagram) ;
- **aucun lien dans la légende** — le lien est en bio ;
- guillemets français « », tiret cadratin — ;
- prix en HT ;
- **un post = une idée.** Pas deux arguments, pas de liste à puces dans le
  visuel : chaque post organique est un créa testable en payant.

**Articles de blog** — voir `blog-forneria.md`.

## Ce que le compte ne cherche pas

De la portée organique auprès des consommateurs de pizza.

> Une vue d'un amateur de pizza vaut zéro. Une vue d'un gérant en vaut cent.

Tout arbitrage — sujet, titre, mot-clé, visuel — se tranche là. Le blog dit la
même chose dans ses propres mots.
