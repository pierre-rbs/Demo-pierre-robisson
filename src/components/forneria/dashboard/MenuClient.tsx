"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Plus, Camera, Check, Crosshair, CupSoda, Flame, GripVertical, Layers, Pencil, Percent, Tags, Trash2, Sparkles, Download, Upload, UtensilsCrossed } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge, Button, Card, Checkbox, IconButton, Input, PriceTag, Select, Switch, Tag, Textarea } from "../ui";
import { AllergenChips, AllergenReviewBanner, AllergenReviewModal } from "./AllergenReview";
import { detectItemAllergens, formatAllergens, normalizeAllergens, pendingAllergenItems, type AllergenKey } from "@/lib/forneria/allergens";
import { AdminZone } from "../AdminMark";
import { Modal } from "../Modal";
import { adminMenuTypes, menuTypes, typeLabel, vocab, type Cuisine } from "@/lib/forneria/cuisines";
import { specialLabel, specialStatus } from "@/lib/forneria/menu-special";
import { dateKeyDiffDays, parseDateKey } from "@/lib/forneria/time";
import { fileToCompressedDataUrl, isSvgFile } from "@/lib/forneria/upload";
import { createMenuItem, deleteMenuItem, reorderMenuItems, setMenuItemImageFocus, toggleMenuItem, updateMenuItem, type MenuItemInput } from "@/lib/forneria/actions/menu";
import { requestAiImage, setMenuItemImageSource, uploadMenuItemPhoto, getOriginalImageUrl, markAiImagesSeen } from "@/lib/forneria/actions/ai-image";
import { view3dDish, view3dReady, type View3dForm } from "@/lib/forneria/view-3d";
import { defaultView3d } from "@/lib/forneria/menu-conventions";
import { applyPlatformDrink } from "@/lib/forneria/actions/platform-drinks";
import type { PlatformDrink, PlatformDrinkImage } from "@/lib/forneria/platform-drinks";
import { applyPlatformSupplement } from "@/lib/forneria/actions/platform-supplements";
import type { PlatformSupplement } from "@/lib/forneria/platform-supplements";
import { dismissMenuImport, retryMenuImport } from "@/lib/forneria/actions/menu-import";
import { dismissGooglePhotosFetch, dismissRemainingGooglePhotos, retryGooglePhotosFetch } from "@/lib/forneria/actions/google-photos";
import { completeTourStep } from "@/lib/forneria/actions/onboarding-tour";
import { isTourActive } from "@/lib/forneria/onboarding-tour";
import { TourHint } from "./TourHint";
import { aiImageStyleLabel, isAiImageStyle, styleUsesBackgroundRef, subjectForMenuType, type AiBackgroundConfig, type AiImageStyleId } from "@/lib/forneria/ai-image-styles";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { AiImagePanel, type ImageSource } from "./AiImagePanel";
import { AiGenerationsBanner, type AiGeneration } from "./AiGenerationsBanner";
import { MenuImportBanner } from "./MenuImportBanner";
import { MenuImportModal } from "./MenuImportModal";
import { GooglePhotosBanner } from "./GooglePhotosBanner";
import { GooglePhotosFetchModal } from "./GooglePhotosFetchModal";
import { GooglePhotoTriageModal } from "./GooglePhotoTriageModal";
import { DrinkLibraryModal } from "./DrinkLibraryModal";
import { DrinkLibraryPicker } from "./DrinkLibraryPicker";
import { SupplementCatalogModal } from "./SupplementCatalogModal";
import { SupplementCatalogPicker } from "./SupplementCatalogPicker";
import { View3dPanel } from "./View3dPanel";
import type { AiImageVariant, BadgeTone, GooglePhotoFetch, MenuBadge, MenuImport, MenuItem, MenuType, OnboardingTour, Pizza3dLayer, SupplementTargets } from "@/lib/forneria/types";

// Visionneuse 3D (three chargé par elle) : hors du bundle tant qu'aucun aperçu n'est ouvert.
const Pizza3DViewer = dynamic(() => import("../Pizza3DViewer").then((m) => m.Pizza3DViewer), { ssr: false });

/** Ligne d'édition d'une taille : prix en string pour tolérer la virgule pendant la saisie. */
type SizeRow = { label: string; price: string };

/** Couleurs proposées pour les labels — les tons du composant Badge (rendu vitrine en variante solid). */
const BADGE_TONES: { value: BadgeTone; label: string; swatch: string }[] = [
  { value: "tomato", label: "Rouge", swatch: "var(--tomato-500)" },
  { value: "basil", label: "Vert", swatch: "var(--basil-500)" },
  { value: "amber", label: "Doré", swatch: "var(--amber-400)" },
  { value: "neutral", label: "Foncé", swatch: "var(--ink-900)" },
];

/** Nombre → texte de saisie « 12,50 » ; une valeur déjà tapée (chaîne) ou absente passe telle quelle. */
function priceField(v: number | null | undefined): number | null | undefined {
  return typeof v === "number" && Number.isFinite(v) ? (v.toFixed(2).replace(".", ",") as unknown as number) : v;
}

/** `allergens_confirmed` vit dans le brouillon : les chemins IA/3D qui sauvegardent la fiche ne re-confirment jamais une liste retombée « à vérifier ». */
type EditState = Partial<MenuItem> & { name: string; allergens_confirmed?: boolean };

