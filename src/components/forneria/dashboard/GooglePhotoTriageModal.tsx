"use client";
/**
 * Tri manuel des photos Google Maps : les photos défilent une par une, on
 * choisit l'article correspondant, on attribue, on passe, ou on termine (le
 * reste demeure en attente — le tri est reprenable). L'attribution est
 * OPTIMISTE : on enchaîne tout de suite sur la photo suivante pendant que le
 * serveur réhéberge en arrière-plan (`assignGooglePhoto`), un toast signale
 * un éventuel échec. Remplacer la photo d'un article déjà illustré demande
 * une confirmation.
 *
 * Affichage : version redimensionnée (=s1280) des URLs googleusercontent —
 * les originaux (2-3 Mo) sont trop lents. Une image qui ne charge pas n'est
 * JAMAIS passée automatiquement : placeholder + « Réessayer », la décision
 * reste humaine. « Revoir les photos passées » rattrape un Passer trop rapide.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Camera, ImageOff, RefreshCw } from "lucide-react";
import { Badge, Button, Select } from "../ui";
import { Modal } from "../Modal";
import { adminMenuTypes, type Cuisine } from "@/lib/forneria/cuisines";
import { googlePhotoVariant } from "@/lib/forneria/google-photo-url";
import { AI_IMAGE_STYLES, type AiImageStyleId } from "@/lib/forneria/ai-image-styles";
import {
  assignGooglePhoto,
  getGooglePhotosForTriage,
  restoreSkippedGooglePhotos,
  skipGooglePhoto,
  type TriagePhoto,
} from "@/lib/forneria/actions/google-photos";
import type { MenuItem } from "@/lib/forneria/types";

const ELIGIBLE_TYPES = ["pizza", "plat", "entree", "side", "dessert"];

/** Variante allégée (1280 px) — les URLs gstatic restent intactes. */
const displayUrl = (url: string) => googlePhotoVariant(url, 1280);

