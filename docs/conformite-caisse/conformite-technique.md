# Documentation technique de conformité — système de caisse Forneria

**Logiciel** : Forneria — module Caisse
**Version** : 1.4.0 (`CAISSE_VERSION`, `src/lib/forneria/caisse/chain.ts`)
**Éditeur** : Forneria

Ce document déroule les quatre conditions de l'article 286-I-3° bis du CGI et
désigne, pour chacune, le code qui la met en œuvre et le test qui la prouve.
Il est la pièce à produire lors d'un contrôle, et la relecture obligatoire avant
toute signature d'attestation.

## 1. Inaltérabilité

> Les données enregistrées ne peuvent être modifiées ni supprimées sans que
> l'opération soit tracée.

- Les trois registres — `cash_entry` (les encaissements), `cash_event` (le
  journal), `cash_closure` (les clôtures) — sont en **ajout seul**. Un trigger
  `before update or delete` sur chacun lève une exception
  (`public.cash_immutable`, migration `20260911120000_forneria_caisse_isca.sql`).
- L'interdiction vaut **y compris pour le service role** de l'application : il
  n'existe aucun chemin applicatif de modification. Vérifié en conditions
  réelles : un `PATCH` et un `DELETE` sur `cash_entry` avec la clé de service
  sont refusés en 400.
- **Une correction est une écriture.** `cancelCashEntry`
  (`src/lib/forneria/caisse/entries.ts`) inscrit une écriture de type
  `annulation`, de montant opposé, qui **désigne** l'écriture corrigée
  (`cancels_entry_id`) — l'originale reste intacte et lisible. L'annulation est
  en outre journalisée (`ticket.annulation`) avec son motif.
- Aucune fonction de suppression ou de modification n'est exposée par le module.
  Les clés étrangères sont en `on delete restrict` : supprimer une pizzeria
  n'emporte pas son registre.

## 2. Sécurisation

> L'intégrité des données est garantie dans le temps par un procédé technique
> fiable (chaînage ou signature).

- Chaque enregistrement porte un **SHA-256 qui couvre son contenu et le sceau de
  l'enregistrement précédent** (`hash_prev` → `hash`). Retirer, réécrire ou
  intercaler une ligne rompt la chaîne.
- Le calcul se fait **dans la base, sous verrou de ligne** (`cash_append_entry`,
  `cash_append_event`, `cash_append_closure`) : deux encaissements simultanés ne
  peuvent pas obtenir le même rang ni le même prédécesseur.
- La **chaîne canonique effectivement hachée est stockée** (`payload_canon`) :
  un contrôleur rejoue le sceau sans dépendre de la version du code de l'époque.
- La canonique du contenu métier est produite par
  `src/lib/forneria/caisse/chain.ts` — clés triées, montants entiers, champs
  énumérés explicitement (une propriété ajoutée en amont ne peut pas resceller
  un ticket en silence).
- **Vérification** : `verifyChain` recalcule toute la chaîne et signale la
  première rupture. Couverte par `chain.test.ts` — contenu réécrit, maillon
  retiré, maillon intercalé, vérification d'une période seule.
- **Concordance base ↔ application vérifiée** : les sceaux calculés par
  PostgreSQL et recalculés par TypeScript sont identiques sur une chaîne réelle.

## 3. Conservation

> Les données sont conservées et font l'objet de clôtures périodiques.

- **Numérotation continue et sans trou**, allouée sous verrou dans
  `cash_register` : `seq` (rang de chaîne) et `ticket_number` (numéro du
  document remis au client), tous deux uniques par pizzeria.
- **Grand total perpétuel** reporté sur chaque écriture
  (`grand_total_cents`) : cumul signé, qu'une annulation diminue.
- **Clôtures** journalière, mensuelle et annuelle
  (`src/lib/forneria/caisse/closure.ts`), avec totaux ventilés **par taux de
  TVA** et **par moyen de règlement**, nombre de tickets et plage d'écritures
  couverte. Les bornes sont calculées en heure locale de la pizzeria : une
  journée comptable va de minuit à minuit chez le pizzaiolo.
- **Une période ne se clôture qu'une fois** : contrainte d'unicité
  `(pizzeria_id, kind, label)` en base, vérifiée en conditions réelles.
- Chaque clôture est journalisée (`cloture.generation`).
- **Clôtures automatiques** (depuis 1.4.0) : une passe quotidienne
  (`/api/cron/caisse` → `runCaissePass`, `src/lib/forneria/caisse/accounting-server.ts`)
  clôture les journées passées restées ouvertes (31 jours en arrière), le mois
  écoulé et l'année écoulée, dès qu'ils portent au moins une écriture.
  L'opérateur inscrit est « Clôture automatique ». Idempotente par la contrainte
  d'unicité ci-dessus : une journée oubliée n'échappe plus à son Z.
