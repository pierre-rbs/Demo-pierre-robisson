/**
 * Forneria — les outils de l'assistant du tableau de bord : leur contrat
 * (descriptions et schémas envoyés au modèle) et la lecture de leurs
 * arguments. Module pur.
 *
 * Trois familles :
 *  - lecture (lire_*, etat_de_mon_site) : exécutées tout de suite ;
 *  - navigation (ouvrir_page) : un bouton « Y aller », rien d'autre ;
 *  - écriture : elles PRÉPARENT une carte Valider / Annuler (prepare.ts) —
 *    l'exécution n'a lieu qu'au clic (execute.ts).
 *
 * Pas de zod (choix du dépôt) : des schémas JSON littéraux, et une validation
 * écrite à la main qui fait foi, avec des messages en français que le modèle
 * relit pour se corriger. Pas de `strict: true` non plus : la documentation
 * ne dit rien des limites de complexité des schémas stricts, et
 * modifier_reglages en porte beaucoup ; la validation d'ici, puis la carte que
 * le pizzaiolo relit avant de valider, suffisent.
 *
 * La liste est la même pour tout le monde et triée par nom : elle fait partie
 * du préfixe mis en cache. Les droits se vérifient à l'appel.
 */
import { DAYS, MENU_TYPES } from "../defaults";
import { MEAT_FAMILIES } from "../allergens";
import { ROUNDNESS, TENANT_FONT_KEYS } from "../theme";
import { STANDARD_VOICES } from "../standard/voices";
import type { BadgeTone, MenuType } from "../types";
import { PHOTO_SLOTS } from "../photo-slots";
import { NAV_TARGET_KEYS } from "./nav-targets";
import { PAGE_FIELD_KEYS } from "./page-fields";

type JsonSchema = Record<string, unknown>;

export type ToolKind = "read" | "write" | "nav";

export type AssistantToolDef = {
  name: string;
  kind: ToolKind;
  /** Ligne d'état affichée pendant l'appel (« Je regarde ta carte… »). */
  status: string;
  description: string;
  input_schema: JsonSchema;
};

/* ------------------------------------------------------------ petits schémas */

const obj = (properties: Record<string, JsonSchema>, required: string[] = [], description?: string): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...(description ? { description } : {}),
});
const arr = (items: JsonSchema, description: string): JsonSchema => ({ type: "array", items, description });
const str = (description: string): JsonSchema => ({ type: "string", description });
const num = (description: string): JsonSchema => ({ type: "number", description });
const int = (description: string): JsonSchema => ({ type: "integer", description });
const bool = (description: string): JsonSchema => ({ type: "boolean", description });
const oneOf = (values: readonly string[], description: string): JsonSchema => ({ type: "string", enum: [...values], description });
const EMPTY = obj({});

export const DAY_KEYS = DAYS.map(([k]) => k);
export const FOOD_TYPES = ["pizza", "plat", "entree", "side", "dessert"] as const;
export const MENU_TYPE_KEYS = MENU_TYPES.map((t) => t.value as MenuType);
export const BADGE_COLORS: Record<string, BadgeTone> = { rouge: "tomato", vert: "basil", dore: "amber", fonce: "neutral" };
export const VOICE_KEYS = STANDARD_VOICES.map((v) => v.key);
export const ROUNDNESS_KEYS = Object.keys(ROUNDNESS);
export const MEAT_KEYS = MEAT_FAMILIES.map((f) => f.key);

const sizes = arr(obj({ taille: str("Ex. « 26 cm », « Senior », « 50 cl »."), prix: num("Prix en euros, ex. 12.5.") }, ["taille", "prix"]), "Liste COMPLÈTE des tailles et de leurs prix (remplace l'actuelle).");
const slot = obj({ debut: str("Heure d'ouverture, HH:MM."), fin: str("Heure de fermeture, HH:MM.") }, ["debut", "fin"]);

/* ------------------------------------------------------------------- outils */

