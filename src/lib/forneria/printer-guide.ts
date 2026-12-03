/**
 * Forneria — le guide « Relier ton imprimante » de Réglages › Caisse & cuisine :
 * trois configurations, leurs étapes, et les trois questions qui trouvent la
 * bonne quand le pizzaiolo ne sait pas quelle imprimante il a.
 *
 * Module PUR (texte et décisions, aucun rendu) : les scènes animées vivent dans
 * PrinterScenes.tsx, le déroulé dans PrinterGuide.tsx. Les libellés cités entre
 * guillemets sont ceux de l'écran — les changer ici quand l'écran change.
 *
 * Une étape peut porter une ACTION : le vrai réglage, posé dans l'étape même
 * (interrupteurs, clé, URL, bon de test) — on configure en lisant, sans aller
 * chercher le bouton ailleurs.
 */

export type PrinterSetup = "pc" | "epson" | "star";

export type GuideScene = "usb" | "defaultp" | "kiosk" | "toggle" | "test" | "lan" | "ipsheet" | "webconfig" | "key" | "paste";

export type GuideAction =
  /** Copier `--kiosk-printing`. */
  | "copyFlag"
  /** « Imprimer un bon pour chaque commande » + « Ce PC imprime les bons ». */
  | "stationToggles"
  /** Générer la clé d'accès, afficher et copier l'URL de l'imprimante réseau. */
  | "networkKey"
  /** L'URL à coller, et l'attente de la première connexion de l'imprimante. */
  | "networkUrl"
  /** Activer l'impression puis tirer un bon de test, suivi jusqu'à « imprimé ». */
  | "enableAndTest";

export type GuideStep = {
  scene: GuideScene;
  title: string;
  body: string;
  /** Un chemin dans un autre logiciel (Windows…), en fil d'Ariane. */
  path?: string[];
  tip?: string;
  action?: GuideAction;
};

export type SetupInfo = {
  name: string;
  /** Ce que la carte du choix promet, en une phrase. */
  pitch: string;
  /** Rappel sous le nom, dans la colonne des étapes. */
  sub: string;
  badges: string[];
  /** La marque sérigraphiée sur l'imprimante dessinée. */
  mark: string;
  /** Rubrique de la page de réglages de l'imprimante réseau. */
  menu?: string;
  /** Le champ où coller l'URL. */
  field?: string;
  /** Le modèle imprimé sur la fiche d'état dessinée. */
  sheet?: string;
  steps: GuideStep[];
};

export const KIOSK_FLAG = "--kiosk-printing";

const NETWORK_TEST_TIP = "Rien au bout d'une minute ? Vérifie l'adresse collée, et que l'imprimante est bien branchée sur la box.";

