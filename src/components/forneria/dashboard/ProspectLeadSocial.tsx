"use client";
/**
 * Forneria — le passage social d'un lead du vivier : la colonne d'état du
 * tableau de la Base, et le bloc de gestes cochables de sa fiche.
 *
 * Le geste, dans la vraie vie : avant d'écrire à une pizzeria, on s'abonne à son
 * compte et on aime sa dernière publication. Le DM qui suit arrive d'un compte
 * que le pizzaiolo a déjà vu passer — c'est la moitié du travail.
 *
 * Ce que ces deux vues ajoutent au serveur MCP (prospection_social_a_faire /
 * prospection_social_fait) : la possibilité de DÉCOCHER. Le MCP est idempotent
 * pour qu'une session de 6 000 fiches se rejoue après interruption sans repasser
 * sur les comptes déjà visités ; il n'a donc aucun moyen de remettre un geste à
 * zéro. Ici c'est l'inverse qu'il faut : je me suis trompé de fiche, ou
 * l'abonnement n'a pas pris, et je dois pouvoir le dire. Les deux cohabitent
 * dans store.markLeadSocial — `gestures` pose, `clear` retire.
 *
 * Les liens utilisés sont instagram_url et facebook_url, et eux seuls :
 * link_suggestions et rejected_links sont des pistes, pas des comptes. S'abonner
 * sur la foi d'une piste écrirait une trace fausse.
 */
import * as React from "react";
import { Facebook, Heart, Instagram, StickyNote, UserCheck } from "lucide-react";
import { Button, Checkbox, Textarea } from "../ui";
import {
  SOCIAL_FILTERS,
  SOCIAL_GESTURES,
  SOCIAL_NETWORKS,
  SOCIAL_NOTE_MAX,
  formatActivityAt,
  formatSocialAt,
  lastSocialAt,
  pendingSocialGestures,
  socialStatus,
} from "@/lib/forneria/crm-leads";
import type { ProspectLeadRow, SocialFilter, SocialGesture, SocialNetwork } from "@/lib/forneria/crm-leads";
import { setProspectLeadSocial } from "@/lib/forneria/actions/crm-leads";

const NETWORK_ICONS: Record<SocialNetwork, typeof Instagram> = {
  instagram: Instagram,
  facebook: Facebook,
};

/** L'abonnement d'abord, le like ensuite : l'ordre dans lequel on les fait. */
const GESTURE_ICONS = { follow: UserCheck, like: Heart } as const;

/** Les quatre états, peints en trois couleurs : « abonné, reste à aimer » est
 *  du travail en cours, il partage l'ambre de « à faire ». Ce qui doit se lire
 *  sans lire, c'est bien trois choses — rien à faire ici, du travail qui
 *  attend, c'est passé — et le libellé dit laquelle des deux moitiés il reste. */
const STATUS_COLORS: Record<SocialFilter, string> = {
  none: "var(--stone-400)",
  todo: "var(--amber-500)",
  partial: "var(--amber-500)",
  done: "var(--basil-700)",
};

const STATUS_UI = Object.fromEntries(SOCIAL_FILTERS.map((f) => [f.value, f])) as Record<
  SocialFilter,
  (typeof SOCIAL_FILTERS)[number]
>;

/* --------------------------------------------------- Colonne du tableau */

/**
 * L'état social d'une ligne, en une cellule. Les gestes d'un réseau qu'on ne
 * connaît pas ne s'affichent pas du tout — une pastille éteinte pour Facebook
 * sur une maison qui n'a pas de Page se lirait « il reste ça à faire », alors
 * qu'il n'y a rien à faire.
 *
 * Cliquable : c'est de là qu'on ouvre la fiche pour cocher.
 */