const TOOLS: AssistantToolDef[] = [
  {
    name: "ajouter_articles",
    kind: "write",
    status: "Je prépare les nouveaux plats…",
    description:
      "Prépare l'ajout d'un ou plusieurs plats à la carte (carte à valider, rien ne change avant). Plats seulement : pas de boissons ni de suppléments (TVA différente) — pour ceux-là, ouvre Ma carte. Un seul appel pour plusieurs plats. Les allergènes seront détectés d'après les ingrédients, à vérifier ensuite par le restaurateur.",
    input_schema: obj(
      {
        articles: arr(
          obj(
            {
              nom: str("Nom du plat."),
              categorie: oneOf(FOOD_TYPES, "pizza = la catégorie principale (pizzas, ou burgers, tacos… selon le restaurant) ; plat ; entree ; side = accompagnements ; dessert."),
              ingredients: str("Ingrédients séparés par des virgules."),
              prix: num("Prix en euros, si prix unique."),
              tailles: sizes,
              disponible: bool("Commandable tout de suite (oui par défaut)."),
            },
            ["nom", "categorie"],
          ),
          "Un élément par plat (15 au plus).",
        ),
      },
      ["articles"],
    ),
  },
  {
    name: "etat_de_mon_site",
    kind: "read",
    status: "Je fais le point sur ton site…",
    description:
      "Fait le point sur la mise en route : les étapes du guide « Bien démarrer » faites ou non, et ce qui manque encore (plats sans photo, allergènes à vérifier, horaires, paiement en ligne, vitrine en ligne…). Appelle-le quand on te demande « qu'est-ce qu'il me reste à faire ? », « par où je commence ? » ou « mon site est prêt ? ».",
    input_schema: EMPTY,
  },
  {
    name: "gerer_actualite",
    kind: "write",
    status: "Je prépare l'actualité…",
    description:
      "Prépare une actualité de la vitrine (carte à valider) : en publier une nouvelle (ou la garder en brouillon), masquer ou republier une actualité existante, ou supprimer une actualité écrite à la main. Idéal pour annoncer une fermeture, un nouveau plat, un événement. Rédige un texte chaleureux et court, dans la voix du restaurant.",
    input_schema: obj(
      {
        operation: oneOf(["publier", "brouillon", "masquer", "republier", "supprimer"], "publier / brouillon : nouvelle actualité ; masquer / republier / supprimer : une actualité existante."),
        titre: str("Titre (nouvelle actualité)."),
        texte: str("Texte (nouvelle actualité)."),
        actualite: str("Titre de l'actualité existante visée (masquer, republier, supprimer)."),
      },
      ["operation"],
    ),
  },
  {
    name: "gerer_fermetures",
    kind: "write",
    status: "Je prépare la fermeture…",
    description:
      "Prépare une fermeture (carte à valider). « programmer » : fermer des jours ENTIERS, même à l'avance (congés, jour férié) ; « je ferme ce soir » = programmer AUJOURD'HUI seulement, la vitrine rouvre toute seule demain. « supprimer » : enlever une fermeture programmée (donne un jour qu'elle couvre). « fermer_maintenant » : couper tout de suite, SANS date de fin (il faudra rouvrir). « rouvrir » : lever la fermeture immédiate et celle d'aujourd'hui. Jamais par les horaires de la semaine.",
    input_schema: obj(
      {
        operation: oneOf(["programmer", "supprimer", "fermer_maintenant", "rouvrir"], "Le geste."),
        du: str("Premier jour fermé, AAAA-MM-JJ (programmer) ; pour supprimer, un jour couvert par la fermeture."),
        au: str("Dernier jour fermé, inclus, AAAA-MM-JJ (programmer ; par défaut le même jour que « du »)."),
        message: str("Message pour les clients, affiché sur la vitrine (facultatif, court)."),
      },
      ["operation"],
    ),
  },
  {
    name: "gerer_equipe",
    kind: "write",
    status: "Je prépare la fiche de l'équipe…",
    description:
      "Prépare un changement dans l'équipe affichée sur la vitrine (page Équipe) : ajouter un membre, modifier son rôle ou sa présentation, ou le retirer (carte à valider). Ce n'est PAS l'accès au tableau de bord (Réglages › Collaborateurs).",
    input_schema: obj(
      {
        operation: oneOf(["ajouter", "modifier", "retirer"], "Le geste."),
        membre: str("Nom actuel du membre visé (modifier, retirer)."),
        nom: str("Nom (ajouter), ou nouveau nom."),
        role: str("Rôle, ex. « Pizzaiolo », « En salle »."),
        presentation: str("Une ou deux phrases de présentation."),
      },
      ["operation"],
    ),
  },
  {
    name: "gerer_reservation",
    kind: "write",
    status: "Je prépare la réservation…",
    description:
      "Prépare une réservation de table (carte à valider) : en noter une (prise au téléphone, par exemple) ou en annuler une existante (ref donnée par lire_reservations ; le client n'est pas prévenu automatiquement). Si aucune table n'est libre, rappelle avec forcer = true pour l'enregistrer « à placer ».",
    input_schema: obj(
      {
        operation: oneOf(["noter", "annuler"], "Le geste."),
        nom: str("Nom du client (noter)."),
        telephone: str("Téléphone du client (noter), si connu."),
        personnes: int("Nombre de couverts (noter)."),
        jour: str("« aujourd'hui », « demain », un jour de la semaine (« samedi ») ou une date AAAA-MM-JJ."),
        heure: str("Heure, ex. « 20h », « 20:30 »."),
        notes: str("Remarque (anniversaire, chaise bébé…)."),
        forcer: bool("Enregistrer même sans table libre : elle restera « à placer »."),
        reservation: str("ref de la réservation à annuler (lire_reservations)."),
      },
      ["operation"],
    ),
  },
  {
    name: "lire_activite",
    kind: "read",
    status: "Je regarde tes chiffres…",
    description:
      "Lit l'activité : commandes et chiffre d'affaires d'aujourd'hui, d'hier et des 7 derniers jours, les plats les plus vendus sur 30 jours, et les commandes qui attendent en ce moment. Pour « combien j'ai fait ? », « qu'est-ce qui marche le mieux ? », « j'ai des commandes en attente ? ».",
    input_schema: EMPTY,
  },
  {
    name: "lire_avis",
    kind: "read",
    status: "Je regarde tes avis…",
    description: "Lit les derniers avis des clients (note, commentaire, s'il est affiché sur la vitrine ou non), avec leur ref. Avant de publier ou masquer un avis, ou pour dire ce que pensent les clients.",
    input_schema: EMPTY,
  },
  {
    name: "lire_carte",
    kind: "read",
    status: "Je regarde ta carte…",
    description:
      "Lit la carte actuelle : chaque article avec sa catégorie, son prix ou ses tailles, son prix barré, s'il est disponible ou en rupture, sa période « pizza du moment », ses labels, s'il a une photo et si ses allergènes sont vérifiés. Appelle-le AVANT toute modification d'un plat (pour son nom exact et ses valeurs actuelles) et pour toute question sur la carte.",
    input_schema: EMPTY,
  },
  {
    name: "lire_reglages",
    kind: "read",
    status: "Je regarde tes réglages…",
    description:
      "Lit les réglages : coordonnées et mentions légales, horaires de la semaine, fermeture exceptionnelle, modes de commande, créneaux, livraison, réservation, moyens de paiement sur place, standard téléphonique, apparence de la vitrine (couleurs, typographie, coins, logo) et si la vitrine est en ligne. Appelle-le avant de modifier l'un d'eux ou pour répondre à une question dessus.",
    input_schema: EMPTY,
  },
  {
    name: "lire_reservations",
    kind: "read",
    status: "Je regarde tes réservations…",
    description: "Lit les réservations d'aujourd'hui et des 7 prochains jours (nom, couverts, heure, table ou « à placer », remarques), avec leur ref. Avant d'annuler une réservation, ou pour dire qui vient.",
    input_schema: EMPTY,
  },
  {
    name: "lire_textes_site",
    kind: "read",
    status: "Je relis ta vitrine…",
    description:
      "Lit les textes de la vitrine page par page (accroche, intro, concept, équipe, actualités, nous trouver, bas de page) avec leur clé de champ, les sections affichées ou masquées, les membres de l'équipe et les emplacements photo déjà remplis. Appelle-le avant de réécrire un texte ou de toucher à l'équipe.",
    input_schema: EMPTY,
  },
  {
    name: "moderer_avis",
    kind: "write",
    status: "Je prépare la modération…",
    description: "Prépare l'affichage d'avis sur la vitrine (carte à valider) : publier, masquer, ou remettre en attente. Les refs viennent de lire_avis. On ne peut pas répondre à un avis.",
    input_schema: obj(
      {
        avis: arr(obj({ ref: str("ref de l'avis (lire_avis)."), statut: oneOf(["publier", "masquer", "en_attente"], "Ce qu'on en fait.") }, ["ref", "statut"]), "Un élément par avis."),
      },
      ["avis"],
    ),
  },
  {
    name: "modifier_apparence",
    kind: "write",
    status: "Je prépare les couleurs…",
    description:
      "Prépare un changement d'apparence de la vitrine (carte à valider) : couleur principale, secondaire, d'appoint, dégradé de la bannière d'accueil, typographie, coins, affichage du logo à la place du nom. Couleurs en hexadécimal (#RRGGBB), de préférence parmi les palettes proposées ; null remet la couleur par défaut.",
    input_schema: obj({
      couleur_principale: { type: ["string", "null"], description: "Boutons, prix, liens. #RRGGBB ou null." },
      couleur_secondaire: { type: ["string", "null"], description: "Petits titres, bas de page, icônes. #RRGGBB ou null." },
      couleur_appoint: { type: ["string", "null"], description: "« Ouvert », confirmations. #RRGGBB ou null." },
      degrade_banniere: { anyOf: [obj({ haut: str("#RRGGBB"), milieu: str("#RRGGBB"), bas: str("#RRGGBB") }, ["haut", "milieu", "bas"]), { type: "null" }], description: "Dégradé de la bannière d'accueil ; null = celui par défaut." },
      typographie: oneOf(TENANT_FONT_KEYS, "Paire de polices."),
      coins: oneOf(ROUNDNESS_KEYS, "Arrondi des coins."),
      afficher_logo: bool("Afficher le logo à la place du nom (il faut un logo)."),
    }),
  },
  {
    name: "modifier_articles",
    kind: "write",
    status: "Je prépare la modification de ta carte…",
    description:
      "Prépare la modification d'un ou plusieurs plats existants (carte à valider, rien ne change avant) : nom, ingrédients, prix, tailles, prix barré, rupture ou remise en vente, « pizza du moment » entre deux dates, labels, vue 3D. Lis d'abord la carte (lire_carte). Un seul appel pour plusieurs plats (ex. « toutes les pizzas +1 € »). Pour un article à tailles, donne la liste complète des tailles avec leurs nouveaux prix ; le prix barré ne s'applique qu'aux articles à prix unique.",
    input_schema: obj(
      {
        changements: arr(
          obj(
            {
              article: str("Nom de l'article tel qu'il figure sur la carte."),
              nom: str("Nouveau nom."),
              ingredients: str("Nouvelle liste d'ingrédients, séparés par des virgules."),
              prix: num("Nouveau prix en euros (article à prix unique)."),
              tailles: sizes,
              prix_barre: { type: ["number", "null"], description: "Ancien prix affiché barré (prix unique seulement) ; null pour l'enlever." },
              disponible: bool("false = en rupture (plus commandable) ; true = remis en vente."),
              pizza_du_moment: { anyOf: [obj({ du: str("Début, AAAA-MM-JJ."), au: str("Fin incluse, AAAA-MM-JJ.") }, ["du", "au"]), { type: "null" }], description: "Mise en avant en haut de la carte entre deux dates ; null pour l'arrêter." },
              labels: arr(obj({ texte: str("Ex. Best-seller, Végé, Piquant, Nouveau."), couleur: oneOf(Object.keys(BADGE_COLORS), "Couleur de la pastille.") }, ["texte"]), "Liste COMPLÈTE des labels (remplace l'actuelle ; vide pour tout enlever)."),
              vue_3d: bool("Vue 3D sur la vitrine (pizzas, burgers et salades seulement)."),
            },
            ["article"],
          ),
          "Un élément par article (30 au plus).",
        ),
      },
      ["changements"],
    ),
  },
  {
    name: "modifier_horaires",
    kind: "write",
    status: "Je prépare tes horaires…",
    description:
      "Prépare un changement des horaires d'ouverture de la SEMAINE (carte à valider) : ils se répètent chaque semaine et la vitrine ouvre et ferme toute seule selon eux. Seuls les jours donnés changent. Jamais pour une fermeture ponctuelle (ce soir, congés) : utilise gerer_fermetures.",
    input_schema: obj(
      {
        jours: arr(
          obj({ jour: oneOf(DAY_KEYS, "lun, mar, mer, jeu, ven, sam, dim."), ferme: bool("true = fermé toute la journée."), creneaux: arr(slot, "Plages d'ouverture de ce jour (remplacent les actuelles), si ouvert. Trois au plus.") }, ["jour", "ferme"]),
          "Un élément par jour qui change.",
        ),
      },
      ["jours"],
    ),
  },
  {
    name: "modifier_reglages",
    kind: "write",
    status: "Je prépare tes réglages…",
    description:
      "Prépare un changement de réglages (carte à valider) : commande en ligne (à emporter, livraison, frais, minimum, rayon, quartiers, créneaux, délai, jours à l'avance), réservation de table, coordonnées et mentions légales, mise en ligne de la vitrine, moyens de paiement acceptés sur place, standard téléphonique (consignes, confirmation manuelle, SMS, voix). Ne donne que ce qui change. Lis d'abord les réglages (lire_reglages).",
    input_schema: obj({
      commande_en_ligne: obj({
        a_emporter: bool("Commande à emporter."),
        livraison: bool("Livraison."),
        frais_livraison: num("Frais de livraison en euros."),
        minimum_commande: num("Minimum de commande en livraison, en euros."),
        rayon_km: num("Rayon de livraison en km."),
        quartiers_livres: str("Quartiers ou communes livrés, en texte libre."),
        duree_creneau_min: int("Durée d'un créneau de retrait : 10, 15, 20 ou 30 minutes."),
        capacite_par_creneau: int("Nombre de plats que le four peut sortir par créneau."),
        delai_preparation_min: int("Délai minimum avant le premier créneau, en minutes."),
        jours_a_l_avance: int("Jusqu'à combien de jours à l'avance on peut commander (0 = aujourd'hui seulement, 14 au plus)."),
      }),
      reservations: obj({
        activee: bool("Réservation en ligne."),
        couverts_salle: int("Couverts max en salle."),
        couverts_max_par_reservation: int("Taille max d'une réservation."),
        duree_table_min: int("Durée d'une table, en minutes."),
        delai_min: int("Délai minimum avant une réservation, en minutes."),
        pas_creneaux_min: int("Pas entre deux créneaux de réservation, en minutes."),
        services: arr(obj({ nom: str("Ex. Midi, Soir."), debut: str("HH:MM"), fin: str("HH:MM") }, ["nom", "debut", "fin"]), "Liste COMPLÈTE des services (remplace l'actuelle)."),
      }),
      infos: obj({
        nom: str("Nom de l'établissement."),
        adresse: str("Adresse."),
        telephone: str("Téléphone."),
        email: str("Email de contact."),
        raison_sociale: str("Raison sociale (tickets de caisse)."),
        siret: str("SIRET."),
        tva_intracom: str("Numéro de TVA intracommunautaire."),
        mention_allergenes: str("Mention « traces et allergies » sous la carte."),
        origines_viandes: obj(Object.fromEntries(MEAT_FAMILIES.map((f) => [f.key, str(`Origine — ${f.label} (${f.hint}). Vide pour l'enlever.`)])), [], "Origines des viandes, par famille."),
        vitrine_en_ligne: bool("Vitrine visible en ligne."),
      }),
      paiements_sur_place: obj({
        carte_bancaire: bool("Carte bancaire."),
        apple_google_pay: bool("Apple Pay / Google Pay."),
        especes: bool("Espèces."),
        titres_restaurant: bool("Titres-restaurant."),
      }),
      standard: obj({
        consignes: str("Consignes libres du standard (2000 caractères au plus) — remplacent les actuelles."),
        je_confirme_moi_meme: bool("Le restaurateur confirme lui-même chaque commande du standard."),
        sms_recapitulatif: bool("SMS de récapitulatif au client."),
        voix: oneOf(VOICE_KEYS, "Voix du standard."),
      }),
    }),
  },
  {
    name: "modifier_textes_site",
    kind: "write",
    status: "Je prépare tes textes…",
    description:
      "Prépare un changement des textes de la vitrine (carte à valider) : accroche, intro, textes des pages Accueil, Concept, Équipe, Actualités, Nous trouver, bas de page ; afficher ou masquer une page ou une section ; les étapes du concept. Relis d'abord (lire_textes_site). Écris dans la voix du restaurant, simple et chaleureux, sans superlatifs creux ; garde des longueurs proches des textes actuels.",
    input_schema: obj({
      textes: arr(obj({ champ: oneOf(PAGE_FIELD_KEYS.text, "Clé du champ (voir lire_textes_site)."), valeur: str("Nouveau texte.") }, ["champ", "valeur"]), "Les textes qui changent."),
      sections: arr(obj({ section: oneOf(PAGE_FIELD_KEYS.toggle, "Page ou section."), afficher: bool("true = affichée, false = masquée.") }, ["section", "afficher"]), "Pages ou sections à afficher ou masquer."),
      etapes_concept: arr(obj({ titre: str("Titre court."), texte: str("Une phrase.") }, ["titre", "texte"]), "Liste COMPLÈTE des étapes de la page Concept (remplace l'actuelle, 6 au plus)."),
    }),
  },
  {
    name: "ordonner_carte",
    kind: "write",
    status: "Je prépare le nouvel ordre…",
    description: "Prépare un nouvel ordre des articles d'une catégorie de la carte (carte à valider). Les articles non cités gardent leur ordre, à la suite.",
    input_schema: obj(
      {
        categorie: oneOf(MENU_TYPE_KEYS, "La catégorie (voir lire_carte)."),
        ordre: arr(str("Nom d'un article de cette catégorie."), "Les articles dans le nouvel ordre, du premier au dernier."),
      },
      ["categorie", "ordre"],
    ),
  },
  {
    name: "ouvrir_page",
    kind: "nav",
    status: "",
    description:
      "Affiche un bouton « Y aller » vers une page du tableau de bord ou vers la vitrine. Appelle-le quand la personne doit faire le geste elle-même (ce que tu ne fais pas à sa place), veut voir un résultat, ou quand tu n'es pas sûr de l'endroit exact d'un bouton.",
    input_schema: obj({ page: oneOf(NAV_TARGET_KEYS, "La page."), raison: str("Pourquoi, en quelques mots (affiché sur le bouton si utile).") }, ["page"]),
  },
  {
    name: "poser_photo",
    kind: "write",
    status: "Je prépare la photo…",
    description:
      "Prépare la pose d'une photo envoyée dans la conversation (« Photo N ») (carte à valider) : sur un plat de la carte, sur un emplacement de la vitrine, comme logo, ou sur la fiche d'un membre de l'équipe. Si la personne n'a pas dit où la mettre et que ce n'est pas évident, demande-le d'abord.",
    input_schema: obj(
      {
        photo: int("Numéro de la photo (« Photo N »)."),
        cible: oneOf(["article", "emplacement", "logo", "logo_clair", "equipe"], "article = un plat ; emplacement = une photo de la vitrine ; logo = logo pour fond clair (navigation) ; logo_clair = logo pour fond sombre (bannière) ; equipe = un membre de l'équipe."),
        article: str("Nom du plat, tel qu'il figure sur la carte (cible article)."),
        emplacement: oneOf(PHOTO_SLOTS, "Cible emplacement : hero = grande photo de l'accueil ; conceptHeader = couverture de la page Concept ; conceptPate = la pâte ou le four ; conceptMarche = le marché ; equipeHeader = couverture de la page Équipe ; teamGroup = photo de groupe ; actualitesHeader et infosHeader = couvertures des pages Actualités et Nous trouver."),
        membre: str("Nom du membre de l'équipe (cible equipe)."),
      },
      ["photo", "cible"],
    ),
  },
  {
    name: "prevenir_pierre",
    kind: "write",
    status: "Je prépare ton message pour Pierre…",
    description:
      "Prépare un message pour Pierre, le fondateur de Forneria (carte à valider avant l'envoi) : il reçoit le message et le lien de cette conversation, et rappelle. Quand la personne est bloquée, perdue, veut parler à un humain, ou pour une demande que tu ne peux pas traiter. Une fois par conversation.",
    input_schema: obj({ message: str("Le message, écrit pour Pierre : qui, quoi, ce qui bloque (1000 caractères au plus).") }, ["message"]),
  },
  {
    name: "retirer_article",
    kind: "write",
    status: "Je prépare la suppression…",
    description:
      "Prépare la suppression DÉFINITIVE d'un plat de la carte (carte à valider). Si l'arrêt est temporaire (rupture, saison), propose plutôt de le mettre en rupture avec modifier_articles.",
    input_schema: obj({ article: str("Nom de l'article tel qu'il figure sur la carte.") }, ["article"]),
  },
];

