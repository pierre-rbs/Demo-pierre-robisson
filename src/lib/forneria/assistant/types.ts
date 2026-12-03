/**
 * Forneria — assistant du tableau de bord : les types partagés entre la route
 * de chat, les server actions et le panneau. Module pur (client et serveur).
 */

/** Une ligne de carte : « Margherita : 10,00 € → 11,00 € ». */
export type CardLine = {
  label: string;
  before?: string | null;
  after: string;
  /** Pastille de couleur (hex) — changements d'apparence. */
  swatch?: string | null;
};

export type ActionStatus = "pending" | "executing" | "done" | "failed" | "cancelled" | "expired" | "superseded";

/** Ce que le pizzaiolo voit d'une action préparée, avant et après son clic. */
export type CardPreview = {
  title: string;
  lines: CardLine[];
  /** Avertissement sous les lignes (« le client ne sera pas prévenu »…). */
  note?: string | null;
  /** Geste sans retour (suppression) : bouton rouge et libellé explicite. */
  danger?: boolean;
  /** Photo proposée (et celle qu'elle remplace). */
  image?: { before?: string | null; after: string } | null;
  confirmLabel?: string | null;
};

export type AssistantCard = CardPreview & {
  id: string;
  kind: string;
  status: ActionStatus;
  /** Après le clic : « C'est fait », ou pourquoi ça n'a pas marché. */
  resultMessage?: string | null;
  /** Lien « Voir » une fois la carte validée. */
  href?: string | null;
  expiresAt?: string | null;
};

/** Ce que le panneau affiche d'une réponse, dans l'ordre. */
export type DisplayBlock =
  | { type: "text"; text: string }
  | { type: "card"; actionId: string }
  | { type: "nav"; href: string; label: string; external?: boolean };

/** Événements du flux NDJSON de POST /api/dashboard/assistant. */
export type AssistantEvent =
  | { type: "turn"; conversationId: string; turnId: string; seq: number }
  | { type: "text"; delta: string }
  | { type: "status"; label: string }
  | { type: "card"; card: AssistantCard }
  | { type: "card_status"; id: string; status: ActionStatus }
  | { type: "nav"; href: string; label: string; external?: boolean }
  /** Pas d'appel au modèle : budget du mois atteint, message en cours ailleurs… */
  | { type: "notice"; kind: "budget" | "busy" | "disabled" | "limit"; message: string }
  | { type: "error"; message: string }
  | { type: "done" };

/** Une photo jointe à la conversation, numérotée pour le modèle (« Photo 2 »). */
export type AssistantPhoto = { n: number; url: string };

/** Un tour tel que le panneau le recharge. */
export type AssistantTurnView = {
  id: string;
  seq: number;
  userText: string;
  photos: AssistantPhoto[];
  display: DisplayBlock[];
  status: "streaming" | "done" | "interrupted" | "refused" | "error";
  feedback: -1 | 1 | null;
};

export type AssistantConversationView = {
  conversationId: string | null;
  turns: AssistantTurnView[];
  cards: AssistantCard[];
};