- **Le Z imprimé** (`closureTicketDoc`, `src/lib/forneria/caisse/accounting.ts`) :
  émetteur et mentions légales, période, nombre de tickets, plage d'écritures,
  total TTC, TVA par taux, règlements par moyen, cumul perpétuel, début du sceau
  et version du logiciel scellée dans la clôture. Il sort à la clôture de la
  journée sur l'imprimante reliée ; toute réimpression porte « DUPLICATA » et
  se journalise (`duplicata.impression`, `detail.document = "cloture"`).
- Durée de conservation visée : **six ans** (article L102 B du LPF).

## 4. Archivage

> Les données sont archivées avec une périodicité au plus annuelle, figées et
> datées.

- `cash_archive` enregistre, par exercice : la plage d'écritures couverte, le
  chemin du fichier déposé, son empreinte **SHA-256**, sa taille et la version
  du logiciel. La table est en ajout seul, comme les autres.
- L'archive n'est pas chaînée : elle est scellée par l'empreinte du fichier, et
  ce fichier contient déjà les sceaux de la période — donc sa propre preuve.
- **Reste à faire** : la production effective du fichier d'archive et son dépôt.
  Tant que ce point n'est pas livré, la condition d'archivage n'est pas remplie.

## Journal des événements

`cash_event` enregistre ce qui touche la caisse sans être une vente. Les types
sont contraints en base — un événement hors liste est refusé — et se répartissent
aujourd'hui ainsi :