export function LeadSocialCell({ lead, onOpen }: { lead: ProspectLeadRow; onOpen: () => void }) {
  const status = socialStatus(lead);
  const ui = STATUS_UI[status];
  const pending = pendingSocialGestures(lead);
  const known = SOCIAL_NETWORKS.filter((n) => lead[n.urlField]);
  const lastAt = lastSocialAt(lead);
  const last = formatActivityAt(lastAt);

  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${ui.help}\nOuvrir la fiche pour cocher.`}
      aria-label={`Passage social de ${lead.name} — ${ui.label}`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 3,
        alignItems: "flex-start",
        border: "none",
        background: "none",
        padding: 0,
        cursor: "pointer",
        textAlign: "left",
        font: "inherit",
      }}
    >
      <span style={{ fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 600, color: STATUS_COLORS[status] }}>
        {status === "todo" ? `${pending.length} à faire` : ui.short}
      </span>

      {known.length > 0 && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {known.map((network) => {
            const NetworkIcon = NETWORK_ICONS[network.value];
            return (
              <span key={network.value} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                <NetworkIcon size={13} aria-hidden style={{ color: "var(--stone-400)" }} />
                {SOCIAL_GESTURES.filter((g) => g.network === network.value).map((gesture) => {
                  const at = lead[gesture.field];
                  const GestureIcon = GESTURE_ICONS[gesture.kind];
                  return (
                    <GestureIcon
                      key={gesture.value}
                      size={13}
                      aria-hidden
                      // Plein = fait. Le trait creux d'un geste en attente est le
                      // même que celui d'un geste fait : seule la couleur bouge,
                      // pour que l'œil compare des formes identiques.
                      fill={at && gesture.kind === "like" ? "currentColor" : "none"}
                      style={{ color: at ? "var(--basil-700)" : "var(--stone-300)" }}
                    />
                  );
                })}
              </span>
            );
          })}
        </span>
      )}

      {/* Quand on est passé : c'est ce qui fait ressortir la session du jour,
          et ce qui dit depuis combien de temps la maison a vu Forneria. */}
      {last && (
        <span
          title={`Dernier geste : ${formatSocialAt(lastAt)}`}
          style={{ fontFamily: "var(--font-text)", fontSize: 11.5, fontWeight: last.today ? 600 : 400, color: last.today ? "var(--basil-700)" : "var(--text-muted)" }}
        >
          {last.text}
        </span>
      )}

      {lead.socialNote && (
        <span
          title={lead.socialNote}
          style={{ display: "inline-flex", alignItems: "center", gap: 3, fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--amber-500)", maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        >
          <StickyNote size={11} aria-hidden style={{ flex: "none" }} />
          {lead.socialNote}
        </span>
      )}
    </button>
  );
}

/* --------------------------------------------------- Bloc de la fiche */

/**
 * Les quatre gestes, cochables à la main, et la note de ce qui a bloqué.
 *
 * Un geste dont on ne connaît pas le réseau est DÉSACTIVÉ, pas masqué : sans
 * ça, une case qui manque se lit comme un bug. Désactivée, elle dit pourquoi —
 * et le chemin pour la débloquer (renseigner le lien) est deux champs plus haut
 * dans la même fenêtre.
 *
 * Aimer sans s'être abonné est autorisé : un compte suivi de longue date depuis
 * le téléphone n'a pas de date d'abonnement ici, et rien ne justifie de bloquer
 * le like pour ça.
 */
export function LeadSocialPanel({ lead, onSaved }: { lead: ProspectLeadRow; onSaved: (lead: ProspectLeadRow) => void }) {
  const [note, setNote] = React.useState(lead.socialNote ?? "");
  /** Le geste (ou la note) dont l'enregistrement est en vol. */
  const [busy, setBusy] = React.useState<SocialGesture | "note" | null>(null);
  /** Le curseur est dans le champ : la note du serveur ne doit pas écraser ce
   *  qu'on est en train de taper. */
  const editing = React.useRef(false);
  const [error, setError] = React.useState<string | null>(null);
  const status = socialStatus(lead);

  // La fiche a pu bouger sous nos pieds (recherche assistée, autre onglet) : le
  // champ suit, sauf pendant la frappe.
  React.useEffect(() => {
    if (!editing.current) setNote(lead.socialNote ?? "");
  }, [lead.socialNote]);

  const save = async (what: SocialGesture | "note", input: Parameters<typeof setProspectLeadSocial>[1]) => {
    setError(null);
    setBusy(what);
    const res = await setProspectLeadSocial(lead.id, input);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved(res.lead);
  };

  /** Cocher pose la date du moment ; décocher la retire. Il n'y a pas de
   *  troisième état : une date qu'on ne reconnaît plus ne vaut rien. */
  const toggle = (gesture: SocialGesture, done: boolean) =>
    void save(gesture, done ? { clear: [gesture] } : { gestures: [gesture] });

  const noteChanged = note.trim() !== (lead.socialNote ?? "");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "12px 14px", background: "var(--cream-100)", borderRadius: "var(--radius-sm)" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <strong style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 13.5, letterSpacing: "0.04em", color: "var(--ink-900)" }}>
          Passage social
        </strong>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 600, color: STATUS_COLORS[status] }} title={STATUS_UI[status].help}>
          {STATUS_UI[status].label}
        </span>
      </div>

      <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
        S&apos;abonner et aimer la dernière publication avant d&apos;écrire : le DM arrive d&apos;un compte déjà vu passer. Décocher remet la date à
        zéro — c&apos;est ce qu&apos;on fait quand l&apos;abonnement n&apos;a pas pris.
      </p>

      {SOCIAL_NETWORKS.map((network) => {
        const url = lead[network.urlField];
        const NetworkIcon = NETWORK_ICONS[network.value];
        return (
          <div key={network.value} style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: url ? "var(--ink-900)" : "var(--stone-400)" }}>
              <NetworkIcon size={14} aria-hidden />
              {network.label}
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" style={{ fontWeight: 400, fontSize: 12, color: "var(--tomato-600)" }}>
                  ouvrir le compte
                </a>
              ) : (
                <span style={{ fontWeight: 400, fontSize: 12, fontStyle: "italic" }}>compte inconnu</span>
              )}
            </span>

            {SOCIAL_GESTURES.filter((g) => g.network === network.value).map((gesture) => {
              const at = formatSocialAt(lead[gesture.field]);
              const disabled = !url || busy !== null;
              return (
                // Le title va sur l'enveloppe : Checkbox pose ses props restantes
                // sur l'<input>, qui est masqué — un tooltip y serait invisible,
                // et c'est justement sur la case grisée qu'on vient le chercher.
                <span
                  key={gesture.value}
                  title={url ? gesture.label : `Aucune adresse ${network.label} sur cette fiche — renseigne-la plus haut pour pouvoir cocher.`}
                  style={{ display: "inline-flex", marginLeft: 4 }}
                >
                  <Checkbox
                    checked={!!lead[gesture.field]}
                    disabled={disabled}
                    onChange={() => toggle(gesture.value, !!lead[gesture.field])}
                    style={{ fontSize: 13.5 }}
                    label={
                      <span style={{ display: "inline-flex", flexDirection: "column" }}>
                        <span>{gesture.short}</span>
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {at ?? (url ? "pas encore fait" : "réseau inconnu")}
                        </span>
                      </span>
                    }
                  />
                </span>
              );
            })}
          </div>
        );
      })}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Textarea
          label="Ce qui a bloqué"
          rows={2}
          value={note}
          maxLength={SOCIAL_NOTE_MAX}
          placeholder="Compte privé, lien mort, aucune publication…"
          hint={`${SOCIAL_NOTE_MAX} signes au plus · vide = efface la note`}
          onFocus={() => {
            editing.current = true;
          }}
          onBlur={() => {
            editing.current = false;
          }}
          onChange={(e) => setNote(e.target.value)}
        />
        {noteChanged && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => void save("note", { note: note.trim() })}
            style={{ alignSelf: "flex-start" }}
          >
            {note.trim() ? "Enregistrer la note" : "Effacer la note"}
          </Button>
        )}
      </div>

      {error && (
        <div style={{ padding: "8px 12px", borderRadius: "var(--radius-sm)", background: "#fdeeea", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13 }}>{error}</div>
      )}
    </div>
  );
}