/** Triés par nom : l'ordre fait partie du préfixe mis en cache. */
export const ASSISTANT_TOOLS: readonly AssistantToolDef[] = [...TOOLS].sort((a, b) => (a.name < b.name ? -1 : 1));

export const TOOL_BY_NAME: ReadonlyMap<string, AssistantToolDef> = new Map(ASSISTANT_TOOLS.map((t) => [t.name, t]));

/** Les définitions telles que l'API les attend. */
export function toApiTools(): { name: string; description: string; input_schema: JsonSchema }[] {
  return ASSISTANT_TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
}

/* ---------------------------------------------------- lecture des arguments */

export type SizeArg = { label: string; price: number };
export type ArticleChange = {
  article: string;
  nom?: string;
  ingredients?: string;
  prix?: number;
  tailles?: SizeArg[];
  prix_barre?: number | null;
  disponible?: boolean;
  pizza_du_moment?: { du: string; au: string } | null;
  labels?: { label: string; tone: BadgeTone }[];
  vue_3d?: boolean;
};
export type NewArticle = { nom: string; categorie: (typeof FOOD_TYPES)[number]; ingredients: string; prix?: number; tailles?: SizeArg[]; disponible: boolean };
export type DayChange = { jour: string; ferme: boolean; creneaux: [string, string][] };
export type SettingsArgs = {
  commande_en_ligne?: {
    a_emporter?: boolean;
    livraison?: boolean;
    frais_livraison?: number;
    minimum_commande?: number;
    rayon_km?: number;
    quartiers_livres?: string;
    duree_creneau_min?: number;
    capacite_par_creneau?: number;
    delai_preparation_min?: number;
    jours_a_l_avance?: number;
  };
  reservations?: {
    activee?: boolean;
    couverts_salle?: number;
    couverts_max_par_reservation?: number;
    duree_table_min?: number;
    delai_min?: number;
    pas_creneaux_min?: number;
    services?: { name: string; start: string; end: string }[];
  };
  infos?: {
    nom?: string;
    adresse?: string;
    telephone?: string;
    email?: string;
    raison_sociale?: string;
    siret?: string;
    tva_intracom?: string;
    mention_allergenes?: string;
    origines_viandes?: Record<string, string>;
    vitrine_en_ligne?: boolean;
  };
  paiements_sur_place?: { carte_bancaire?: boolean; apple_google_pay?: boolean; especes?: boolean; titres_restaurant?: boolean };
  standard?: { consignes?: string; je_confirme_moi_meme?: boolean; sms_recapitulatif?: boolean; voix?: string };
};
export type AppearanceArgs = {
  couleur_principale?: string | null;
  couleur_secondaire?: string | null;
  couleur_appoint?: string | null;
  degrade_banniere?: { haut: string; milieu: string; bas: string } | null;
  typographie?: string;
  coins?: string;
  afficher_logo?: boolean;
};
export type TextsArgs = {
  textes: { champ: string; valeur: string }[];
  sections: { section: string; afficher: boolean }[];
  etapes_concept?: { title: string; body: string }[];
};

