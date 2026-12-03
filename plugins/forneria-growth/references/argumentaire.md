# L'argumentaire Forneria

Ce qui se vend, dans quel ordre, et à qui. Issu de la session marketing de
juillet 2026 (segmentation → ICP → douleurs → prix) et des visites terrain.

Source vivante de la copy : `src/lib/forneria/marketing.ts` (`LANDING_COPY`,
`FAQ`, `BOOKING_URL`). **En cas de doute sur un chiffre, ce fichier fait foi,
pas cette fiche.**

## L'objection réelle est « pas besoin », jamais « trop cher »

Un pizzaiolo n'a jamais voulu de site web. Le site est une vitamine ; ce qui se
vend est un antidouleur. **Vendre le manque à gagner, pas l'outil et pas le
prix.**

## La hiérarchie

1. **La vente additionnelle en ligne.** Au téléphone, personne ne propose le
   dessert — il n'y a pas le temps. En ligne, la question se pose toute seule à
   chaque commande. Ordre de grandeur : +15 % de panier, essentiellement de la
   marge.
   → Dire « ça reste sur la table », **jamais « tu perds »** (accusatoire).
2. **Le four saturé à 19 h 30.** Les créneaux avec capacité étalent la
   production : de la capacité créée, pas du rush subi. C'est le sujet le plus
   différenciant.
3. **La propriété du fichier client.** Ses clients sont à lui, pas à une
   plateforme. Argument d'assurance, pas de tâche — il ne fera jamais de
   relance manuelle.

**« 0 % de commission » est un table stakes**, pas un argument : tout le marché
le dit. Badge de rassurance, rien de plus.

**L'avantage défendable** : le site arrive **déjà fait**. On livre un résultat,
pas un outil à configurer. Plus la présence terrain.

## Les phrases qui portent

- **« Au téléphone, personne ne vend le tiramisu. »** — la phrase mère, celle du
  H1 de la landing. Elle sert de repère de ton à tout le reste.
- **« Toi la pâte, moi le code. »** — le positionnement. Les pizzaiolos sont des
  artisans et veulent travailler avec un artisan. Le parallèle de métier se
  **montre**, il ne se revendique jamais (pas d'étiquette « artisan du code »
  sur soi, pas de « pas de commerciaux » : ça sonne vendeur).
- **« Un site coûte cher et prend du temps, vous n'avez ni l'un ni l'autre. »** —
  l'argument qui résonne le plus en visite, avant même le 0 % de commission.
- **« Le téléphone garde sa place. Il n'a juste pas besoin d'être le seul. »**

## L'offre

- **79 € HT/mois, formule unique.** Le prix est un signal de pérennité : à
  9,90 €, l'offre signalait « gadget » et le modèle était infaisable
  (~300 clients nécessaires contre ~35).
- Sans engagement. Commande, paiement, click & collect, réservation, écran
  cuisine, tickets, photos IA, domaine — tout inclus.
- En ligne **en un après-midi**, carte importée en photo.
- **Deux offres gratuites, sans engagement ni carte :**
  - **14 jours d'essai** pour qui s'inscrit seul : landing, FAQ, JSON-LD,
    publications Instagram (`TRIAL_DAYS`).
  - **1 an offert aux pizzerias démarchées**, tant que dure la phase
    partenaires (depuis septembre 2026 : il faut de vraies pizzerias pour
    faire tourner Forneria avant de le vendre). C'est l'offre du lien
    d'invitation, réglable carte par carte dans le CRM (« Offre gratuite » :
    14 jours, 1 mois, 3 mois, 1 an ; 1 an par défaut). Le bandeau du site
    démo, les emails de prospection et de transfert l'annoncent, et l'essai
    ouvert au transfert du site dure exactement cette offre. Quand Forneria se
    vendra, les nouveaux liens repasseront à 14 jours.
  - Ne jamais promettre « gratuit à vie ».

## L'ICP

**Indépendant mono-établissement, gros volume de préférence.** L'argument du
panier est multiplicatif : la pizzeria qui tourne bien est le meilleur client,
pas celle qui galère.

**À exclure** : les camions, les franchises, ceux qui vivent d'Uber Eats.

**La question qualifiante en visite** : lui faire énoncer ses chiffres
(commandes par soir, desserts sur dix commandes), puis lui tendre le téléphone
avec le simulateur `/simulateur`. **Le chiffre doit sortir de sa bouche.**

## Le terrain

- **Créneau de visite : 14 h 30 – 17 h.** À 18 h 15 le service a déjà commencé.
- **Auditer les photos avant de montrer une démo.** L'effet « ce sont tes
  pizzas » s'inverse si les photos sont vieilles ou fausses : les photos Google
  Maps périmées ont déjà fermé un prospect. Préférer les photos du Facebook ou
  de l'Instagram du prospect, ou des photos IA.
- Coordonnées de la signature : Pierre Robisson · 06 98 76 54 32 ·
  pierre@forneria.fr · Forneria, Magalas (34).
- Prise de rendez-vous : `BOOKING_URL` dans `marketing.ts`.

## Les verticales

La home reste 100 % pizza. Quatre pages sœurs déclinent la même mécanique —
`/burger`, `/tacos`, `/asiatique`, `/healthy` — via `LANDING_COPY` :

| Verticale | Le hook | Le positionnement |
|---|---|---|
| pizzeria | ne vend le tiramisu | Toi la pâte, moi le code |
| burger | ne vend le milkshake | Toi la plancha, moi le code |
| tacos | ne vend les churros | Toi la tortilla, moi le code |
| asiatique | ne vend les mochis | Toi le wok, moi le code |
| healthy | ne vend le kombucha | Toi la cuisine, moi le code |

## Les métriques

- **Métrique n°1 du pilote : le taux de bascule** téléphone → en ligne. ~25 % =
  le modèle tient ; ~8 % = revoir le prix. Aucune source publique ne la
  documente.
- Événement PostHog `booking_click` (placement : `about` | `final_cta` |
  `simulator`).