export const PRINTER_SETUPS: Record<PrinterSetup, SetupInfo> = {
  pc: {
    name: "Branchée sur le PC du comptoir",
    pitch: "En USB ou en réseau, toutes marques. Le PC imprime les bons tant qu'un onglet Forneria est ouvert.",
    sub: "Toutes marques, USB ou réseau. Le PC imprime tant qu'un onglet Forneria est ouvert.",
    badges: ["Le plus simple", "Toutes marques · 5 étapes"],
    mark: "",
    steps: [
      {
        scene: "usb",
        title: "Branche l'imprimante au PC",
        body: "Relie l'imprimante à l'ordinateur du comptoir avec son câble USB, puis allume-la. Si Windows ne la reconnaît pas tout seul, installe le pilote du fabricant (sur le site d'Epson, de Star…).",
        tip: "Elle est déjà en réseau ? Ça marche aussi : il suffit qu'elle soit installée sur ce PC.",
      },
      {
        scene: "defaultp",
        title: "Mets-la par défaut",
        path: ["Paramètres", "Bluetooth et appareils", "Imprimantes et scanners"],
        body: "Choisis ton imprimante de tickets, puis « Définir par défaut ». Dans ses préférences, règle le papier sur 80 mm.",
        tip: "Décoche « Laisser Windows gérer mon imprimante par défaut » : sinon Windows en choisit une autre tout seul.",
      },
      {
        scene: "kiosk",
        title: "Imprimer sans cliquer",
        body: "Clic droit sur le raccourci de Chrome, puis Propriétés. Dans le champ « Cible », ajoute ceci à la fin, après un espace. Ferme ensuite Chrome complètement et rouvre-le par ce raccourci.",
        tip: "Sans ce réglage, chaque bon ouvre la fenêtre d'impression : ça marche, mais il faut cliquer « Imprimer ». Edge accepte le même réglage.",
        action: "copyFlag",
      },
      {
        scene: "toggle",
        title: "Active ce PC",
        body: "Sur le PC relié à l'imprimante, allume les deux interrupteurs ci-dessous : Forneria imprime un bon par commande, et c'est ce PC qui les sort.",
        tip: "Ce réglage ne vaut que pour cet ordinateur : ton téléphone ne se mettra pas à imprimer.",
        action: "stationToggles",
      },
      {
        scene: "test",
        title: "Fais un essai",
        body: "Tire un bon de test : il sort en quelques secondes. Pendant le service, garde un onglet Forneria ouvert sur ce PC, n'importe quelle page.",
        tip: "Rien ne sort ? Vérifie que l'imprimante par défaut est bien celle des tickets, et que le bouton « Impression » est vert en haut du tableau de bord.",
        action: "enableAndTest",
      },
    ],
  },
  epson: {
    name: "Epson en réseau",
    pitch: "TM-m30, TM-m50, TM-T88… branchée sur la box : elle vient chercher les bons seule, sans PC allumé.",
    sub: "Branchée sur la box : elle vient chercher les bons seule, sans PC allumé.",
    badges: ["Server Direct Print · 6 étapes"],
    mark: "EPSON",
    menu: "Server Direct Print",
    field: "URL",
    sheet: "EPSON TM-m30III",
    steps: [
      {
        scene: "lan",
        title: "Branche-la sur la box",
        body: "Relie l'imprimante à ta box internet avec un câble réseau (prise RJ45), puis allume-la.",
        tip: "Elle est en Wi-Fi ? Connecte-la d'abord à ton réseau avec l'application Epson TM Utility.",
      },
      {
        scene: "ipsheet",
        title: "Trouve son adresse",
        body: "À l'allumage, elle imprime souvent un ticket avec son adresse. Sinon : éteins-la, maintiens le bouton FEED et rallume-la, elle imprime sa fiche d'état. Note l'« IP Address », du type 192.168.1.35.",
      },
      {
        scene: "webconfig",
        title: "Ouvre sa page de réglages",
        body: "Sur un ordinateur relié à la même box, tape son adresse dans le navigateur, par exemple http://192.168.1.35. Un avertissement de sécurité peut s'afficher : continue.",
        tip: "Un mot de passe est demandé ? Il est sur l'étiquette de l'imprimante ou dans sa notice.",
      },
      {
        scene: "key",
        title: "Crée ton adresse Forneria",
        body: "C'est l'adresse que l'imprimante viendra interroger pour chercher tes bons. Crée-la ci-dessous, puis copie-la.",
        tip: "Garde cette adresse pour toi : elle donne accès à tes bons de commande.",
        action: "networkKey",
      },
      {
        scene: "paste",
        title: "Colle-la dans l'imprimante",
        body: "Dans la page de l'imprimante, rubrique « Server Direct Print » : active-la, colle l'adresse dans « URL », règle l'intervalle sur 5 secondes, puis enregistre. Forneria te dit ici quand elle se connecte.",
        action: "networkUrl",
      },
      {
        scene: "test",
        title: "Active et fais un essai",
        body: "Active l'impression des bons, puis tire un bon de test. Il sort tout seul : plus besoin de PC allumé.",
        tip: NETWORK_TEST_TIP,
        action: "enableAndTest",
      },
    ],
  },
  star: {
    name: "Star en réseau",
    pitch: "mC-Print3, TSP143IV… branchée sur la box : elle vient chercher les bons seule, sans PC allumé.",
    sub: "Branchée sur la box : elle vient chercher les bons seule, sans PC allumé.",
    badges: ["CloudPRNT · 6 étapes"],
    mark: "STAR",
    menu: "CloudPRNT",
    field: "Server URL",
    sheet: "Star mC-Print3",
    steps: [
      {
        scene: "lan",
        title: "Branche-la sur la box",
        body: "Relie l'imprimante à ta box internet avec un câble réseau (prise RJ45), puis allume-la.",
        tip: "Elle est en Wi-Fi ? Connecte-la d'abord à ton réseau avec l'application Star Quick Setup Utility.",
      },
      {
        scene: "ipsheet",
        title: "Trouve son adresse",
        body: "À l'allumage, elle imprime souvent un ticket avec son adresse. Sinon : éteins-la, maintiens le bouton FEED et rallume-la, elle imprime sa fiche. Note l'adresse IP, du type 192.168.1.35.",
      },
      {
        scene: "webconfig",
        title: "Ouvre sa page de réglages",
        body: "Sur un ordinateur relié à la même box, tape son adresse dans le navigateur, par exemple http://192.168.1.35. Un avertissement de sécurité peut s'afficher : continue.",
        tip: "Identifiant « root » et mot de passe « public », s'ils n'ont jamais été changés.",
      },
      {
        scene: "key",
        title: "Crée ton adresse Forneria",
        body: "C'est l'adresse que l'imprimante viendra interroger pour chercher tes bons. Crée-la ci-dessous, puis copie-la.",
        tip: "Garde cette adresse pour toi : elle donne accès à tes bons de commande.",
        action: "networkKey",
      },
      {
        scene: "paste",
        title: "Colle-la dans l'imprimante",
        body: "Dans la page de l'imprimante, rubrique « CloudPRNT » : active-le, colle l'adresse dans « Server URL », règle l'intervalle sur 5 secondes, puis enregistre : l'imprimante redémarre. Forneria te dit ici quand elle se connecte.",
        action: "networkUrl",
      },
      {
        scene: "test",
        title: "Active et fais un essai",
        body: "Active l'impression des bons, puis tire un bon de test. Il sort tout seul : plus besoin de PC allumé.",
        tip: NETWORK_TEST_TIP,
        action: "enableAndTest",
      },
    ],
  },
};