export type ToolArgs = {
  ajouter_articles: { articles: NewArticle[] };
  etat_de_mon_site: Record<string, never>;
  gerer_fermetures: { operation: "programmer" | "supprimer" | "fermer_maintenant" | "rouvrir"; du?: string; au?: string; message?: string };
  gerer_actualite: { operation: "publier" | "brouillon" | "masquer" | "republier" | "supprimer"; titre?: string; texte?: string; actualite?: string };
  gerer_equipe: { operation: "ajouter" | "modifier" | "retirer"; membre?: string; nom?: string; role?: string; presentation?: string };
  gerer_reservation: { operation: "noter" | "annuler"; nom?: string; telephone?: string; personnes?: number; jour?: string; heure?: string; notes?: string; forcer: boolean; reservation?: string };
  lire_activite: Record<string, never>;
  lire_avis: Record<string, never>;
  lire_carte: Record<string, never>;
  lire_reglages: Record<string, never>;
  lire_reservations: Record<string, never>;
  lire_textes_site: Record<string, never>;
  moderer_avis: { avis: { ref: string; statut: "publier" | "masquer" | "en_attente" }[] };
  modifier_apparence: AppearanceArgs;
  modifier_articles: { changements: ArticleChange[] };
  modifier_horaires: { jours: DayChange[] };
  modifier_reglages: SettingsArgs;
  modifier_textes_site: TextsArgs;
  ordonner_carte: { categorie: MenuType; ordre: string[] };
  ouvrir_page: { page: string; raison?: string };
  poser_photo: { photo: number; cible: "article" | "emplacement" | "logo" | "logo_clair" | "equipe"; article?: string; emplacement?: (typeof PHOTO_SLOTS)[number]; membre?: string };
  prevenir_pierre: { message: string };
  retirer_article: { article: string };
};
export type ToolName = keyof ToolArgs;