export function GooglePhotoTriageModal({
  menu,
  cuisine = "pizzeria",
  onClose,
  onChangeLink,
}: {
  menu: MenuItem[];
  /** Type de resto : libellés des groupes de types. */
  cuisine?: Cuisine;
  onClose: () => void;
  /** Photos d'un autre établissement ? Bascule vers la fenêtre de lancement (lien modifiable). */
  onChangeLink?: () => void;
}) {
  const router = useRouter();
  const [photos, setPhotos] = React.useState<TriagePhoto[] | null>(null);
  const [skippedCount, setSkippedCount] = React.useState(0);
  // Choix de session (écran d'entrée) : style IA, photo originale, ou rien
  // tant que l'utilisateur n'a pas cliqué — « Commencer le tri » reste grisé.
  const [choice, setChoice] = React.useState<AiImageStyleId | "original" | null>(null);
  const [started, setStarted] = React.useState(false);
  const [index, setIndex] = React.useState(0);
  const [selected, setSelected] = React.useState("");
  const [confirmReplace, setConfirmReplace] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [imgState, setImgState] = React.useState<"loading" | "ready" | "error">("loading");
  // Incrémenté par « Réessayer » : re-monte l'img avec un cache-buster.
  const [retryNonce, setRetryNonce] = React.useState(0);
  // Attributions faites pendant la session : compteur et 📷 à jour sans
  // attendre le refresh serveur.
  const [assignedIds, setAssignedIds] = React.useState<Set<string>>(new Set());

  const eligible = menu.filter((m) => ELIGIBLE_TYPES.includes(m.type || "pizza"));
  const hasPhoto = (m: MenuItem) => !!m.image_url || assignedIds.has(m.id);
  const illustrated = eligible.filter(hasPhoto).length;

  const load = React.useCallback(async () => {
    const res = await getGooglePhotosForTriage();
    if (!res.ok) {
      toast.error(res.error);
      onClose();
      return;
    }
    setPhotos(res.photos);
    setSkippedCount(res.skippedCount);
    setIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const photo = photos?.[index] ?? null;
  const aiStyle: AiImageStyleId | null = choice && choice !== "original" ? choice : null;

  // À chaque nouvelle photo : réinitialiser sélection, confirmation et état
  // de chargement.
  React.useEffect(() => {
    if (!photo) return;
    setSelected("");
    setConfirmReplace(false);
    setImgState("loading");
    setRetryNonce(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.id]);

  // Précharge la photo suivante pour un défilement fluide.
  React.useEffect(() => {
    const next = photos?.[index + 1];
    if (next && typeof window !== "undefined") {
      const img = new window.Image();
      img.src = displayUrl(next.image_url);
    }
  }, [photos, index]);

  const advance = () => setIndex((i) => i + 1);

  const assign = () => {
    if (!photo || !selected) return;
    const item = eligible.find((m) => m.id === selected);
    if (item && hasPhoto(item) && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    // Optimiste : on enchaîne tout de suite, le réhébergement serveur
    // (1-3 s) tourne en arrière-plan ; un toast signale l'échec éventuel.
    const photoId = photo.id;
    const itemId = selected;
    const itemName = item?.name;
    setAssignedIds((prev) => new Set(prev).add(itemId));
    advance();
    void assignGooglePhoto(photoId, itemId, aiStyle).then((res) => {
      if (!res.ok) {
        setAssignedIds((prev) => {
          const next = new Set(prev);
          next.delete(itemId);
          return next;
        });
        toast.error(itemName ? `« ${itemName} » : ${res.error}` : res.error);
        return;
      }
      const base = itemName ? `Photo ajoutée à « ${itemName} »` : "Photo attribuée";
      toast.success(aiStyle ? `${base} — visuel IA en cours.` : `${base}.`);
      router.refresh();
    });
  };

  const skip = () => {
    if (!photo) return;
    // Optimiste : décision rattrapable via « Revoir les photos passées ».
    void skipGooglePhoto(photo.id);
    setSkippedCount((n) => n + 1);
    advance();
  };

  const restoreSkipped = async () => {
    setRestoring(true);
    const res = await restoreSkippedGooglePhotos();
    setRestoring(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setPhotos(null);
    await load();
  };

  const groups = adminMenuTypes(cuisine).filter((t) => ELIGIBLE_TYPES.includes(t.value)).map((t) => ({
    ...t,
    items: eligible.filter((m) => (m.type || "pizza") === t.value),
  })).filter((g) => g.items.length);

  const total = photos?.length ?? 0;
  // Écran d'entrée : choix du rendu (style IA ou photo brute) pour la session.
  const choosing = photos !== null && total > 0 && !started;
  const finished = photos !== null && !choosing && index >= total;

  return (
    <Modal
      title="Photos Google"
      onClose={onClose}
      width={900}
      admin
      headerExtra={
        <Badge tone="basil">
          {illustrated}/{eligible.length} articles illustrés
        </Badge>
      }
      footer={
        choosing ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
            {onChangeLink && (
              <Button variant="ghost" onClick={onChangeLink} style={{ marginRight: "auto" }}>
                Mauvaise fiche ? Changer le lien
              </Button>
            )}
            <Button variant="ghost" onClick={onClose}>
              Annuler
            </Button>
            <Button variant="primary" onClick={() => setStarted(true)} disabled={!choice}>
              Commencer le tri
            </Button>
          </div>
        ) : !finished && photo ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ flex: 1, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
              Photo {index + 1} / {total}
            </span>
            <Button variant="ghost" onClick={onClose}>
              Terminer
            </Button>
            <Button variant="outline" onClick={skip}>
              Passer
            </Button>
            <Button variant="primary" onClick={assign} disabled={!selected}>
              {confirmReplace ? "Oui, remplacer" : "Attribuer"}
            </Button>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
            {finished && onChangeLink && (
              <Button variant="ghost" onClick={onChangeLink} style={{ marginRight: "auto" }}>
                Récupérer de nouvelles photos
              </Button>
            )}
            {finished && skippedCount > 0 && (
              <Button variant="outline" iconLeft={<RefreshCw size={14} />} onClick={restoreSkipped} disabled={restoring}>
                {restoring ? "Restauration…" : `Revoir les ${skippedCount} photos passées`}
              </Button>
            )}
            <Button variant="primary" onClick={onClose}>
              Fermer
            </Button>
          </div>
        )
      }
    >
      <div style={{ padding: "18px 22px" }}>
        {photos === null ? (
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
            Chargement des photos…
          </p>
        ) : choosing ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.5, color: "var(--ink-800)" }}>
              Comment veux-tu illustrer les articles avec ces photos ? Le choix vaut pour toute la session de
              tri : avec un style IA, chaque photo attribuée est retravaillée automatiquement en arrière-plan.
            </p>
            <div className="forn-triage-styles" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
              {AI_IMAGE_STYLES.map((s) => {
                const active = choice === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setChoice(s.id)}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      padding: 12,
                      textAlign: "left",
                      cursor: "pointer",
                      fontFamily: "var(--font-text)",
                      background: active ? "var(--tomato-50, #fdf0ec)" : "var(--surface-card)",
                      border: active ? "2px solid var(--tomato-500)" : "1px solid var(--border-hair)",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {s.example.pizza && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={s.example.pizza}
                        alt={`Exemple — ${s.label.pizza}`}
                        style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: "var(--radius-sm)" }}
                      />
                    )}
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>
                      Visuel IA — {s.label.pizza}
                    </span>
                    <span style={{ fontSize: 12, lineHeight: 1.45, color: "var(--text-muted)" }}>{s.description.pizza}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setChoice("original")}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  padding: 12,
                  textAlign: "left",
                  cursor: "pointer",
                  fontFamily: "var(--font-text)",
                  background: choice === "original" ? "var(--tomato-50, #fdf0ec)" : "var(--surface-card)",
                  border: choice === "original" ? "2px solid var(--tomato-500)" : "1px solid var(--border-hair)",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                <span style={{ width: "100%", aspectRatio: "1", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--ink-900)", borderRadius: "var(--radius-sm)" }}>
                  <Camera size={30} style={{ color: "var(--cream-100)" }} />
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)" }}>Garder la photo originale</span>
                <span style={{ fontSize: 12, lineHeight: 1.45, color: "var(--text-muted)" }}>
                  On garde les photos Google telles quelles, sans retouche IA.
                </span>
              </button>
            </div>
          </div>
        ) : finished ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-800)" }}>
              {total === 0 && skippedCount === 0
                ? "Aucune photo à trier — lance une récupération depuis le bouton « Photos Google »."
                : "C'est tout ! Toutes les photos ont été passées en revue."}
              {skippedCount > 0 && " Tu peux revoir les photos passées si tu as eu la main lourde."}
            </p>
            {aiStyle && assignedIds.size > 0 && (
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
                ✨ Les visuels IA sont en cours de génération — ils s&apos;appliqueront automatiquement, tu seras
                prévenu à chaque photo prête.
              </p>
            )}
          </div>
        ) : photo ? (
          <div className="forn-triage-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(260px, 1fr)", gap: 18 }}>
            <div style={{ position: "relative", background: "var(--ink-900)", borderRadius: "var(--radius-sm)", display: "flex", alignItems: "center", justifyContent: "center", minHeight: 320, maxHeight: "min(56vh, 520px)", overflow: "hidden" }}>
              {imgState === "error" ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: 20, textAlign: "center" }}>
                  <ImageOff size={28} style={{ color: "var(--cream-100)" }} />
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--cream-100)" }}>
                    Cette image ne charge pas — réessaie, ou passe-la avec le bouton « Passer ».
                  </span>
                  <Button
                    variant="outline"
                    iconLeft={<RefreshCw size={14} />}
                    onClick={() => {
                      setImgState("loading");
                      setRetryNonce((n) => n + 1);
                    }}
                  >
                    Réessayer
                  </Button>
                </div>
              ) : (
                <>
                  {imgState === "loading" && (
                    <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--cream-100)" }}>
                      Chargement de la photo…
                    </span>
                  )}
                  {/* Domaine googleusercontent non configuré pour next/image ; photo
                      visible uniquement par l'admin pendant le tri. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={`${photo.id}-${retryNonce}`}
                    src={retryNonce ? `${displayUrl(photo.image_url)}#retry-${retryNonce}` : displayUrl(photo.image_url)}
                    alt={`Photo Google ${index + 1}`}
                    referrerPolicy="no-referrer"
                    style={{ width: "100%", height: "100%", objectFit: "contain", opacity: imgState === "ready" ? 1 : 0 }}
                    onLoad={() => setImgState("ready")}
                    onError={() => setImgState("error")}
                  />
                </>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Select
                label="Article correspondant"
                value={selected}
                onChange={(e) => {
                  setSelected(e.target.value);
                  setConfirmReplace(false);
                }}
              >
                <option value="">— Choisir un article —</option>
                {groups.map((g) => (
                  <optgroup key={g.value} label={g.label}>
                    {g.items.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {hasPhoto(m) ? " 📷" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
              {confirmReplace && (
                <div style={{ background: "var(--tomato-50, #fdf0ec)", border: "1px solid var(--tomato-500)", borderRadius: "var(--radius-sm)", padding: "10px 12px", fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.5, color: "var(--ink-900)" }}>
                  Cet article a déjà une photo — clique sur « Oui, remplacer » pour la remplacer par celle-ci.
                </div>
              )}
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, lineHeight: 1.5, color: "var(--text-muted)" }}>
                📷 = article déjà illustré. « Passer » écarte la photo (récupérable via « Revoir les photos
                passées » en fin de tri) ; « Terminer » garde les photos restantes pour plus tard.
              </span>
            </div>
          </div>
        ) : null}
      </div>
      <style>{`@media (max-width: 720px){ .forn-triage-grid{ grid-template-columns: 1fr !important; } .forn-triage-styles{ grid-template-columns: 1fr !important; } }`}</style>
    </Modal>
  );
}
