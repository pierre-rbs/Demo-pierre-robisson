# Conformité du système de caisse Forneria

Ce dossier est versionné **avec le code qu'il décrit**. Une attestation désigne
une version précise du logiciel : si le périmètre caisse change, la version
change, et ces documents changent dans le même commit.

## Où en est le droit (au 8 septembre 2026)

- L'obligation de fond tient à l'**article 286-I-3° bis du CGI** : un assujetti
  à la TVA qui enregistre les règlements de ses clients au moyen d'un logiciel
  de caisse doit utiliser un logiciel satisfaisant aux conditions
  d'**inaltérabilité, sécurisation, conservation et archivage** (ISCA).
- La **loi de finances pour 2026 (article 125)**, publiée au Journal officiel le
  20 février 2026 et applicable **depuis le 21 février 2026**, a **rétabli
  l'attestation individuelle de l'éditeur** comme mode de preuve. La loi de
  finances 2025 l'avait supprimée au profit du seul certificat délivré par un
  organisme accrédité (NF525 par Infocert/AFNOR, ou LNE) ; cette suppression,
  qui devait prendre effet au 31 août 2026, est annulée.
- Les deux modes de preuve coexistent donc : **attestation de l'éditeur** ou
  **certificat d'un organisme accrédité**. Forneria retient l'attestation.
- Sanction pour le commerçant qui ne peut justifier ni de l'une ni de l'autre :
  **7 500 € par logiciel ou système de caisse** (article 1770 duodecies du CGI),
  avec régularisation sous soixante jours.

Ces éléments sont l'état des textes à la date ci-dessus. **À faire confirmer par
un expert-comptable avant toute signature** — c'est un engagement qui porte sur
la situation fiscale de chaque client, pas seulement sur celle de Forneria.

## Ce que l'attestation engage

L'attestation n'est pas une formalité : elle affirme que le logiciel respecte
réellement les quatre conditions. Un logiciel attesté mais non conforme expose
chaque client à l'amende, et engage la responsabilité contractuelle de
l'éditeur. D'où la règle de ce dossier :

> On ne signe pas une attestation dont `conformite-technique.md` ne peut pas
> démontrer chaque ligne, code à l'appui.

## Périmètre couvert à ce jour

| Élément | État |
|---|---|
| Registre inaltérable, chaîné, numéroté sans trou | fait (lot 1) |
| Journal des événements | table et fonction en place |
| Clôtures jour / mois / année | fait (lot 1) — automatiques depuis 1.4.0 |
| Z imprimé, réimprimable, duplicata journalisé | fait (1.4.0) |
| Export comptable mensuel et envoi au comptable | fait (1.4.0) |
| TVA multi-taux par catégorie et mode | fait (lot 2) |
| Encaissement des commandes Forneria (en ligne et comptoir) | fait |
| Encaissement de toutes les ventes, dans l'écran Commandes | fait (lot 3) |
| Ticket client conforme (mentions légales, ventilation TVA) | fait (lot 3) |
| Remise tracée, annulation tracée, duplicata marqué | fait (lot 3) |
| Changement de version journalisé (`logiciel.version`) | fait (1.4.0) |
| Journal des événements — types restants (ouverture/fermeture de caisse, opérateur, prix, tiroir) | **à venir** |
| Archivage fiscal effectif (dépôt du fichier scellé) | **à venir** |

**Tant que les lignes « à venir » ne sont pas faites, aucune attestation ne doit
être remise à un client** : le logiciel ne tient pas encore la totalité de ce
qu'une caisse doit tenir.

## Fichiers

- `attestation-type.md` — le modèle à remettre à chaque client, une fois le
  périmètre complet.
- `conformite-technique.md` — la démonstration, condition par condition, avec
  les fichiers et les tests qui la portent.