**Effectivement journalisés** : annulation de ticket avec son motif
(`cancelCashEntry`), remise accordée avec son motif (`recordCounterSale`),
impression de duplicata — ticket client (`queueClientReceipt`) et Z
(`printClosureTicket`) —, génération d'une clôture (`closure.ts`), changement
de version du logiciel (`ensureVersionLogged`, `entries.ts` : au premier
enregistrement d'une pizzeria sous une version qu'elle n'a pas encore vue,
`logiciel.version` précède l'écriture).

**Prévus, pas encore émis** : ouverture et fermeture de caisse, connexion et
déconnexion d'opérateur, modification de prix, modification de taux de TVA,
ouverture de tiroir, création d'archive.
La table et la fonction d'ajout les acceptent ; il reste à poser les appels aux
endroits qui les déclenchent.

## Versionnement

`CAISSE_VERSION` est figée dans **chaque** écriture et chaque événement. Une
attestation désigne une version ; un changement du périmètre caisse impose donc
une nouvelle version, un événement `logiciel.version`, et la mise à jour de ce
document dans le même commit.

## Tests

`npx vitest run src/lib/forneria/caisse/` — canonique et chaînage, détection des
altérations, grille de TVA (dont les deux cas ci-dessus), arrondis, répartition
d'une remise sur plusieurs taux, agrégation des clôtures, construction des
lignes de caisse, exports comptables et Z imprimé (`accounting.test.ts`).

`npx vitest run src/lib/forneria/integrations/receipt.test.ts` — le ticket
client : mentions légales, horodatage dans le fuseau de la pizzeria, ventilation
imprimée, duplicata, largeur du rouleau.

## Où la caisse se tient

Il n'y a pas d'écran de caisse séparé : la caisse vit dans **`/dashboard/commandes`**,
là où le pizzaiolo suit déjà sa journée. Deux entrées :

- **« Ajouter »** ouvre la saisie d'une commande. Au pied, deux gestes distincts :
  *À encaisser plus tard* (le cas du téléphone — on note, rien n'est réglé) et
  *Encaisser* (la vente au comptoir : la commande et son écriture au registre
  partent ensemble). La remise motivée s'y applique.
- **« Encaisser »** sur une commande de la liste ouvre la même modale de
  règlement : plusieurs moyens sur un même ticket, rendu de monnaie.
- **« Caisse »** dans l'en-tête ouvre la journée : totaux par taux et par
  règlement, liste des tickets, réimpression, annulation, clôture (le Z).

La remise consentie se répartit au prorata des taux présents dans le ticket :
posée en bloc sur un seul taux, elle fausserait un panier mêlant une pizza et
une bière.

## La grille de TVA

Le critère légal n'est pas le lieu de la vente mais la **consommation** —
immédiate ou différée (art. 278-0 bis et 279 du CGI, BOI-TVA-LIQ-30-10-10 et son
tableau annexe BOI-ANNX-000495). Quatre catégories fiscales portées par l'article
(`menu_item.vat_category`), croisées au mode de consommation de la commande :

| Catégorie | Ce que c'est | Sur place | À emporter | Livraison |
|---|---|---|---|---|
| `immediat` | pizzas, plats, entrées, desserts servis, boissons au verre ou à la pression | 10 % | 10 % | 10 % |
| `conditionne` | bouteille, canette, brique fermée ; produit qui se conserve (sous vide, surgelé, pain) | 10 % | 5,5 % | 5,5 % |
| `alcool` | bières, vins, spiritueux | 20 % | 20 % | 20 % |
| `autre` | non alimentaire | 20 % | 20 % | 20 % |

Deux conséquences qui ne vont pas de soi, et que les tests protègent
explicitement :

- **Une pizza chaude est à 10 % même emportée ou livrée.** Le carton ne permet
  pas de la conserver : elle reste préparée en vue d'une consommation immédiate.
  La version 1.2.0 la facturait 5,5 %, soit une sous-déclaration ; corrigée par
  la migration `20260914120000`.
- **Une canette servie à table est à 10 %**, pas 5,5 % : la vente à consommer
  sur place relève du service de restauration.

Les taux vivent dans la table `vat_rate`, datée (`valid_from` / `valid_to`) et
commune à toutes les pizzerias — les taux sont nationaux. Une évolution
législative s'y règle par une ligne, sans toucher aux catalogues. Les écritures
déjà scellées gardent le taux qu'elles portaient : une correction de grille ne
réécrit jamais le passé.

Le défaut d'un article est `immediat`. Se tromper dans ce sens fait payer 10 %
au lieu de 5,5 % sur une canette emportée — on donne à l'État, on ne lui prend
rien ; le défaut inverse créerait une sous-déclaration silencieuse.

Une vente de caisse est enregistrée comme une commande (`pizza_order`, source
`comptoir`, réglée) **plus** son écriture au registre. Si le registre refuse,
la commande est retirée : il n'existe pas d'encaissement hors registre.

Trois documents sortent : le ticket cuisine, le ticket client et le Z, par la
même file d'impression (`order_event`, `src/lib/forneria/print-jobs.ts`) — une
Star réseau (CloudPRNT), une Epson réseau (Server Direct Print) ou le PC du
comptoir qui imprime depuis son navigateur. Le ticket client est figé à
l'encaissement, mentions légales comprises, pour qu'un duplicata rende le
document tel qu'il a été remis.

## Restitution des données (export comptable)

La section **Compta** du tableau de bord restitue le registre sans le modifier
(`src/lib/forneria/caisse/accounting.ts`, lecture seule sur `cash_entry`) :

- par mois, le **récapitulatif par jour** (tickets, TTC, HT et TVA par taux,
  règlements par moyen, Z de la journée) et le **journal des écritures** (une
  ligne par écriture, numéro de ticket et rang de chaîne compris), au format
  tableur français ;
- l'**envoi au comptable** : le mois écoulé part à l'adresse renseignée par le
  commerçant, le 1er, une fois le mois clôturé — un mois terminé mais encore
  ouvert est clôturé avant l'envoi, pour que le comptable reçoive des chiffres
  figés.

L'export ne couvre que les ventes enregistrées dans ce registre : une vente
encaissée sur un autre système de caisse n'y figure pas, et l'email le dit.

## Limites connues, à lever avant toute attestation

1. **Archivage** : la table `cash_archive` existe, le fichier scellé et son
   dépôt restent à produire. C'est la quatrième condition ISCA : tant qu'elle
   n'est pas remplie, l'attestation ne peut pas être signée.
2. **Journal incomplet** : voir la répartition ci-dessus. L'ouverture et la
   fermeture de caisse, l'identification de l'opérateur et la trace des
   modifications de prix sont attendues par le référentiel.
3. **Opérateur** : le champ existe sur chaque écriture mais l'écran ne le
   renseigne pas encore — la caisse n'a pas de notion de vendeur connecté.
4. **Hors ligne** : l'encaissement est suspendu quand la connexion tombe, et
   l'écran le dit. C'est un choix assumé : mieux vaut refuser une vente que
   laisser croire à un ticket scellé qui ne l'est pas. Une pizzeria à connexion
   instable en souffrira.
5. **Accès à la base** : l'inaltérabilité repose sur des triggers PostgreSQL.
   Un accès superutilisateur à la base pourrait les désactiver ; l'accès à la
   base de production doit donc rester strictement restreint, et cette
   restriction fait partie de la conformité.