/** Le chemin par lequel l'imprimante est passée, tel que la base le note. */
export type PrinterVia = "navigateur" | "epson" | "star";

export const VIA_SETUP: Record<PrinterVia, PrinterSetup> = { navigateur: "pc", epson: "epson", star: "star" };

/* --------------------------------------------------------------------------
 * « Je ne sais pas quelle est mon imprimante » : trois questions
 * ------------------------------------------------------------------------ */

export type FinderLink = "usb" | "box" | "wifi" | "none";
export type FinderBrand = "epson" | "star" | "other";

export type FinderAnswers = { link?: FinderLink; brand?: FinderBrand; model?: string };

export const FINDER_LINKS: { id: FinderLink; title: string; sub: string }[] = [
  { id: "usb", title: "Vers l'ordinateur", sub: "Un câble USB, avec une prise plate" },
  { id: "box", title: "Vers la box internet", sub: "Un câble réseau, avec une prise large et un petit clip" },
  { id: "wifi", title: "Aucun câble : elle est en Wi-Fi", sub: "Elle est reliée sans fil à ta box" },
  { id: "none", title: "Elle n'est pas encore installée", sub: "Tu viens de l'acheter, ou elle est encore dans son carton" },
];

export const FINDER_BRANDS: { id: FinderBrand; title: string; sub: string }[] = [
  { id: "epson", title: "Epson", sub: "Le nom du modèle commence souvent par TM-" },
  { id: "star", title: "Star", sub: "Star Micronics : mC-Print, TSP…" },
  { id: "other", title: "Une autre marque", sub: "Bixolon, Sunmi, HP… ou pas de marque visible" },
];

/**
 * Les modèles qui savent venir chercher les bons tout seuls. « Un autre
 * modèle » est toujours là, et mène au PC du comptoir : le choix sûr.
 */
export const FINDER_MODELS: Record<"epson" | "star", { title: string; sub: string; ok: boolean }[]> = {
  epson: [
    { title: "TM-m30II ou TM-m30III", sub: "Compatible Server Direct Print", ok: true },
    { title: "TM-m50", sub: "Compatible Server Direct Print", ok: true },
    { title: "TM-T88VI ou TM-T88VII", sub: "Compatible Server Direct Print", ok: true },
    { title: "Un autre modèle (TM-T20…)", sub: "Ou je ne trouve pas l'étiquette", ok: false },
  ],
  star: [
    { title: "mC-Print3", sub: "Compatible CloudPRNT", ok: true },
    { title: "TSP143IV ou TSP100IV", sub: "Compatible CloudPRNT", ok: true },
    { title: "Un autre modèle", sub: "Ou je ne trouve pas l'étiquette", ok: false },
  ],
};

export type FinderStep = "link" | "brand" | "model";

/**
 * La configuration conseillée, ou la question suivante tant qu'il en faut
 * une. Dans le doute, toujours le PC du comptoir : il marche avec tout.
 */
export function recommendSetup(a: FinderAnswers): { setup: PrinterSetup; why: string } | { next: FinderStep } {
  if (!a.link) return { next: "link" };
  if (a.link === "usb") {
    return { setup: "pc", why: "Elle est branchée sur le PC du comptoir : c'est lui qui imprimera les bons, quelle que soit la marque de l'imprimante." };
  }
  if (a.link === "none") {
    return { setup: "pc", why: "Le plus simple pour démarrer : branche-la en USB sur le PC du comptoir. Ça marche avec toutes les imprimantes." };
  }
  if (!a.brand) return { next: "brand" };
  if (a.brand === "other") {
    return { setup: "pc", why: "Seules les Epson et les Star savent venir chercher les bons toutes seules. Installe-la sur le PC du comptoir : elle imprimera pareil." };
  }
  if (!a.model) return { next: "model" };
  const model = FINDER_MODELS[a.brand].find((m) => m.title === a.model);
  if (!model?.ok) {
    return { setup: "pc", why: "Ce modèle ne sait pas venir chercher les bons tout seul. Pas grave : installe-le sur le PC du comptoir, il imprimera pareil." };
  }
  return { setup: a.brand, why: `Ton ${model.title} sait venir chercher les bons tout seul sur internet : aucun PC à laisser allumé.` };
}

/** « à l'instant », « il y a 3 min », « il y a 2 h », « le 28/09 » — le dernier passage de l'imprimante. */
export function seenLabel(iso: string | null, now: Date = new Date()): string | null {
  if (!iso) return null;
  const s = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  const d = new Date(iso);
  return `le ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Vue dans les deux dernières minutes : elle sonde, elle est là. */
export function isPrinterOnline(iso: string | null, now: Date = new Date()): boolean {
  return !!iso && now.getTime() - Date.parse(iso) < 2 * 60_000;
}