export function isToolName(name: string): name is ToolName {
  return TOOL_BY_NAME.has(name);
}

class ArgError extends Error {}
const bad = (message: string): never => {
  throw new ArgError(message);
};

type Obj = Record<string, unknown>;
function asObj(v: unknown, what: string): Obj {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Obj;
  return bad(`${what} : un objet est attendu.`);
}
function has(o: Obj, key: string): boolean {
  return o[key] !== undefined;
}
function text(o: Obj, key: string, opts: { max: number; required?: boolean; allowEmpty?: boolean; label: string }): string | undefined {
  const v = o[key];
  if (v === undefined || v === null) return opts.required ? bad(`Il manque ${opts.label} (« ${key} »).`) : undefined;
  if (typeof v !== "string") return bad(`${opts.label} doit être un texte.`);
  const t = v.trim();
  if (!t && !opts.allowEmpty) return opts.required ? bad(`${opts.label} est vide.`) : undefined;
  if (t.length > opts.max) return bad(`${opts.label} est trop long (${opts.max} caractères au plus).`);
  return t;
}
function number(o: Obj, key: string, opts: { min: number; max: number; label: string; integer?: boolean }): number | undefined {
  const v = o[key];
  if (v === undefined || v === null) return undefined;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseFloat(v.replace(",", ".")) : Number.NaN;
  if (!Number.isFinite(n)) return bad(`${opts.label} doit être un nombre.`);
  if (opts.integer && !Number.isInteger(n)) return bad(`${opts.label} doit être un nombre entier.`);
  if (n < opts.min || n > opts.max) return bad(`${opts.label} doit être entre ${opts.min} et ${opts.max}.`);
  return Math.round(n * 100) / 100;
}
function flag(o: Obj, key: string, label: string): boolean | undefined {
  const v = o[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "boolean") return bad(`${label} doit valoir true ou false.`);
  return v;
}
function choice<T extends string>(o: Obj, key: string, values: readonly T[], label: string, required = false): T | undefined {
  const v = o[key];
  if (v === undefined || v === null) return required ? bad(`Il manque ${label} (« ${key} »).`) : undefined;
  if (typeof v !== "string" || !values.includes(v as T)) return bad(`${label} inconnu : « ${String(v)} ». Valeurs possibles : ${values.join(", ")}.`);
  return v as T;
}
function list(o: Obj, key: string, opts: { max: number; label: string; required?: boolean }): unknown[] | undefined {
  const v = o[key];
  if (v === undefined || v === null) return opts.required ? bad(`Il manque ${opts.label} (« ${key} »).`) : undefined;
  if (!Array.isArray(v)) return bad(`${opts.label} : une liste est attendue.`);
  if (opts.required && !v.length) return bad(`${opts.label} est vide.`);
  if (v.length > opts.max) return bad(`${opts.label} : ${opts.max} éléments au plus.`);
  return v;
}