function Editor({
  initial,
  products,
  onSave,
  onClose,
  onRequestAi,
  onPreview3d,
  getLive,
  tour = null,
  isAdmin = false,
  aiBackgrounds = {},
  platformDrinks = [],
  platformSupplements = [],
  cuisine = "pizzeria",
}: {
  initial: EditState;
  /** La carte hors suppléments, pour le ciblage « produits précis ». */
  products: MenuItem[];
  onSave: (m: EditState) => void;
  onClose: () => void;
  onRequestAi: (m: EditState, style: AiImageStyleId) => Promise<{ ok: boolean; id?: string }>;
  /** Ouvre la visionneuse 3D sur la fiche en cours (dessinée d'après ses ingrédients). */
  onPreview3d: (m: EditState) => void;
  getLive: (id?: string) => MenuItem | undefined;
  /** Tuto « Bien démarrer » : pilote les hints photo/IA de la fiche. */
  tour?: OnboardingTour | null;
  /** Admin plateforme : gestion des fonds de référence IA dans le panel. */
  isAdmin?: boolean;
  aiBackgrounds?: Partial<Record<AiImageStyleId, AiBackgroundConfig>>;
  /** Bibliothèque plateforme de boissons — picker affiché quand le type est « Boissons ». */
  platformDrinks?: PlatformDrink[];
  /** Catalogue plateforme de suppléments — picker affiché quand le type est « Supplément ». */
  platformSupplements?: PlatformSupplement[];
  /** Type de resto : libellés des types (« Burgers ») et placeholders. */
  cuisine?: Cuisine;
}) {
  const router = useRouter();
  // Les prix s'affichent comme on les tape (« 11,50 ») : les nombres venus de
  // la base sont formatés à l'ouverture, la saisie reste une chaîne libre que
  // save()/toInput relisent avec la virgule.
  const [f, setF] = React.useState<EditState>(() => ({ ...initial, price: priceField(initial.price), was: priceField(initial.was) }));
  const [sizeRows, setSizeRows] = React.useState<SizeRow[]>(
    (initial.sizes ?? []).map((s) => ({ label: s.label, price: String(s.price).replace(".", ",") })),
  );
  const [uploading, setUploading] = React.useState(false);
  const [launchingStyle, setLaunchingStyle] = React.useState<string | null>(null);
  const [switching, setSwitching] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const photoId = React.useId();

  // Suppléments : prix fixe (pas de tailles ni prix barré) + bloc de ciblage.
  const isSupp = (f.type || "pizza") === "supplement";

  // « Pizza du moment » : le toggle révèle les deux dates ; décoché à la
  // sauvegarde, la fenêtre est effacée (l'article redevient permanent).
  const [isSpecial, setIsSpecial] = React.useState(!!(initial.special_from && initial.special_until));
  const targets: SupplementTargets = f.applies_to ?? { types: [], item_ids: [] };
  const setTargets = (patch: Partial<SupplementTargets>) =>
    setF((p) => ({ ...p, applies_to: { ...(p.applies_to ?? { types: [], item_ids: [] }), ...patch } }));
  const toggleTargetType = (t: MenuType, on: boolean) =>
    setTargets({ types: on ? [...targets.types, t] : targets.types.filter((x) => x !== t) });
  const toggleTargetItem = (id: string, on: boolean) =>
    setTargets({ item_ids: on ? [...targets.item_ids, id] : targets.item_ids.filter((x) => x !== id) });

  // Labels (badges vitrine) : texte libre + couleur, un ou plusieurs par produit.
  const badges = f.badges ?? [];
  const patchBadge = (i: number, patch: Partial<MenuBadge>) =>
    setF((p) => ({ ...p, badges: (p.badges ?? []).map((b, j) => (j === i ? { ...b, ...patch } : b)) }));

  // Allergènes (INCO) : détection depuis nom + ingrédients, relue par le
  // pizzaiolo. Au premier passage, un article jamais relu et sans liste part
  // de la détection ; ensuite, tout allergène NOUVELLEMENT détecté (les
  // ingrédients ont changé) s'ajoute à la sélection et fait retomber l'état
  // en « à vérifier ». Décocher une pastille, lui, est déjà un acte de
  // relecture : il ne touche pas à l'état.
  const allergens = f.allergens ?? [];
  const allergensConfirmed = f.allergens_confirmed ?? !!initial.allergens_confirmed_at;
  const detected = React.useMemo(
    () => detectItemAllergens({ name: f.name, ingredients: f.ingredients || "", type: (f.type || "pizza") as MenuType }, cuisine),
    [f.name, f.ingredients, f.type, cuisine],
  );
  const prevDetected = React.useRef<AllergenKey[] | null>(null);
  React.useEffect(() => {
    const prev = prevDetected.current;
    prevDetected.current = detected;
    if (prev === null) {
      if (!initial.allergens_confirmed_at && !initial.allergens?.length) setF((p) => ({ ...p, allergens: detected }));
      return;
    }
    const fresh = detected.filter((k) => !prev.includes(k));
    if (!fresh.length) return;
    setF((p) => {
      const cur = p.allergens ?? [];
      const add = fresh.filter((k) => !cur.includes(k));
      return add.length ? { ...p, allergens: normalizeAllergens([...cur, ...add]), allergens_confirmed: false } : p;
    });
  }, [detected, initial.allergens_confirmed_at, initial.allergens]);

  // Les variantes IA vivent côté serveur : on lit la version fraîche de
  // l'article (rafraîchie par le Realtime) plutôt que le state local.
  const live = getLive(f.id);
  const variants = live?.ai_images ?? f.ai_images ?? [];
  // L'image affichée est-elle une variante IA ? (le cadrage devient admin-only)
  const aiImageShown = variants.some((v) => v.status === "done" && v.url === f.image_url);

  // « Ma photo » : la photo uploadée, ou à défaut l'image posée avant le flux
  // d'upload actuel (article legacy) — la génération sait s'en servir aussi.
  const uploadedImageUrl = live?.uploaded_image_url ?? f.uploaded_image_url ?? f.image_url ?? null;

  // Fiche ouverte = variantes générées consultées : retire le badge
  // « Visuel IA prêt » de la page Menu (aussi si la génération se termine
  // pendant que la fiche est ouverte).
  const itemId = f.id;
  const hasUnseen = variants.some((v) => v.status === "done" && !v.seen_at);
  React.useEffect(() => {
    if (!itemId || !hasUnseen) return;
    markAiImagesSeen(itemId).then(() => router.refresh());
  }, [itemId, hasUnseen, router]);

  // Sélection d'un fichier : la photo est enregistrée immédiatement (upload
  // public + originale privée, et sauvegarde sur l'article s'il existe déjà).
  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // autorise la re-sélection du même fichier
    if (!file) return;
    if (isSvgFile(file)) {
      toast.error("Le SVG n'est pas accepté — utilise un PNG ou un JPEG.");
      return;
    }
    setErr(null);
    setUploading(true);
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1536);
      const res = await uploadMenuItemPhoto(dataUrl, f.id);
      if (!res.ok) { setErr(res.error); toast.error(res.error); return; }
      setF((p) => ({ ...p, image_url: res.uploadedUrl, uploaded_image_url: res.uploadedUrl, source_image_path: res.sourcePath }));
      toast.success(f.id ? "Photo enregistrée." : "Photo prête — elle sera enregistrée avec l'article.");
      if (f.id) router.refresh();
    } catch {
      setErr("L'envoi de la photo a échoué.");
      toast.error("L'envoi de la photo a échoué.");
    } finally {
      setUploading(false);
    }
  };

  // Lance la génération IA d'un style en arrière-plan (Vercel Queue). L'article
  // est d'abord persisté (il faut un id et des ingrédients en base) ; la fenêtre
  // peut rester ouverte, un toast préviendra quand l'image est prête.
  const generate = async (style: AiImageStyleId) => {
    if (!(f.name || "").trim()) {
      setErr("Donne d'abord un nom à l'article : il est sauvegardé pour recevoir l'image générée.");
      return;
    }
    setErr(null);
    setLaunchingStyle(style);
    try {
      const res = await onRequestAi(f, style);
      if (res.ok && res.id) setF((p) => ({ ...p, id: res.id }));
    } finally {
      setLaunchingStyle(null);
    }
  };

  // Choisit l'image affichée sur la vitrine (photo ou variante IA).
  const selectSource = async (source: ImageSource) => {
    if (!f.id) return;
    const target = source.kind === "uploaded"
      ? uploadedImageUrl
      : variants.find((v) => v.style === source.style && v.status === "done")?.url;
    if (!target) return;
    setSwitching(true);
    setErr(null);
    // Le serveur repose aussi le point focal (fond de référence ou centre) :
    // on reflète la même valeur en local pour l'aperçu et l'éditeur admin.
    const bg = source.kind === "ai" ? aiBackgrounds[source.style as AiImageStyleId] : undefined;
    setF((p) => ({ ...p, image_url: target, image_focus_x: bg?.focusX ?? 50, image_focus_y: bg?.focusY ?? 50 }));
    const res = await setMenuItemImageSource(f.id, source);
    setSwitching(false);
    if (!res.ok) setErr(res.error);
    else router.refresh();
  };

  // Point focal de l'image : optimiste en local, persisté côté serveur.
  const setFocus = async (fx: number, fy: number) => {
    if (!f.id) return;
    setF((p) => ({ ...p, image_focus_x: fx, image_focus_y: fy }));
    const res = await setMenuItemImageFocus(f.id, fx, fy);
    if (!res.ok) setErr(res.error);
    else router.refresh();
  };

  const viewOriginal = async () => {
    if (!f.source_image_path) return;
    const res = await getOriginalImageUrl(f.source_image_path);
    if (res.ok) window.open(res.url, "_blank", "noopener");
    else setErr(res.error);
  };

  // Boisson de la bibliothèque plateforme : « je vends ce produit » — nom +
  // image pré-remplis (le nom reste éditable). Article existant : l'image est
  // persistée tout de suite côté serveur (toUpdateInput écarte les colonnes
  // d'image), le nom partira au « Enregistrer » — même asymétrie que l'upload
  // photo. Nouvel article : tout part avec createMenuItem (toInput inclut
  // image_url). Le focus local reflète la valeur serveur (fond de référence),
  // 50/50 par défaut comme selectSource.
  const [drinkBusy, setDrinkBusy] = React.useState(false);
  const pickDrink = async (drink: PlatformDrink, variant: PlatformDrinkImage) => {
    if (!variant.url) return;
    // Le « Fond clair » n'utilise pas le fond de référence : cadrage au centre.
    const usesBg = isAiImageStyle(variant.style) && styleUsesBackgroundRef(variant.style, "boisson");
    const bg = usesBg ? aiBackgrounds[variant.style as AiImageStyleId] : undefined;
    const apply = () =>
      setF((p) => ({ ...p, name: drink.name, image_url: variant.url, image_focus_x: bg?.focusX ?? 50, image_focus_y: bg?.focusY ?? 50 }));
    if (!f.id) {
      apply();
      return;
    }
    setDrinkBusy(true);
    setErr(null);
    const res = await applyPlatformDrink(f.id, drink.id, variant.style);
    setDrinkBusy(false);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    apply();
    router.refresh();
  };

  // Supplément du catalogue plateforme : même geste que les boissons — nom +
  // image + cadrage pré-remplis, le pizzaiolo complète prix et ciblage.
  // style null = photo brute (variantes IA pas encore prêtes).
  const pickSupplement = async (sup: PlatformSupplement, style: string | null) => {
    const visual = style === null ? sup.imageUrl : sup.images.find((v) => v.style === style && v.status === "done")?.url;
    if (!visual) return;
    // Cadrage local (le serveur pose la même valeur) : photo brute → celui du
    // catalogue ; variante IA → fond de référence si le style l'utilise.
    const usesBg = style !== null && isAiImageStyle(style) && styleUsesBackgroundRef(style, "supplement");
    const bg = usesBg ? aiBackgrounds[style as AiImageStyleId] : undefined;
    const focus = style === null ? { x: sup.focusX, y: sup.focusY } : { x: bg?.focusX ?? 50, y: bg?.focusY ?? 50 };
    const apply = () =>
      setF((p) => ({ ...p, name: sup.name, image_url: visual, image_focus_x: focus.x, image_focus_y: focus.y }));
    if (!f.id) {
      apply();
      return;
    }
    setDrinkBusy(true);
    setErr(null);
    const res = await applyPlatformSupplement(f.id, sup.id, style);
    setDrinkBusy(false);
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    apply();
    router.refresh();
  };

  const save = () => {
    // Labels : les lignes sans texte sont simplement écartées.
    const cleanBadges = badges
      .map((b) => ({ label: b.label.trim(), tone: b.tone }))
      .filter((b) => b.label);
    // Fenêtre « Pizza du moment » : les deux dates ensemble, début <= fin
    // (imposé aussi côté serveur par applySpecialConvention).
    let special: { special_from: string | null; special_until: string | null } = { special_from: null, special_until: null };
    if (isSpecial && !isSupp) {
      const from = f.special_from || null;
      const until = f.special_until || null;
      if (!from || !until || !parseDateKey(from) || !parseDateKey(until)) {
        setErr(`Renseigne les deux dates de la ${specialLabel(f.type, cuisine).toLowerCase()} (début et fin).`);
        return;
      }
      if (dateKeyDiffDays(from, until) < 0) {
        setErr("La date de fin doit être après la date de début.");
        return;
      }
      special = { special_from: from, special_until: until };
    }
    // Supplément : un prix fixe, pas de tailles ni de prix barré (imposé aussi
    // côté serveur par applySupplementConvention).
    if (isSupp) {
      const price = parseFloat(String(f.price ?? "").replace(",", ".")) || 0;
      if (price <= 0) {
        setErr("Indique le prix du supplément (supérieur à zéro).");
        return;
      }
      setErr(null);
      onSave({ ...f, ...special, price, was: null, sizes: [], ingredients: f.ingredients || "", badges: cleanBadges, applies_to: targets });
      return;
    }
    // Tailles multiples : chaque format porte son prix, le prix affiché devient
    // « dès X € » (le plus petit) — imposé par applySizesConvention côté serveur.
    const rows = sizeRows.filter((r) => r.label.trim() || r.price.trim());
    if (rows.length > 0) {
      const sizes = rows.map((r) => ({ label: r.label.trim(), price: parseFloat(r.price.replace(",", ".")) || 0 }));
      if (sizes.some((s) => !s.label)) {
        setErr("Chaque taille doit avoir un nom (ex : 26 cm, Senior, 50 cl).");
        return;
      }
      if (sizes.some((s) => s.price <= 0)) {
        setErr("Chaque taille doit avoir un prix supérieur à zéro.");
        return;
      }
      if (new Set(sizes.map((s) => s.label)).size !== sizes.length) {
        setErr("Deux tailles portent le même nom.");
        return;
      }
      setErr(null);
      onSave({ ...f, ...special, price: Math.min(...sizes.map((s) => s.price)), was: null, sizes, ingredients: f.ingredients || "", badges: cleanBadges });
      return;
    }
    const price = parseFloat(String(f.price ?? "").replace(",", ".")) || 0;
    const was = String(f.was ?? "").trim() ? parseFloat(String(f.was).replace(",", ".")) || 0 : null;
    if (was != null && was <= price) {
      setErr("L'ancien prix doit être supérieur au prix actuel pour afficher une réduction.");
      return;
    }
    setErr(null);
    onSave({ ...f, ...special, price, was, sizes: [], ingredients: f.ingredients || "", badges: cleanBadges });
  };

  // Prix : « unique » (prix + ancien prix barré) ou « par taille » (une ligne
  // par format) — la bascule remplace l'ancien lien « + Ajouter une taille »
  // qui flottait entre le prix et le type.
  const bySize = !isSupp && sizeRows.length > 0;
  const setPriceMode = (mode: "single" | "sizes") => {
    if (mode === "sizes" && sizeRows.length === 0) setSizeRows([{ label: "", price: "" }]);
    if (mode === "single" && sizeRows.length > 0) {
      // Le prix unique repart du plus petit format saisi.
      const prices = sizeRows.map((r) => parseFloat(r.price.replace(",", ".")) || 0).filter((p) => p > 0);
      if (prices.length) setF((p) => ({ ...p, price: String(Math.min(...prices)).replace(".", ",") as unknown as number }));
      setSizeRows([]);
    }
  };
  const sizePrices = sizeRows.map((r) => parseFloat(r.price.replace(",", ".")) || 0).filter((p) => p > 0);
  const lowestSize = sizePrices.length ? Math.min(...sizePrices) : null;
  const formatPrice = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
  const previewPrice = bySize
    ? lowestSize != null
      ? `dès ${formatPrice(lowestSize)}`
      : "dès — €"
    : (() => {
        const n = parseFloat(String(f.price ?? "").replace(",", "."));
        return Number.isFinite(n) && n > 0 ? formatPrice(n) : "— €";
      })();

  // Cadrage : on touche la photo elle-même, le repère se pose sous le doigt et
  // l'aperçu de la carte client se recadre. Masqué aux pizzaiolos quand l'image
  // affichée est une image IA (son cadrage est déjà posé à l'application) —
  // l'admin garde la main pour ajuster un article au cas par cas.
  const canFocus = !!f.id && !!f.image_url && (isAdmin || !aiImageShown);
  const pickFocus = (e: React.MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setFocus(Math.round(((e.clientX - r.left) / r.width) * 100), Math.round(((e.clientY - r.top) / r.height) * 100));
  };
  const focusX = f.image_focus_x ?? 50;
  const focusY = f.image_focus_y ?? 50;

  // Aperçu « ce que voit le client » : la carte vitrine, recadrée, avec ses
  // pastilles — labels saisis, « 3D » si l'option est active et la fiche a des ingrédients.
  const previewBadges = badges.filter((b) => b.label.trim());
  const preview3d = !!view3dReady({ view3d_enabled: f.view3d_enabled === true, ingredients: f.ingredients ?? "", type: f.type, name: f.name }, cuisine);
  // Le plat que dessine la vue 3D (pizza, burger, salade) : la ligne « Vue 3D » n'apparaît que pour lui.
  const dish3d = view3dDish({ name: f.name, ingredients: f.ingredients, type: f.type }, cuisine);
  const currentType = (f.type || "pizza") as MenuType;
  const tvaId = React.useId();

  return (
    <Modal
      title={
        <>
          <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", fontSize: 11, letterSpacing: "0.1em", fontWeight: 500, color: "var(--text-muted)" }}>
            {initial.id ? "Modifier l'article" : "Nouvel article"} · {typeLabel(currentType, cuisine)}
          </span>
          <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{(f.name || "").trim() || (initial.id ? initial.name : "Sans nom")}</span>
        </>
      }
      onClose={onClose}
      width={1040}
      headerExtra={
        // La disponibilité est l'état de publication de l'article : dans
        // l'en-tête, toujours sous la main, pas un champ perdu en bas de fiche.
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "5px 5px 5px 14px", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-pill)", background: "var(--surface-card)" }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)", whiteSpace: "nowrap" }}>
            <span className="forn-item-dispo__long">Disponible à la commande</span>
            <span className="forn-item-dispo__short">Disponible</span>
          </span>
          <Switch checked={f.dispo !== false} onChange={(v) => setF((p) => ({ ...p, dispo: v }))} />
        </span>
      }
      footer={
        <div className="forn-item-foot">
          {err ? (
            <span className="forn-item-foot__err" role="alert" style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>
              {err}
            </span>
          ) : (
            <span className="forn-item-hint forn-item-foot__hint">
              {initial.id ? "Visible sur ta vitrine dès l'enregistrement." : "Tu pourras ajouter la photo et les visuels plus tard : l'article se crée dès maintenant."}
            </span>
          )}
          <div className="forn-item-foot__actions">
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button variant="primary" onClick={save} disabled={!f.name} style={{ minWidth: 150 }}>
              {initial.id ? "Enregistrer" : "Créer l'article"}
            </Button>
          </div>
        </div>
      }
    >
      {/* Deux colonnes sur desktop (image | infos), empilées sous 960px ; sous
          768px la photo passe en pleine largeur et les cartes bord à bord. */}
      <div className="forn-item-editor">
        {/* ===== Colonne image : la photo, l'image affichée, l'aperçu client ===== */}
        <div className="forn-item-editor__col">
          <div className="forn-item-card forn-item-photo">
            <div className="forn-item-photo__media">
              {f.image_url ? (
                <div className="forn-item-photo__frame">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={f.image_url}
                    alt={canFocus ? "Photo de l'article — touche-la pour choisir le point gardé au centre" : "Photo de l'article"}
                    onClick={canFocus ? pickFocus : undefined}
                    style={{ display: "block", width: "100%", height: "auto", cursor: canFocus ? "crosshair" : "default", opacity: uploading ? 0.6 : 1 }}
                  />
                  {canFocus && (
                    <span
                      aria-hidden
                      style={{
                        position: "absolute",
                        left: `${focusX}%`,
                        top: `${focusY}%`,
                        transform: "translate(-50%, -50%)",
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        border: "2px solid #fff",
                        boxShadow: "0 0 0 2px var(--tomato-600), 0 1px 6px rgba(0,0,0,0.4)",
                        pointerEvents: "none",
                      }}
                    />
                  )}
                </div>
              ) : (
                <label htmlFor={photoId} data-tour="photo-upload" className="forn-item-photo__empty">
                  <span style={{ width: 56, height: 56, borderRadius: "50%", background: "var(--tomato-500)", color: "var(--cream-50)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Camera size={26} />
                  </span>
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--ink-900)" }}>
                    {uploading ? "Envoi de la photo…" : isSupp ? "Ajoute une photo du supplément" : "Ajoute une photo de ton plat"}
                  </span>
                  <span className="forn-item-hint">Même prise au téléphone, ça suffit largement. PNG ou JPEG.</span>
                </label>
              )}
              <div className="forn-item-photo__actions">
                <label htmlFor={photoId} className="forn-item-photo__btn" data-tour={f.image_url ? "photo-upload" : undefined}>
                  <Camera size={15} /> {uploading ? "Envoi…" : f.image_url ? "Changer la photo" : "Choisir une photo"}
                </label>
                {f.source_image_path && (
                  <button type="button" onClick={viewOriginal} className="forn-item-photo__link">
                    <Download size={13} /> Originale
                  </button>
                )}
              </div>
            </div>
            <input ref={fileRef} id={photoId} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickPhoto} style={{ display: "none" }} />
            {canFocus && (
              <p className="forn-item-hint forn-item-photo__hint">
                <Crosshair size={14} style={{ flex: "none", marginTop: 2 }} />
                <span>
                  Touche la photo pour placer le point gardé au centre quand la vitrine la recadre (cartes, mobile).
                  {aiImageShown && isAdmin ? " Cadrage admin d'une image IA." : ""}
                </span>
              </p>
            )}
            {isTourActive(tour) && !tour.steps.photo_uploaded && !uploading && !isSupp && (
              <TourHint style={{ marginTop: 12 }}>Ajoute une photo de ton plat — même prise au téléphone, ça suffit largement 📸</TourHint>
            )}
          </div>

          <div className="forn-item-inset">
          {/* Bibliothèque plateforme de boissons : un clic pré-remplit nom
              + image, gratuit. Le flux photo + IA classique reste dispo en
              dessous (boisson artisanale, citronnade maison…). */}
          {currentType === "boisson" && (
            <DrinkLibraryPicker drinks={platformDrinks} imageUrl={f.image_url} busy={drinkBusy} onPick={pickDrink} />
          )}

          {/* Catalogue plateforme de suppléments : nom + photo pré-remplis,
              le pizzaiolo complète prix et ciblage. */}
          {isSupp && (
            <SupplementCatalogPicker supplements={platformSupplements} imageUrl={f.image_url} busy={drinkBusy} onPick={pickSupplement} />
          )}

          {/* Hints du tuto sur l'étape IA : lancer une génération, puis
              choisir la vignette — pilotés par l'état réel des variantes. */}
          {isTourActive(tour) && !tour.steps.ai_selected && uploadedImageUrl && !isSupp && (
            variants.some((v) => v.status === "done" && v.url) ? (
              <TourHint arrow="down">C&apos;est prêt ! Touche une vignette pour choisir l&apos;image affichée sur ta vitrine 👇</TourHint>
            ) : variants.length === 0 ? (
              <TourHint arrow="down">Choisis un style et appuie sur « Générer » — l&apos;IA sublime ta photo en 1 minute ✨</TourHint>
            ) : null
          )}
          </div>

          {/* Image sur la vitrine : ma photo ou une variante IA, choisie et
              générée au même endroit. Pas pour les suppléments : ils n'ont pas
              de prompts IA — leur photo vient de l'upload ou du catalogue. */}
          {uploadedImageUrl && !isSupp && (
            <AiImagePanel
              imageUrl={f.image_url}
              uploadedImageUrl={uploadedImageUrl}
              itemType={f.type}
              itemId={f.id ?? null}
              cuisine={cuisine}
              variants={variants}
              launchingStyle={launchingStyle}
              switching={switching}
              onGenerate={generate}
              onSelect={selectSource}
              isAdmin={isAdmin}
              backgrounds={aiBackgrounds}
            />
          )}

          {/* Aperçu de la carte client (masqué sous 960px : la photo pleine
              largeur joue ce rôle). Remplace l'ancien bloc « Recadrage ». */}
          {!isSupp && (
            <div className="forn-item-card forn-item-preview" style={{ padding: 16 }}>
              <p className="forn-item-eyebrow">Aperçu — ce que voit le client</p>
              <div style={{ border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", overflow: "hidden", background: "var(--surface-card)" }}>
                <div
                  style={{
                    position: "relative",
                    aspectRatio: "16 / 10",
                    background: f.image_url
                      ? `url(${f.image_url}) ${focusX}% ${focusY}%/cover no-repeat`
                      : "radial-gradient(circle at 38% 32%, var(--amber-400), var(--tomato-600))",
                  }}
                >
                  {previewBadges.length > 0 && (
                    <div style={{ position: "absolute", left: 10, top: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {previewBadges.map((b, i) => (
                        <Badge key={i} tone={b.tone || "tomato"} solid>
                          {b.label}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {preview3d && (
                    <span style={{ position: "absolute", right: 10, top: 10, display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: "var(--radius-pill)", background: "var(--ink-900)", color: "var(--cream-100)", fontFamily: "var(--font-display)", fontSize: 11, fontWeight: 600, letterSpacing: "0.04em" }}>
                      <Layers size={12} /> 3D
                    </span>
                  )}
                </div>
                <div style={{ padding: "12px 14px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
                    <span className="fr-display" style={{ fontSize: 18, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{(f.name || "").trim() || "Nom du plat"}</span>
                    <span className="fr-price" style={{ fontSize: 16, flex: "none" }}>{previewPrice}</span>
                  </div>
                  <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.45, color: "var(--ink-600)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {f.ingredients || vocab(cuisine).ingPlaceholder}
                  </p>
                  <p className="forn-item-hint" style={{ fontSize: 11.5 }}>
                    {allergensConfirmed ? (allergens.length ? `Contient : ${formatAllergens(allergens)}` : "Sans allergène déclaré") : "Allergènes affichés une fois confirmés"}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ===== Colonne infos ===== */}
        <div className="forn-item-editor__col">
          {/* 1. L'essentiel : ce que le client lit — type, nom, prix, ingrédients, allergènes. */}
          <div className="forn-item-card" style={{ padding: "20px 22px 22px", display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <p className="forn-item-eyebrow">L&apos;essentiel</p>
              <span className="forn-item-hint">{isSupp ? "Proposé à l'ajout au panier" : "Ce que le client lit sur la carte"}</span>
            </div>

            {/* Le type en premier : il conditionne le reste de la fiche. */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="forn-item-label">Type</span>
              <div role="group" aria-label="Type d'article" className="forn-item-types">
                {adminMenuTypes(cuisine).map((t) => {
                  const on = currentType === t.value;
                  return (
                    <Tag key={t.value} selected={on} onClick={() => setF((p) => ({ ...p, type: t.value as MenuType }))} style={{ flex: "none", fontSize: 13.5, padding: "8px 14px" }}>
                      {t.label}
                    </Tag>
                  );
                })}
              </div>
            </div>

            <Input label="Nom" placeholder={vocab(cuisine).itemPlaceholder} value={f.name || ""} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} style={{ fontSize: 17, fontWeight: 600 }} />

            {isSupp ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                <Input label="Prix" placeholder="1,50" inputMode="decimal" iconRight={<span style={{ fontWeight: 600 }}>€</span>} value={String(f.price ?? "")} onChange={(e) => setF((p) => ({ ...p, price: e.target.value as unknown as number }))} style={{ fontWeight: 700 }} />
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <span className="forn-item-label">Prix</span>
                  <PriceModeSwitch value={bySize ? "sizes" : "single"} onChange={setPriceMode} />
                </div>
                {!bySize ? (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <label htmlFor="fr-item-price" className="forn-item-hint" style={{ fontWeight: 600 }}>
                        Prix de vente
                      </label>
                      <Input id="fr-item-price" placeholder="12,50" inputMode="decimal" iconRight={<span style={{ fontWeight: 600 }}>€</span>} value={String(f.price ?? "")} onChange={(e) => setF((p) => ({ ...p, price: e.target.value as unknown as number }))} style={{ fontSize: 17, fontWeight: 700 }} />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <label htmlFor="fr-item-was" className="forn-item-hint" style={{ fontWeight: 600 }}>
                        Ancien prix — barré sur la vitrine
                      </label>
                      <Input id="fr-item-was" placeholder="Optionnel" inputMode="decimal" iconRight={<span style={{ fontWeight: 600 }}>€</span>} value={String(f.was ?? "")} onChange={(e) => setF((p) => ({ ...p, was: e.target.value as unknown as number }))} />
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 140px 36px", gap: 8, alignItems: "center" }}>
                      <span className="forn-item-hint" style={{ fontWeight: 600 }}>Taille</span>
                      <span className="forn-item-hint" style={{ fontWeight: 600 }}>Prix</span>
                      <span />
                      {sizeRows.map((r, i) => (
                        <React.Fragment key={i}>
                          <Input
                            aria-label={`Nom de la taille ${i + 1}`}
                            placeholder="26 cm, Senior, 50 cl…"
                            value={r.label}
                            onChange={(e) => setSizeRows((rows) => rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                          />
                          <Input
                            aria-label={`Prix de la taille ${i + 1}`}
                            placeholder="9,50"
                            inputMode="decimal"
                            iconRight={<span style={{ fontWeight: 600 }}>€</span>}
                            value={r.price}
                            onChange={(e) => setSizeRows((rows) => rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                            style={{ fontWeight: 700 }}
                          />
                          <IconButton variant="ghost" label="Retirer la taille" onClick={() => setSizeRows((rows) => rows.filter((_, j) => j !== i))}>
                            <Trash2 size={15} />
                          </IconButton>
                        </React.Fragment>
                      ))}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => setSizeRows((rows) => [...rows, { label: "", price: "" }])}
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "none", border: "none", cursor: "pointer", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, padding: 0 }}
                      >
                        <Plus size={13} /> Ajouter une taille
                      </button>
                      <p className="forn-item-hint">
                        {lowestSize != null ? `La vitrine affiche « dès ${formatPrice(lowestSize)} »` : "La vitrine affiche « dès » le prix le plus bas"} et propose la taille au panier.
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}

            <Textarea
              label="Ingrédients"
              rows={3}
              placeholder={vocab(cuisine).ingPlaceholder}
              value={f.ingredients || ""}
              onChange={(e) => setF((p) => ({ ...p, ingredients: e.target.value }))}
              hint={isSupp ? undefined : "Séparés par des virgules. Ils servent à détecter les allergènes et à construire la vue 3D."}
              style={{ resize: "none", lineHeight: 1.45 }}
            />

            {isSupp && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, background: "var(--cream-100)", borderRadius: "var(--radius-sm)", padding: "14px 16px" }}>
                <div style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)" }}>S&apos;applique aux types</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px" }}>
                  {menuTypes(cuisine).map((t) => (
                    <Checkbox
                      key={t.value}
                      label={t.label}
                      style={{ fontSize: 13.5 }}
                      checked={targets.types.includes(t.value as MenuType)}
                      onChange={(e) => toggleTargetType(t.value as MenuType, e.target.checked)}
                    />
                  ))}
                </div>
                {products.length > 0 && (
                  <>
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)", marginTop: 4 }}>… et/ou à des produits précis</div>
                    <div style={{ maxHeight: 180, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, paddingRight: 4 }}>
                      {menuTypes(cuisine).map((t) => {
                        const group = products.filter((m) => (m.type || "pizza") === t.value);
                        if (!group.length) return null;
                        return (
                          <React.Fragment key={t.value}>
                            <div style={{ fontFamily: "var(--font-text)", fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>{t.label}</div>
                            {group.map((m) => (
                              <Checkbox
                                key={m.id}
                                label={m.name}
                                style={{ fontSize: 13.5 }}
                                checked={targets.item_ids.includes(m.id)}
                                onChange={(e) => toggleTargetItem(m.id, e.target.checked)}
                              />
                            ))}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </>
                )}
                <p className="forn-item-hint">
                  Le supplément sera proposé à l&apos;ajout au panier des produits ciblés (par type ou individuellement). Sans ciblage, il n&apos;est jamais proposé.
                </p>
              </div>
            )}

            {/* Allergènes (règlement INCO) : détectés depuis le nom et les
                ingrédients, relus par le pizzaiolo. La vitrine ne les affiche
                qu'une fois confirmés — ici, sous les ingrédients, là où on les
                lit en même temps. */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, background: "var(--cream-100)", borderRadius: "var(--radius-sm)", padding: "14px 16px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <span style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)" }}>Allergènes</span>
                <Badge tone={allergensConfirmed ? "basil" : "amber"} dot>
                  {allergensConfirmed ? "Confirmés" : "À vérifier"}
                </Badge>
              </div>
              <AllergenChips value={allergens} onChange={(next) => setF((p) => ({ ...p, allergens: next }))} />
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
                <p className="forn-item-hint" style={{ flex: "1 1 240px" }}>
                  {allergensConfirmed
                    ? allergens.length
                      ? "Détectés depuis tes ingrédients, puis relus par toi. Affichés sous le plat et dans le tableau des allergènes de ta vitrine."
                      : "Aucun allergène — c'est ce que verront tes clients."
                    : detected.length
                      ? `Détectés depuis tes ingrédients : ${formatAllergens(detected)}. Vérifie, ajuste, puis confirme — ta vitrine ne les affiche qu'une fois confirmés.`
                      : "Rien de détecté dans tes ingrédients. Coche ce qui manque, puis confirme — ta vitrine ne les affiche qu'une fois confirmés."}
                </p>
                {!allergensConfirmed && (
                  <Button variant="outline" size="sm" iconLeft={<Check size={14} />} onClick={() => setF((p) => ({ ...p, allergens_confirmed: true }))} style={{ flex: "none" }}>
                    Confirmer la liste
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* 2. Sur la vitrine : la mise en avant, facultative — une ligne par
              option, l'interrupteur à droite, les détails seulement si activé. */}
          {!isSupp && (
            <div className="forn-item-card" style={{ padding: "20px 22px 8px", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6 }}>
                <p className="forn-item-eyebrow">Sur la vitrine</p>
                <span className="forn-item-hint">Pour mettre le plat en avant — facultatif</span>
              </div>

              {/* Labels : pastilles affichées sur la carte du produit côté vitrine. */}
              <div className="forn-item-row forn-item-row--top forn-item-row--first">
                <span className="forn-item-ico">
                  <Tags size={16} />
                </span>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span className="forn-item-rowtitle">Labels</span>
                    <p className="forn-item-hint">Pastilles sur la carte du plat : Best-seller, Végé, Nouveau…</p>
                  </div>
                  {badges.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {badges.map((b, i) => (
                        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto 36px", gap: 8, alignItems: "center" }}>
                          <Input
                            aria-label={`Texte du label ${i + 1}`}
                            placeholder="Best-seller, Végé, Piquant…"
                            value={b.label}
                            onChange={(e) => patchBadge(i, { label: e.target.value })}
                            style={{ padding: "9px 0", fontSize: 14 }}
                          />
                          <div style={{ display: "flex", gap: 6 }} role="radiogroup" aria-label="Couleur du label">
                            {BADGE_TONES.map((t) => {
                              const active = (b.tone || "tomato") === t.value;
                              return (
                                <button
                                  key={t.value}
                                  type="button"
                                  title={t.label}
                                  aria-label={t.label}
                                  aria-pressed={active}
                                  onClick={() => patchBadge(i, { tone: t.value })}
                                  style={{
                                    width: 22,
                                    height: 22,
                                    borderRadius: "50%",
                                    cursor: "pointer",
                                    background: t.swatch,
                                    border: "2px solid var(--surface-card)",
                                    outline: active ? "2px solid var(--ink-900)" : "1px solid var(--border-hair)",
                                    padding: 0,
                                  }}
                                />
                              );
                            })}
                          </div>
                          <IconButton variant="ghost" label="Retirer le label" onClick={() => setF((p) => ({ ...p, badges: (p.badges ?? []).filter((_, j) => j !== i) }))}>
                            <Trash2 size={15} />
                          </IconButton>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setF((p) => ({ ...p, badges: [...(p.badges ?? []), { label: "", tone: "tomato" }] }))}
                    style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 12px", borderRadius: "var(--radius-pill)", border: "1px dashed var(--border-strong)", background: "transparent", color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
                  >
                    <Plus size={13} /> Ajouter un label
                  </button>
                </div>
              </div>

              {/* « Pizza du moment » : mise en avant datée, retirée toute seule. */}
              <div className="forn-item-row forn-item-row--top">
                <span className="forn-item-ico">
                  <Flame size={16} />
                </span>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                      <span className="forn-item-rowtitle">{specialLabel(f.type, cuisine)}</span>
                      <p className="forn-item-hint">Mise en avant en haut de ta carte entre deux dates, puis retirée toute seule. L&apos;article reste ici — change les dates pour le relancer.</p>
                    </div>
                    <Switch checked={isSpecial} onChange={setIsSpecial} />
                  </div>
                  {isSpecial && (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                      <Input label="Du" type="date" value={f.special_from ?? ""} onChange={(e) => setF((p) => ({ ...p, special_from: e.target.value || null }))} />
                      <Input label="Jusqu'au (inclus)" type="date" value={f.special_until ?? ""} onChange={(e) => setF((p) => ({ ...p, special_until: e.target.value || null }))} />
                    </div>
                  )}
                </div>
              </div>

              {/* Vue 3D éclatée : pizzas, burgers et salades — le plat est
                  reconnu au type, au nom et aux ingrédients, et dessiné
                  d'après la fiche en cours. */}
              {dish3d && (
                <View3dPanel
                  dish={dish3d}
                  name={f.name || ""}
                  ingredients={f.ingredients || ""}
                  enabled={f.view3d_enabled === true}
                  onEnabledChange={(v) => setF((p) => ({ ...p, view3d_enabled: v }))}
                  onPreview={() => onPreview3d(f)}
                />
              )}
            </div>
          )}

          {/* 3. TVA : rare, en bas, une ligne. Ce qui décide du taux, c'est la
              façon dont le produit se consomme, pas l'endroit. Une pizza chaude
              est à 10 % qu'on la mange ici, qu'on l'emporte ou qu'on se la
              fasse livrer. Seul ce qui SE CONSERVE — une canette fermée, un
              produit conditionné — descend à 5,5 %, et seulement s'il quitte
              la maison. Le pizzaiolo n'a donc à trancher que pour ses boissons. */}
          <div className="forn-item-card forn-item-tva" style={{ padding: "16px 22px" }}>
            <span className="forn-item-ico">
              <Percent size={16} />
            </span>
            <div style={{ flex: "1 1 220px", minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              <label htmlFor={tvaId} className="forn-item-rowtitle">
                TVA
              </label>
              <p className="forn-item-hint">
                Laisse « préparé sur commande » pour tes pizzas et tes plats. À changer seulement pour tes boissons : canette fermée 5,5 % à emporter, alcool 20 %.
              </p>
            </div>
            <div className="forn-item-tva__select">
              <Select
                id={tvaId}
                value={f.vat_category || "immediat"}
                onChange={(e) => setF((p) => ({ ...p, vat_category: e.target.value as "immediat" | "conditionne" | "alcool" | "autre" }))}
                style={{ padding: "10px 40px 10px 14px", fontSize: 13.5 }}
              >
                <option value="immediat">10 % — Préparé sur commande</option>
                <option value="conditionne">10 % / 5,5 % — Bouteille ou canette fermée</option>
                <option value="alcool">20 % — Boisson alcoolisée</option>
                <option value="autre">20 % — Non alimentaire</option>
              </Select>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Bascule « Prix unique / Par taille » du bloc prix de la fiche article. */
function PriceModeSwitch({ value, onChange }: { value: "single" | "sizes"; onChange: (v: "single" | "sizes") => void }) {
  const options = [
    { value: "single", label: "Prix unique" },
    { value: "sizes", label: "Par taille" },
  ] as const;
  return (
    <div role="radiogroup" aria-label="Mode de prix" style={{ display: "inline-flex", padding: 3, borderRadius: "var(--radius-pill)", background: "var(--cream-200)", gap: 2 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => !on && onChange(o.value)}
            style={{
              height: 26,
              padding: "0 12px",
              borderRadius: "var(--radius-pill)",
              border: "none",
              background: on ? "var(--ink-900)" : "transparent",
              color: on ? "var(--cream-50)" : "var(--ink-600)",
              fontFamily: "var(--font-text)",
              fontSize: 12,
              fontWeight: 600,
              cursor: on ? "default" : "pointer",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Ligne de la carte réordonnable — seule la poignée initie le drag : le reste
 * de la ligne garde ses clics (switch, boutons) et le scroll tactile.
 */
function SortableMenuRow({
  id,
  first,
  dimmed,
  children,
}: {
  id: string;
  first: boolean;
  dimmed: boolean;
  children: (handle: React.ReactNode) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <button
      type="button"
      aria-label="Réordonner"
      {...attributes}
      {...listeners}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 22,
        height: 34,
        flex: "none",
        border: "none",
        background: "none",
        padding: 0,
        color: "var(--text-muted)",
        cursor: isDragging ? "grabbing" : "grab",
        touchAction: "none",
      }}
    >
      <GripVertical size={16} />
    </button>
  );
  return (
    <div
      ref={setNodeRef}
      className="forn-menu-row"
      style={{
        padding: "14px 20px",
        borderTop: first ? "none" : "1px solid var(--border-hair)",
        opacity: dimmed && !isDragging ? 0.7 : 1,
        transform: CSS.Transform.toString(transform),
        transition,
        ...(isDragging ? { position: "relative" as const, zIndex: 5, background: "var(--surface-raised, #fff)", boxShadow: "0 8px 24px rgba(0,0,0,0.14)" } : {}),
      }}
    >
      {children(handle)}
    </div>
  );
}

export function MenuClient({
  menu,
  pizzeriaId,
  menuImport = null,
  isPlatformAdmin = false,
  aiBackgrounds = {},
  platformDrinks = [],
  platformSupplements = [],
  cuisine = "pizzeria",
  googleMapsUrl = null,
  googlePhotoFetch = null,
  pendingGooglePhotos = 0,
  skippedGooglePhotos = 0,
  tour = null,
  timezone = null,
}: {
  menu: MenuItem[];
  pizzeriaId: string;
  menuImport?: MenuImport | null;
  isPlatformAdmin?: boolean;
  /** Fonds de référence IA par style (admin uniquement — vide sinon). */
  aiBackgrounds?: Partial<Record<AiImageStyleId, AiBackgroundConfig>>;
  /** Bibliothèque plateforme de boissons (tous rôles — le picker de la fiche en a besoin). */
  platformDrinks?: PlatformDrink[];
  /** Catalogue plateforme de suppléments (tous rôles, comme les boissons). */
  platformSupplements?: PlatformSupplement[];
  /** Type de resto de la pizzeria (libellés des sections, placeholders, IA). */
  cuisine?: Cuisine;
  googleMapsUrl?: string | null;
  googlePhotoFetch?: GooglePhotoFetch | null;
  pendingGooglePhotos?: number;
  skippedGooglePhotos?: number;
  /** Tuto « Bien démarrer » : pilote les hints de la page et de la fiche. */
  tour?: OnboardingTour | null;
  /** Fuseau de la pizzeria — statuts « pizza du moment » calculés en heure locale. */
  timezone?: string | null;
}) {
  const router = useRouter();
  const [edit, setEdit] = React.useState<EditState | null>(null);
  // Relecture des allergènes en série (bandeau « N articles attendent… »).
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const pendingAllergens = pendingAllergenItems(menu);
  const [confirm, setConfirm] = React.useState<MenuItem | null>(null);
  const [retryingKey, setRetryingKey] = React.useState<string | null>(null);
  const [importBusy, setImportBusy] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [triageOpen, setTriageOpen] = React.useState(false);
  const [photosFetchOpen, setPhotosFetchOpen] = React.useState(false);
  const [photosBusy, setPhotosBusy] = React.useState(false);
  const [drinksOpen, setDrinksOpen] = React.useState(false);
  const [supplementsOpen, setSupplementsOpen] = React.useState(false);
  // Aperçu de la vue 3D d'une pizza, ouvert depuis sa fiche (même non enregistrée).
  const [preview3d, setPreview3d] = React.useState<{ name: string; layers: Pizza3dLayer[]; form: View3dForm; photoUrl: string | null } | null>(null);

  // Le handler Realtime résout le nom de l'article depuis la liste courante
  // sans re-souscrire à chaque rafraîchissement du menu.
  const menuRef = React.useRef(menu);
  menuRef.current = menu;

  // Tuto « Bien démarrer » : arriver sur la page coche « Découvrir ma carte »
  // (pas d'écriture dans le RSC — même pattern que markAiImagesSeen).
  const tourActive = isTourActive(tour);
  const menuSeenPending = tourActive && !tour.steps.menu_seen;
  React.useEffect(() => {
    if (!menuSeenPending) return;
    completeTourStep("menu_seen").then(() => router.refresh());
  }, [menuSeenPending, router]);

  // Deep-link du guide (« Ajouter un article ») : ouvre directement la fiche —
  // plus robuste qu'une bulle à faire viser sur mobile.
  const wantAdd = useSearchParams().get("tour") === "add";
  React.useEffect(() => {
    if (!wantAdd) return;
    setEdit((e) => e ?? { name: "", price: undefined, type: "pizza", ingredients: "", dispo: true, badges: [] });
    router.replace("/dashboard/menu", { scroll: false });
  }, [wantAdd, router]);

  // Realtime : suit les variantes IA (bandeau, badges) et prévient quand une
  // génération en arrière-plan se termine, même si l'éditeur a été fermé. On ne
  // notifie que sur la *transition* de statut (REPLICA IDENTITY FULL expose
  // l'ancienne valeur), pour ne pas re-toaster à chaque changement.
  React.useEffect(() => {
    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel(`menu-ai-${pizzeriaId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "menu_item_ai_image", filter: `pizzeria_id=eq.${pizzeriaId}` },
        (payload) => {
          const next = payload.new as Partial<AiImageVariant> | null;
          const prev = payload.old as Partial<AiImageVariant> | null;
          if (!next?.status || next.status === prev?.status) {
            router.refresh();
            return;
          }
          const item = menuRef.current.find((m) => m.id === next.menu_item_id);
          const name = item ? `« ${item.name} »` : "l'article";
          const label = aiImageStyleLabel(next.style || "", subjectForMenuType(item?.type, cuisine));
          if (next.status === "done") {
            if (next.auto_apply) {
              // Cas courant (fiche comme tri Google) : la variante est déjà en ligne.
              toast.success(`✨ Photo IA « ${label} » appliquée à ${name} — change-la depuis la fiche si besoin.`);
            } else {
              // Jobs d'avant l'auto-application : la variante attend d'être choisie.
              toast.success(`✨ Version « ${label} » de ${name} prête — ouvre la fiche pour la choisir.`);
            }
          } else if (next.status === "failed") {
            toast.error(`Échec de la génération « ${label} » pour ${name}.`);
          }
          router.refresh();
        },
      )
      // Import de carte IA (onboarding) : toast sur la fin de lecture du menu
      // uploadé, refresh pour faire apparaître les articles et retirer le bandeau.
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "menu_import", filter: `pizzeria_id=eq.${pizzeriaId}` },
        (payload) => {
          const next = payload.new as Partial<MenuImport> | null;
          const prev = payload.old as Partial<MenuImport> | null;
          if (next?.status && next.status !== prev?.status) {
            if (next.status === "done") {
              toast.success(`🍕 Menu importé — ${next.items_count ?? 0} article(s) ajouté(s) à ta carte.`);
            } else if (next.status === "failed") {
              toast.error("La lecture de ton menu a échoué — tu peux la relancer depuis la page Carte.");
            }
          }
          router.refresh();
        },
      )
      // Récupération des photos Google Maps : toast quand elles sont prêtes à
      // trier, refresh pour faire apparaître bandeau et badge. Réservé à
      // l'admin plateforme — un fetch lancé avant un transfert ne doit pas
      // toaster le nouveau propriétaire, qui n'a pas l'UI de tri.
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "google_photo_fetch", filter: `pizzeria_id=eq.${pizzeriaId}` },
        (payload) => {
          const next = payload.new as Partial<GooglePhotoFetch> | null;
          const prev = payload.old as Partial<GooglePhotoFetch> | null;
          if (isPlatformAdmin && next?.status && next.status !== prev?.status) {
            if (next.status === "done") {
              if ((next.photos_count ?? 0) > 0) {
                toast.success(`📸 ${next.photos_count} photos Google récupérées — clique sur « Photos Google » pour les trier.`);
              } else {
                toast("Aucune photo trouvée sur ta fiche Google.");
              }
            } else if (next.status === "failed") {
              toast.error("La récupération des photos Google a échoué — tu peux la relancer depuis la page Carte.");
            }
          }
          router.refresh();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [pizzeriaId, isPlatformAdmin, cuisine, router]);

  const retryImport = async () => {
    setImportBusy(true);
    const res = await retryMenuImport();
    setImportBusy(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("Lecture du menu relancée.");
    router.refresh();
  };

  const dismissImport = async () => {
    setImportBusy(true);
    const res = await dismissMenuImport();
    setImportBusy(false);
    if (!res.ok) { toast.error(res.error); return; }
    router.refresh();
  };

  const retryPhotos = async () => {
    setPhotosBusy(true);
    const res = await retryGooglePhotosFetch();
    setPhotosBusy(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("Récupération des photos relancée.");
    router.refresh();
  };

  const dismissPhotos = async () => {
    setPhotosBusy(true);
    const res = await dismissGooglePhotosFetch();
    setPhotosBusy(false);
    if (!res.ok) { toast.error(res.error); return; }
    router.refresh();
  };

  // « Ne plus proposer » : met de côté les photos restantes (récupérables via
  // « Revoir les photos passées »), le bandeau et le badge disparaissent.
  const dismissPendingPhotos = async () => {
    setPhotosBusy(true);
    const res = await dismissRemainingGooglePhotos();
    setPhotosBusy(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("C'est noté — les photos restantes sont mises de côté, récupérables depuis « Photos Google ».");
    router.refresh();
  };

  // Bouton « Photos Google » : ouvre le tri s'il reste des photos à trier ou
  // à restaurer (« Revoir les photos passées »), sinon ouvre la fenêtre de
  // lancement (lien de la fiche modifiable) pour (re)lancer la récupération.
  const googlePhotosClick = () => {
    // Récupération en vol d'abord : d'anciennes photos à trier peuvent rester
    // visibles jusqu'au done, mais elles seront remplacées — ne pas les ouvrir.
    if (googlePhotoFetch?.status === "pending" || googlePhotoFetch?.status === "processing") {
      toast("Récupération en cours — on te prévient dès que c'est prêt.");
      return;
    }
    if (pendingGooglePhotos > 0 || skippedGooglePhotos > 0) {
      setTriageOpen(true);
      return;
    }
    setPhotosFetchOpen(true);
  };

  const toInput = (m: EditState): MenuItemInput => ({
    name: m.name,
    type: (m.type || "pizza") as MenuType,
    ingredients: m.ingredients || "",
    price: typeof m.price === "number" ? m.price : parseFloat(String(m.price ?? "").replace(",", ".")) || 0,
    was: typeof m.was === "number" ? m.was : parseFloat(String(m.was ?? "").replace(",", ".")) || null,
    sizes: m.sizes ?? [],
    badges: m.badges ?? [],
    image_url: m.image_url ?? null,
    source_image_path: m.source_image_path ?? null,
    uploaded_image_url: m.uploaded_image_url ?? null,
    dispo: m.dispo !== false,
    applies_to: m.type === "supplement" ? m.applies_to ?? { types: [], item_ids: [] } : null,
    special_from: m.special_from ?? null,
    special_until: m.special_until ?? null,
    view3d_enabled: m.view3d_enabled === true,
    allergens: normalizeAllergens(m.allergens ?? []),
    allergens_confirmed: m.allergens_confirmed ?? !!m.allergens_confirmed_at,
  });

  // À la mise à jour, les colonnes d'image ne passent jamais par « Enregistrer » :
  // elles sont pilotées par uploadMenuItemPhoto / setMenuItemImageSource / le job IA.
  const toUpdateInput = (m: EditState) => {
    const { image_url, source_image_path, uploaded_image_url, ...rest } = toInput(m);
    void image_url; void source_image_path; void uploaded_image_url;
    return rest;
  };

  const save = async (m: EditState) => {
    const res = m.id ? await updateMenuItem(m.id, toUpdateInput(m)) : await createMenuItem(toInput(m));
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setEdit(null);
    router.refresh();
  };

  // Lance une génération IA en arrière-plan : persiste l'article (pour obtenir
  // un id), puis met le job en file. La fenêtre reste ouverte — on peut lancer
  // un autre style ou continuer à éditer.
  const requestAi = async (m: EditState, style: AiImageStyleId): Promise<{ ok: boolean; id?: string }> => {
    let id = m.id;
    if (id) {
      const r = await updateMenuItem(id, toUpdateInput(m));
      if (!r.ok) { toast.error(r.error); return { ok: false }; }
    } else {
      const r = await createMenuItem(toInput(m));
      if (!r.ok) { toast.error(r.error); return { ok: false }; }
      id = r.id;
    }
    if (!id) { toast.error("Impossible de créer l'article."); return { ok: false }; }
    const res = await requestAiImage(id, style);
    if (!res.ok) { toast.error(res.error); return { ok: false, id }; }
    toast.success(`Génération « ${aiImageStyleLabel(style, subjectForMenuType(m.type, cuisine))} » lancée — elle passera en ligne toute seule dès qu'elle est prête, tu peux fermer la fenêtre.`);
    router.refresh();
    return { ok: true, id };
  };

  // Relance d'une génération échouée depuis le bandeau de suivi.
  const retry = async (itemId: string, style: string) => {
    setRetryingKey(`${itemId}:${style}`);
    const res = await requestAiImage(itemId, style);
    setRetryingKey(null);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(`Génération « ${aiImageStyleLabel(style, subjectForMenuType(menu.find((x) => x.id === itemId)?.type, cuisine))} » relancée.`);
    router.refresh();
  };

  const toggle = async (m: MenuItem) => {
    await toggleMenuItem(m.id, m.dispo === false);
    router.refresh();
  };
  const remove = async (m: MenuItem) => {
    await deleteMenuItem(m.id);
    setConfirm(null);
    router.refresh();
  };

  // Réordonnancement : ordre optimiste local pendant le drag, les données
  // serveur (getMenu trié par position) font foi à chaque refresh.
  const [order, setOrder] = React.useState<string[]>(() => menu.map((m) => m.id));
  React.useEffect(() => {
    setOrder(menu.map((m) => m.id));
  }, [menu]);
  const orderSnapshot = React.useRef<string[] | null>(null);
  const sensors = useSensors(
    // distance 6px avant capture du drag : préserve le clic sur la poignée.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const rank = new Map(order.map((id, i) => [id, i]));
  const sortedMenu = [...menu].sort((a, b) => (rank.get(a.id) ?? menu.length) - (rank.get(b.id) ?? menu.length));
  const grouped = adminMenuTypes(cuisine).map((t) => ({ t, items: sortedMenu.filter((m) => (m.type || "pizza") === t.value) })).filter((g) => g.items.length);

  const onDragEnd = async (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    // Drag limité à son groupe de type : ignorer un drop ailleurs.
    const group = grouped.find((g) => g.items.some((m) => m.id === active.id));
    if (!group || !group.items.some((m) => m.id === over.id)) return;
    const ids = group.items.map((m) => m.id);
    const moved = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    orderSnapshot.current = order;
    // Réécrit la séquence du groupe dans l'ordre global, le reste inchangé.
    const inGroup = new Set(ids);
    setOrder((prev) => {
      let k = 0;
      return prev.map((id) => (inGroup.has(id) ? moved[k++] : id));
    });
    const res = await reorderMenuItems(moved);
    if (!res.ok) {
      if (orderSnapshot.current) setOrder(orderSnapshot.current);
      orderSnapshot.current = null;
      toast.error(res.error);
      return;
    }
    orderSnapshot.current = null;
    router.refresh();
  };

  // Statuts « pizza du moment » de la liste, calculés en heure locale pizzeria.
  const now = new Date();
  const shortDate = (dateKey?: string | null) => {
    const p = dateKey ? parseDateKey(dateKey) : null;
    if (!p) return "";
    return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(p.y, p.m - 1, p.d)));
  };
  const endedWord = (t?: MenuType) => (t === "plat" || t === "dessert" ? "terminé" : "terminée");

  // Compteur d'illustration : les boissons et suppléments n'ont pas de photo
  // en vitrine, on ne compte que les articles illustrables.
  const illustrable = menu.filter((m) => !["boisson", "supplement"].includes(m.type || "pizza"));
  const illustrated = illustrable.filter((m) => !!m.image_url).length;

  // Résumé du ciblage d'un supplément dans la liste (à la place des ingrédients).
  const targetSummary = (p: MenuItem) => {
    const parts: string[] = [];
    if (p.applies_to?.types?.length) parts.push(p.applies_to.types.map((t) => typeLabel(t, cuisine)).join(", "));
    const n = p.applies_to?.item_ids?.length ?? 0;
    if (n) parts.push(`${n} produit${n > 1 ? "s" : ""}`);
    return parts.length ? `Proposé sur : ${parts.join(" · ")}` : null;
  };

  // Le bandeau Photos Google gère son propre rendu conditionnel ; on reproduit
  // sa condition ici pour ne pas afficher une AdminZone vide autour de rien.
  const googlePhotoBannerVisible =
    googlePhotoFetch?.status === "pending" ||
    googlePhotoFetch?.status === "processing" ||
    googlePhotoFetch?.status === "failed" ||
    pendingGooglePhotos > 0;

  // Générations à suivre : en file/en cours d'abord, puis les échecs.
  const generations: AiGeneration[] = menu.flatMap((item) =>
    (item.ai_images ?? [])
      .filter((v) => v.status === "pending" || v.status === "processing" || v.status === "failed")
      .map((variant) => ({ item, variant })),
  ).sort((a, b) => Number(a.variant.status === "failed") - Number(b.variant.status === "failed"));

  return (
    <div>
      <style>{`@keyframes forn-spin{to{transform:rotate(360deg)}} .forn-spin{animation:forn-spin 1.4s linear infinite}`}</style>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, gap: 14, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Ma carte</h2>
          <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
            {menu.length} articles · {menu.filter((m) => m.dispo !== false).length} disponibles · {illustrated}/{illustrable.length} illustrés · synchronisé avec ta vitrine
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {isPlatformAdmin && (
            <AdminZone inline>
              <Button variant="outline" iconLeft={<CupSoda size={17} />} onClick={() => setDrinksOpen(true)}>
                Bibliothèque boissons
              </Button>
              <Button variant="outline" iconLeft={<UtensilsCrossed size={17} />} onClick={() => setSupplementsOpen(true)}>
                Catalogue suppléments
              </Button>
              <Button variant="outline" iconLeft={<Camera size={17} />} onClick={googlePhotosClick} disabled={photosBusy}>
                Photos Google
                {pendingGooglePhotos > 0 && (
                  <Badge tone="tomato" style={{ marginLeft: 6 }}>
                    {pendingGooglePhotos}
                  </Badge>
                )}
              </Button>
            </AdminZone>
          )}
          <Button
            variant="outline"
            iconLeft={<Upload size={17} />}
            onClick={() => setImportOpen(true)}
            disabled={menuImport?.status === "pending" || menuImport?.status === "processing"}
          >
            Importer ma carte
          </Button>
          <Button variant="primary" iconLeft={<Plus size={17} />} data-tour="add-item" onClick={() => setEdit({ name: "", price: undefined, type: "pizza", ingredients: "", dispo: true, badges: [], view3d_enabled: defaultView3d("pizza") })}>
            Ajouter un article
          </Button>
        </div>
      </div>

      {tourActive && !tour.steps.item_created && !edit && (
        <div style={{ display: "flex", justifyContent: "flex-end", margin: "-6px 0 18px" }}>
          <TourHint arrow="up-right">Touche « Ajouter un article » pour créer ton premier produit 🍕</TourHint>
        </div>
      )}

      <MenuImportBanner menuImport={menuImport} onRetry={retryImport} onDismiss={dismissImport} busy={importBusy} />
      {isPlatformAdmin && googlePhotoBannerVisible && (
        <AdminZone padding="sm" label="Admin · Photos Google" style={{ marginBottom: 14 }}>
          <GooglePhotosBanner
            fetch={googlePhotoFetch}
            pendingCount={pendingGooglePhotos}
            onRetry={retryPhotos}
            onDismiss={dismissPhotos}
            onDismissPending={dismissPendingPhotos}
            onOpenTriage={() => setTriageOpen(true)}
            busy={photosBusy}
          />
        </AdminZone>
      )}
      <AiGenerationsBanner generations={generations} cuisine={cuisine} onRetry={retry} retryingKey={retryingKey} />
      <AllergenReviewBanner count={pendingAllergens.length} onOpen={() => setReviewOpen(true)} />
      {reviewOpen && (
        <AllergenReviewModal
          items={pendingAllergens}
          cuisine={cuisine}
          onClose={() => setReviewOpen(false)}
          onEdit={(m) => {
            setReviewOpen(false);
            setEdit({ ...m });
          }}
        />
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      {grouped.map((g) => (
        <div key={g.t.value} style={{ marginBottom: 22 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 16, color: "var(--ink-900)" }}>{g.t.label}</h3>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{g.items.length}</span>
            <Button
              variant="ghost"
              size="sm"
              iconLeft={<Plus size={14} />}
              onClick={() => setEdit({ name: "", price: undefined, type: g.t.value as MenuType, ingredients: "", dispo: true, badges: [], view3d_enabled: defaultView3d(g.t.value as MenuType) })}
              style={{ padding: "3px 8px", alignSelf: "center" }}
            >
              Ajouter
            </Button>
          </div>
          <Card padding="none" style={{ overflow: "hidden" }}>
            <SortableContext items={g.items.map((m) => m.id)} strategy={verticalListSortingStrategy}>
            {g.items.map((p, i) => {
              const aiInFlight = (p.ai_images ?? []).some((v) => v.status === "pending" || v.status === "processing");
              const aiFailed = !aiInFlight && (p.ai_images ?? []).some((v) => v.status === "failed");
              // Visuel généré mais fiche pas rouverte depuis : signale qu'un choix attend.
              const aiReady = !aiInFlight && (p.ai_images ?? []).some((v) => v.status === "done" && !v.seen_at);
              const sp = specialStatus(p, now, timezone);
              return (
                <SortableMenuRow key={p.id} id={p.id} first={i === 0} dimmed={p.dispo === false || sp === "ended"}>
                  {(handle) => (
                    <>
                  <div className="frz mc-main">
                    {handle}
                    <div style={{ width: 48, height: 48, borderRadius: "var(--radius-sm)", flex: "none", overflow: "hidden", background: p.image_url ? `url(${p.image_url}) ${p.image_focus_x ?? 50}% ${p.image_focus_y ?? 50}%/cover` : "radial-gradient(circle at 38% 32%, var(--amber-400), var(--tomato-600))" }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", fontSize: 17, color: "var(--ink-900)" }}>{p.name}</span>
                        {(p.badges ?? []).map((b, j) => (
                          <Badge key={j} tone={b.tone}>{b.label}</Badge>
                        ))}
                        {sp === "scheduled" && <Badge tone="amber">{specialLabel(p.type, cuisine)} · dès le {shortDate(p.special_from)}</Badge>}
                        {sp === "active" && <Badge tone="basil">{specialLabel(p.type, cuisine)} · jusqu&apos;au {shortDate(p.special_until)}</Badge>}
                        {sp === "ended" && <Badge tone="neutral">{specialLabel(p.type, cuisine)} · {endedWord(p.type)} le {shortDate(p.special_until)}</Badge>}
                        {view3dReady(p, cuisine) && <Badge tone="neutral">3D</Badge>}
                        {!p.allergens_confirmed_at && <Badge tone="amber">Allergènes à confirmer</Badge>}
                      </div>
                      {p.type === "supplement" ? (
                        <div style={{ fontSize: 13, color: targetSummary(p) ? "var(--text-muted)" : "var(--tomato-600)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {targetSummary(p) ?? "Aucun ciblage — jamais proposé aux clients"}
                        </div>
                      ) : (
                        <div style={{ fontSize: 13, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {p.ingredients}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="frz mc-actions">
                    {aiInFlight && <Sparkles size={14} className="forn-spin" style={{ flex: "none", color: "var(--tomato-600)" }} />}
                    {aiFailed && <Badge tone="tomato">IA en échec</Badge>}
                    {aiReady && <Badge tone="basil">Visuel IA prêt</Badge>}
                    <span style={{ display: "inline-flex", alignItems: "baseline", gap: 5 }}>
                      {(p.sizes?.length ?? 0) > 0 && (
                        <span style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>dès</span>
                      )}
                      <PriceTag amount={p.price} was={p.was} size="md" />
                    </span>
                    <Switch checked={p.dispo !== false} onChange={() => toggle(p)} label={p.dispo !== false ? "Dispo" : "Épuisé"} />
                    <IconButton variant="soft" label="Modifier" onClick={() => setEdit({ ...p })}>
                      <Pencil size={16} />
                    </IconButton>
                    <IconButton variant="ghost" label="Supprimer" onClick={() => setConfirm(p)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                    </>
                  )}
                </SortableMenuRow>
              );
            })}
            </SortableContext>
          </Card>
        </div>
      ))}
      </DndContext>

      {edit && (
        <Editor
          initial={edit}
          products={menu.filter((m) => m.type !== "supplement")}
          onSave={save}
          onClose={() => setEdit(null)}
          onRequestAi={requestAi}
          onPreview3d={(m) => {
            const ready = view3dReady({ view3d_enabled: true, ingredients: m.ingredients ?? "", name: m.name, type: m.type }, cuisine);
            if (ready) setPreview3d({ name: m.name || "Aperçu", layers: ready.layers, form: ready.form, photoUrl: m.image_url ?? null });
          }}
          getLive={(id) => (id ? menu.find((m) => m.id === id) : undefined)}
          tour={tour}
          isAdmin={isPlatformAdmin}
          aiBackgrounds={aiBackgrounds}
          platformDrinks={platformDrinks}
          platformSupplements={platformSupplements}
          cuisine={cuisine}
        />
      )}

      {preview3d && (
        <Pizza3DViewer name={preview3d.name} layers={preview3d.layers} form={preview3d.form} photoUrl={preview3d.photoUrl} onClose={() => setPreview3d(null)} />
      )}

      {confirm && (
        <Modal title={`Supprimer « ${confirm.name} » ?`} onClose={() => setConfirm(null)} width={400} align="center" fullscreenMobile={false}>
          <div style={{ padding: 22, textAlign: "center" }}>
            <p style={{ margin: "0 0 20px", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-muted)" }}>Elle disparaîtra aussi de ta vitrine. Action définitive.</p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
              <Button variant="outline" onClick={() => setConfirm(null)}>
                Annuler
              </Button>
              <Button variant="primary" onClick={() => remove(confirm)}>
                Supprimer
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {importOpen && <MenuImportModal onClose={() => setImportOpen(false)} googleMapsUrl={googleMapsUrl} />}

      {isPlatformAdmin && triageOpen && (
        <GooglePhotoTriageModal
          menu={menu}
          cuisine={cuisine}
          onClose={() => {
            setTriageOpen(false);
            router.refresh();
          }}
          onChangeLink={() => {
            setTriageOpen(false);
            setPhotosFetchOpen(true);
          }}
        />
      )}

      {isPlatformAdmin && photosFetchOpen && (
        <GooglePhotosFetchModal
          googleMapsUrl={googleMapsUrl}
          pendingCount={pendingGooglePhotos + skippedGooglePhotos}
          onClose={() => setPhotosFetchOpen(false)}
        />
      )}

      {isPlatformAdmin && drinksOpen && <DrinkLibraryModal drinks={platformDrinks} onClose={() => setDrinksOpen(false)} />}

      {isPlatformAdmin && supplementsOpen && (
        <SupplementCatalogModal supplements={platformSupplements} onClose={() => setSupplementsOpen(false)} />
      )}
    </div>
  );
}