const PRICE_MAX = 1000;
const HEX = /^#[0-9a-f]{6}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** « 18:30 », « 18h30 », « 18h » → « 18:30 » ; erreur sinon. */
export function normalizeClock(value: unknown, label: string): string {
  if (typeof value !== "string") return bad(`${label} : une heure est attendue (HH:MM).`);
  const m = value.trim().toLowerCase().match(/^(\d{1,2})\s*(?:[:h]\s*(\d{2})?)?$/);
  if (!m) return bad(`${label} : heure illisible « ${value} » (HH:MM).`);
  const h = Number(m[1]);
  const mm = m[2] ? Number(m[2]) : 0;
  if (h > 23 || mm > 59) return bad(`${label} : heure impossible « ${value} ».`);
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function parseSizes(raw: unknown[] | undefined, label: string): SizeArg[] | undefined {
  if (!raw) return undefined;
  return raw.map((item, i) => {
    const o = asObj(item, `${label} n°${i + 1}`);
    const size = text(o, "taille", { max: 40, required: true, label: "le nom de la taille" })!;
    const price = number(o, "prix", { min: 0, max: PRICE_MAX, label: `le prix de la taille « ${size} »` });
    if (price === undefined) return bad(`Il manque le prix de la taille « ${size} ».`);
    return { label: size, price };
  });
}

function parseDateIso(v: unknown, label: string): string {
  if (typeof v !== "string" || !ISO_DATE.test(v.trim())) return bad(`${label} : une date AAAA-MM-JJ est attendue.`);
  const [y, m, d] = v.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return bad(`${label} : date impossible « ${v} ».`);
  return v.trim();
}

function parseArticleChange(raw: unknown, i: number): ArticleChange {
  const o = asObj(raw, `Changement n°${i + 1}`);
  const article = text(o, "article", { max: 120, required: true, label: "le nom de l'article" })!;
  const change: ArticleChange = { article };
  const nom = text(o, "nom", { max: 120, label: "le nouveau nom" });
  if (nom !== undefined) change.nom = nom;
  const ingredients = text(o, "ingredients", { max: 600, allowEmpty: true, label: "les ingrédients" });
  if (ingredients !== undefined) change.ingredients = ingredients;
  const prix = number(o, "prix", { min: 0, max: PRICE_MAX, label: "le prix" });
  if (prix !== undefined) change.prix = prix;
  const tailles = parseSizes(list(o, "tailles", { max: 8, label: "les tailles" }), "Taille");
  if (tailles !== undefined) change.tailles = tailles;
  if ("prix_barre" in o) change.prix_barre = o.prix_barre === null ? null : number(o, "prix_barre", { min: 0, max: PRICE_MAX, label: "le prix barré" });
  const disponible = flag(o, "disponible", "« disponible »");
  if (disponible !== undefined) change.disponible = disponible;
  if ("pizza_du_moment" in o) {
    if (o.pizza_du_moment === null) change.pizza_du_moment = null;
    else {
      const w = asObj(o.pizza_du_moment, "La pizza du moment");
      const du = parseDateIso(w.du, "Début de la pizza du moment");
      const au = parseDateIso(w.au, "Fin de la pizza du moment");
      if (au < du) bad("La fin de la pizza du moment doit être après son début.");
      change.pizza_du_moment = { du, au };
    }
  }
  const labels = list(o, "labels", { max: 4, label: "les labels" });
  if (labels) {
    change.labels = labels.map((l, j) => {
      const lo = asObj(l, `Label n°${j + 1}`);
      const label = text(lo, "texte", { max: 24, required: true, label: "le texte du label" })!;
      const couleur = choice(lo, "couleur", Object.keys(BADGE_COLORS), "la couleur du label");
      return { label, tone: BADGE_COLORS[couleur ?? "rouge"] };
    });
  }
  const vue = flag(o, "vue_3d", "« vue_3d »");
  if (vue !== undefined) change.vue_3d = vue;
  if (Object.keys(change).length === 1) bad(`Rien à changer sur « ${article} » : donne au moins une nouvelle valeur.`);
  return change;
}

function parseNewArticle(raw: unknown, i: number): NewArticle {
  const o = asObj(raw, `Plat n°${i + 1}`);
  const nom = text(o, "nom", { max: 120, required: true, label: "le nom du plat" })!;
  const categorie = choice(o, "categorie", FOOD_TYPES, "la catégorie", true)!;
  const ingredients = text(o, "ingredients", { max: 600, allowEmpty: true, label: "les ingrédients" }) ?? "";
  const prix = number(o, "prix", { min: 0, max: PRICE_MAX, label: "le prix" });
  const tailles = parseSizes(list(o, "tailles", { max: 8, label: "les tailles" }), "Taille");
  if (prix === undefined && !tailles?.length) bad(`Il manque le prix de « ${nom} » (un prix, ou des tailles avec leurs prix).`);
  return { nom, categorie, ingredients, ...(prix !== undefined ? { prix } : {}), ...(tailles?.length ? { tailles } : {}), disponible: flag(o, "disponible", "« disponible »") ?? true };
}

function parseDayChange(raw: unknown, i: number): DayChange {
  const o = asObj(raw, `Jour n°${i + 1}`);
  const jour = choice(o, "jour", DAY_KEYS, "le jour", true)!;
  const ferme = flag(o, "ferme", "« ferme »");
  if (ferme === undefined) return bad(`Dis si le ${jour} est fermé (« ferme »).`);
  const creneaux = (list(o, "creneaux", { max: 3, label: "les créneaux" }) ?? []).map((c, j) => {
    const co = asObj(c, `Créneau n°${j + 1}`);
    const debut = normalizeClock(co.debut, "Début du créneau");
    const fin = normalizeClock(co.fin, "Fin du créneau");
    if (fin <= debut) bad(`Le créneau ${debut}–${fin} finit avant de commencer.`);
    return [debut, fin] as [string, string];
  });
  if (!ferme && !creneaux.length) bad(`Donne au moins un créneau d'ouverture pour ce jour (« creneaux »), ou ferme = true.`);
  const sorted = [...creneaux].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  for (let k = 1; k < sorted.length; k++) if (sorted[k][0] < sorted[k - 1][1]) bad(`Les créneaux ${sorted[k - 1].join("–")} et ${sorted[k].join("–")} se chevauchent.`);
  return { jour, ferme, creneaux: ferme ? [] : sorted };
}

function parseSettings(o: Obj): SettingsArgs {
  const out: SettingsArgs = {};
  if (has(o, "commande_en_ligne")) {
    const c = asObj(o.commande_en_ligne, "La commande en ligne");
    const duree = number(c, "duree_creneau_min", { min: 10, max: 30, integer: true, label: "La durée d'un créneau" });
    if (duree !== undefined && ![10, 15, 20, 30].includes(duree)) bad("La durée d'un créneau doit valoir 10, 15, 20 ou 30 minutes.");
    out.commande_en_ligne = {
      a_emporter: flag(c, "a_emporter", "« a_emporter »"),
      livraison: flag(c, "livraison", "« livraison »"),
      frais_livraison: number(c, "frais_livraison", { min: 0, max: 100, label: "Les frais de livraison" }),
      minimum_commande: number(c, "minimum_commande", { min: 0, max: 500, label: "Le minimum de commande" }),
      rayon_km: number(c, "rayon_km", { min: 0, max: 100, label: "Le rayon de livraison" }),
      quartiers_livres: text(c, "quartiers_livres", { max: 500, allowEmpty: true, label: "Les quartiers livrés" }),
      duree_creneau_min: duree,
      capacite_par_creneau: number(c, "capacite_par_creneau", { min: 1, max: 200, integer: true, label: "La capacité par créneau" }),
      delai_preparation_min: number(c, "delai_preparation_min", { min: 0, max: 240, integer: true, label: "Le délai de préparation" }),
      jours_a_l_avance: number(c, "jours_a_l_avance", { min: 0, max: 14, integer: true, label: "Le nombre de jours à l'avance" }),
    };
  }
  if (has(o, "reservations")) {
    const r = asObj(o.reservations, "La réservation");
    const services = list(r, "services", { max: 6, label: "les services" })?.map((s, i) => {
      const so = asObj(s, `Service n°${i + 1}`);
      const name = text(so, "nom", { max: 30, required: true, label: "le nom du service" })!;
      const start = normalizeClock(so.debut, `Début du service « ${name} »`);
      const end = normalizeClock(so.fin, `Fin du service « ${name} »`);
      if (end <= start) bad(`Le service « ${name} » finit avant de commencer.`);
      return { name, start, end };
    });
    out.reservations = {
      activee: flag(r, "activee", "« activee »"),
      couverts_salle: number(r, "couverts_salle", { min: 1, max: 1000, integer: true, label: "Le nombre de couverts" }),
      couverts_max_par_reservation: number(r, "couverts_max_par_reservation", { min: 1, max: 200, integer: true, label: "La taille max d'une réservation" }),
      duree_table_min: number(r, "duree_table_min", { min: 15, max: 480, integer: true, label: "La durée d'une table" }),
      delai_min: number(r, "delai_min", { min: 0, max: 2880, integer: true, label: "Le délai avant une réservation" }),
      pas_creneaux_min: number(r, "pas_creneaux_min", { min: 5, max: 120, integer: true, label: "Le pas entre créneaux" }),
      services,
    };
  }
  if (has(o, "infos")) {
    const f = asObj(o.infos, "Les coordonnées");
    const email = text(f, "email", { max: 160, allowEmpty: true, label: "L'email" });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad(`L'email « ${email} » n'a pas l'air valide.`);
    let meat: Record<string, string> | undefined;
    if (has(f, "origines_viandes")) {
      const m = asObj(f.origines_viandes, "Les origines des viandes");
      meat = {};
      for (const k of Object.keys(m)) {
        if (!MEAT_KEYS.includes(k as (typeof MEAT_KEYS)[number])) bad(`Famille de viande inconnue « ${k} » (${MEAT_KEYS.join(", ")}).`);
        meat[k] = text(m, k, { max: 80, allowEmpty: true, label: `L'origine « ${k} »` }) ?? "";
      }
    }
    out.infos = {
      nom: text(f, "nom", { max: 80, label: "Le nom" }),
      adresse: text(f, "adresse", { max: 200, allowEmpty: true, label: "L'adresse" }),
      telephone: text(f, "telephone", { max: 30, allowEmpty: true, label: "Le téléphone" }),
      email,
      raison_sociale: text(f, "raison_sociale", { max: 120, allowEmpty: true, label: "La raison sociale" }),
      siret: text(f, "siret", { max: 20, allowEmpty: true, label: "Le SIRET" }),
      tva_intracom: text(f, "tva_intracom", { max: 20, allowEmpty: true, label: "Le numéro de TVA" }),
      mention_allergenes: text(f, "mention_allergenes", { max: 600, allowEmpty: true, label: "La mention allergènes" }),
      origines_viandes: meat,
      vitrine_en_ligne: flag(f, "vitrine_en_ligne", "« vitrine_en_ligne »"),
    };
  }
  if (has(o, "paiements_sur_place")) {
    const p = asObj(o.paiements_sur_place, "Les paiements sur place");
    out.paiements_sur_place = {
      carte_bancaire: flag(p, "carte_bancaire", "« carte_bancaire »"),
      apple_google_pay: flag(p, "apple_google_pay", "« apple_google_pay »"),
      especes: flag(p, "especes", "« especes »"),
      titres_restaurant: flag(p, "titres_restaurant", "« titres_restaurant »"),
    };
  }
  if (has(o, "standard")) {
    const s = asObj(o.standard, "Le standard");
    out.standard = {
      consignes: text(s, "consignes", { max: 2000, allowEmpty: true, label: "Les consignes du standard" }),
      je_confirme_moi_meme: flag(s, "je_confirme_moi_meme", "« je_confirme_moi_meme »"),
      sms_recapitulatif: flag(s, "sms_recapitulatif", "« sms_recapitulatif »"),
      voix: choice(s, "voix", VOICE_KEYS, "La voix"),
    };
  }
  return out;
}

function parseColor(o: Obj, key: string, label: string): string | null | undefined {
  if (!(key in o) || o[key] === undefined) return undefined;
  if (o[key] === null) return null;
  const v = typeof o[key] === "string" ? (o[key] as string).trim() : "";
  if (!HEX.test(v)) return bad(`${label} : une couleur #RRGGBB est attendue (reçu « ${String(o[key])} »).`);
  return v.toUpperCase();
}

function parseAppearance(o: Obj): AppearanceArgs {
  const out: AppearanceArgs = {};
  const principale = parseColor(o, "couleur_principale", "La couleur principale");
  if (principale !== undefined) out.couleur_principale = principale;
  const secondaire = parseColor(o, "couleur_secondaire", "La couleur secondaire");
  if (secondaire !== undefined) out.couleur_secondaire = secondaire;
  const appoint = parseColor(o, "couleur_appoint", "La couleur d'appoint");
  if (appoint !== undefined) out.couleur_appoint = appoint;
  if ("degrade_banniere" in o && o.degrade_banniere !== undefined) {
    if (o.degrade_banniere === null) out.degrade_banniere = null;
    else {
      const g = asObj(o.degrade_banniere, "Le dégradé");
      out.degrade_banniere = { haut: parseColor(g, "haut", "Le haut du dégradé")!, milieu: parseColor(g, "milieu", "Le milieu du dégradé")!, bas: parseColor(g, "bas", "Le bas du dégradé")! };
      if (!out.degrade_banniere.haut || !out.degrade_banniere.milieu || !out.degrade_banniere.bas) bad("Le dégradé demande trois couleurs : haut, milieu, bas.");
    }
  }
  const typo = choice(o, "typographie", TENANT_FONT_KEYS, "La typographie");
  if (typo) out.typographie = typo;
  const coins = choice(o, "coins", ROUNDNESS_KEYS, "Les coins");
  if (coins) out.coins = coins;
  const logo = flag(o, "afficher_logo", "« afficher_logo »");
  if (logo !== undefined) out.afficher_logo = logo;
  if (!Object.keys(out).length) bad("Rien à changer : donne au moins une couleur, une typographie, des coins ou le logo.");
  return out;
}

function parseTexts(o: Obj): TextsArgs {
  const textes = (list(o, "textes", { max: 30, label: "les textes" }) ?? []).map((t, i) => {
    const to = asObj(t, `Texte n°${i + 1}`);
    const champ = choice(to, "champ", PAGE_FIELD_KEYS.text, "Le champ", true)!;
    if (typeof to.valeur !== "string") return bad(`Il manque le nouveau texte du champ « ${champ} ».`);
    return { champ, valeur: to.valeur.trim() };
  });
  const sections = (list(o, "sections", { max: 12, label: "les sections" }) ?? []).map((s, i) => {
    const so = asObj(s, `Section n°${i + 1}`);
    const section = choice(so, "section", PAGE_FIELD_KEYS.toggle, "La section", true)!;
    const afficher = flag(so, "afficher", "« afficher »");
    if (afficher === undefined) return bad(`Dis si « ${section} » doit être affichée (« afficher »).`);
    return { section, afficher };
  });
  const rawSteps = list(o, "etapes_concept", { max: 6, label: "les étapes du concept" });
  const etapes_concept = rawSteps?.map((s, i) => {
    const so = asObj(s, `Étape n°${i + 1}`);
    return { title: text(so, "titre", { max: 60, required: true, label: "le titre de l'étape" })!, body: text(so, "texte", { max: 300, required: true, label: "le texte de l'étape" })! };
  });
  if (!textes.length && !sections.length && !etapes_concept) bad("Rien à changer : donne au moins un texte, une section ou les étapes.");
  return { textes, sections, ...(etapes_concept ? { etapes_concept } : {}) };
}

/** Les arguments d'un appel, vérifiés ; sinon un message en français pour le modèle. */
export function parseAssistantArgs<N extends ToolName>(name: N, input: unknown): { ok: true; args: ToolArgs[N] } | { ok: false; error: string } {
  try {
    const o = asObj(input ?? {}, "Les arguments");
    const args = parseByName(name, o);
    return { ok: true, args: args as ToolArgs[N] };
  } catch (e) {
    if (e instanceof ArgError) return { ok: false, error: e.message };
    throw e;
  }
}

function parseByName(name: ToolName, o: Obj): unknown {
  switch (name) {
    case "etat_de_mon_site":
    case "lire_activite":
    case "lire_avis":
    case "lire_carte":
    case "lire_reglages":
    case "lire_reservations":
    case "lire_textes_site":
      return {};
    case "ouvrir_page":
      return { page: choice(o, "page", NAV_TARGET_KEYS, "La page", true)!, raison: text(o, "raison", { max: 80, label: "La raison" }) };
    case "modifier_articles":
      return { changements: list(o, "changements", { max: 30, label: "les changements", required: true })!.map(parseArticleChange) };
    case "ajouter_articles":
      return { articles: list(o, "articles", { max: 15, label: "les plats", required: true })!.map(parseNewArticle) };
    case "retirer_article":
      return { article: text(o, "article", { max: 120, required: true, label: "le nom de l'article" })! };
    case "ordonner_carte":
      return {
        categorie: choice(o, "categorie", MENU_TYPE_KEYS, "La catégorie", true)!,
        ordre: list(o, "ordre", { max: 80, label: "l'ordre", required: true })!.map((n, i) => {
          if (typeof n !== "string" || !n.trim()) return bad(`L'article n°${i + 1} de l'ordre n'a pas de nom.`);
          return n.trim();
        }),
      };
    case "modifier_horaires": {
      const jours = list(o, "jours", { max: 7, label: "les jours", required: true })!.map(parseDayChange);
      if (new Set(jours.map((j) => j.jour)).size !== jours.length) bad("Un même jour apparaît deux fois.");
      return { jours };
    }
    case "gerer_fermetures": {
      const operation = choice(o, "operation", ["programmer", "supprimer", "fermer_maintenant", "rouvrir"] as const, "L'opération", true)!;
      const du = o.du === undefined || o.du === null ? undefined : parseDateIso(o.du, "Le premier jour");
      const au = o.au === undefined || o.au === null ? undefined : parseDateIso(o.au, "Le dernier jour");
      if ((operation === "programmer" || operation === "supprimer") && !du) bad("Donne la date (« du », AAAA-MM-JJ).");
      if (du && au && au < du) bad("Le dernier jour doit être après le premier.");
      return { operation, du, au, message: text(o, "message", { max: 160, allowEmpty: true, label: "Le message" }) };
    }
    case "modifier_reglages": {
      const s = parseSettings(o);
      if (!Object.keys(s).length) bad("Rien à changer : donne au moins un réglage.");
      return s;
    }
    case "modifier_apparence":
      return parseAppearance(o);
    case "modifier_textes_site":
      return parseTexts(o);
    case "gerer_equipe": {
      const operation = choice(o, "operation", ["ajouter", "modifier", "retirer"] as const, "L'opération", true)!;
      const args = {
        operation,
        membre: text(o, "membre", { max: 80, label: "Le membre" }),
        nom: text(o, "nom", { max: 80, label: "Le nom" }),
        role: text(o, "role", { max: 80, allowEmpty: true, label: "Le rôle" }),
        presentation: text(o, "presentation", { max: 400, allowEmpty: true, label: "La présentation" }),
      };
      if (operation === "ajouter" && !args.nom) bad("Il manque le nom du membre à ajouter (« nom »).");
      if (operation !== "ajouter" && !args.membre) bad("Dis quel membre est visé (« membre »).");
      return args;
    }
    case "gerer_actualite": {
      const operation = choice(o, "operation", ["publier", "brouillon", "masquer", "republier", "supprimer"] as const, "L'opération", true)!;
      const args = {
        operation,
        titre: text(o, "titre", { max: 120, label: "Le titre" }),
        texte: text(o, "texte", { max: 2000, label: "Le texte" }),
        actualite: text(o, "actualite", { max: 160, label: "L'actualité visée" }),
      };
      if ((operation === "publier" || operation === "brouillon") && (!args.titre || !args.texte)) bad("Une nouvelle actualité demande un titre et un texte.");
      if (operation !== "publier" && operation !== "brouillon" && !args.actualite) bad("Dis quelle actualité est visée (« actualite », son titre).");
      return args;
    }
    case "gerer_reservation": {
      const operation = choice(o, "operation", ["noter", "annuler"] as const, "L'opération", true)!;
      const args = {
        operation,
        nom: text(o, "nom", { max: 80, label: "Le nom" }),
        telephone: text(o, "telephone", { max: 30, allowEmpty: true, label: "Le téléphone" }),
        personnes: number(o, "personnes", { min: 1, max: 200, integer: true, label: "Le nombre de couverts" }),
        jour: text(o, "jour", { max: 40, label: "Le jour" }),
        heure: text(o, "heure", { max: 10, label: "L'heure" }),
        notes: text(o, "notes", { max: 300, allowEmpty: true, label: "La remarque" }),
        forcer: flag(o, "forcer", "« forcer »") ?? false,
        reservation: text(o, "reservation", { max: 60, label: "La réservation" }),
      };
      if (operation === "noter") {
        if (!args.nom) bad("Il manque le nom du client (« nom »).");
        if (!args.personnes) bad("Il manque le nombre de couverts (« personnes »).");
        if (!args.jour || !args.heure) bad("Il manque le jour ou l'heure de la réservation.");
      } else if (!args.reservation) bad("Donne la ref de la réservation à annuler (lire_reservations).");
      return args;
    }
    case "moderer_avis":
      return {
        avis: list(o, "avis", { max: 30, label: "les avis", required: true })!.map((a, i) => {
          const ao = asObj(a, `Avis n°${i + 1}`);
          return { ref: text(ao, "ref", { max: 60, required: true, label: "la ref de l'avis" })!, statut: choice(ao, "statut", ["publier", "masquer", "en_attente"] as const, "Le statut", true)! };
        }),
      };
    case "prevenir_pierre":
      return { message: text(o, "message", { max: 1000, required: true, label: "le message" })! };
    case "poser_photo": {
      const photo = number(o, "photo", { min: 1, max: 500, integer: true, label: "Le numéro de la photo" });
      if (photo === undefined) return bad("Dis quelle photo poser (« photo », son numéro).");
      const cible = choice(o, "cible", ["article", "emplacement", "logo", "logo_clair", "equipe"] as const, "La cible", true)!;
      const args = {
        photo,
        cible,
        article: text(o, "article", { max: 120, label: "Le plat" }),
        emplacement: choice(o, "emplacement", PHOTO_SLOTS, "L'emplacement"),
        membre: text(o, "membre", { max: 80, label: "Le membre" }),
      };
      if (cible === "article" && !args.article) bad("Dis sur quel plat poser la photo (« article »).");
      if (cible === "emplacement" && !args.emplacement) bad("Dis sur quel emplacement de la vitrine poser la photo (« emplacement »).");
      if (cible === "equipe" && !args.membre) bad("Dis sur quel membre de l'équipe poser la photo (« membre »).");
      return args;
    }
  }
}
