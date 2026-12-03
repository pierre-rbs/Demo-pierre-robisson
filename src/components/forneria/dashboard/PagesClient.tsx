"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Eye, ExternalLink, ImagePlus } from "lucide-react";
import { Button, Card, IconButton, Input, Switch } from "../ui";
import { AdminZone } from "../AdminMark";
import { SaveStatus } from "./SaveStatus";
import { useAutoSave, useServerRebase } from "@/hooks/useAutoSave";
import { diffPatch } from "@/lib/forneria/config-patch";
import { useViewport } from "@/hooks/useViewport";
import { getPage } from "@/lib/forneria/format";
import { ACCENT_COLORS, FONTS, PRIMARY_COLORS as COLORS, ROUNDNESS, SECONDARY_COLORS, TENANT_FONT_KEYS } from "@/lib/forneria/theme";
import toast from "react-hot-toast";
import { isSvgFile, uploadImage } from "@/lib/forneria/upload";
import { updatePizzeriaConfig } from "@/lib/forneria/actions/config";
import { completeTourStep } from "@/lib/forneria/actions/onboarding-tour";
import { isTourActive } from "@/lib/forneria/onboarding-tour";
import { TourHint } from "./TourHint";
import { createTeamMember, deleteTeamMember, updateTeamMember } from "@/lib/forneria/actions/team";
import { addPhotoPreset, importActivePizzeriaPhotos, removePhotoPreset, reorderPhotoPresets } from "@/lib/forneria/actions/photo-presets";
import { presetFolder, type PhotoPreset, type PhotoSlot } from "@/lib/forneria/photo-slots";
import type { PagesConfig, PizzeriaConfig, TeamMember } from "@/lib/forneria/types";
import { CUISINE_META, defaultHero, vocab } from "@/lib/forneria/cuisines";
import { CustomSiteOffer } from "./CustomSiteOffer";
import { CounterKit } from "./CounterKit";
import type { SiteRequest } from "@/lib/forneria/custom-site";

/** Rangée de sélection de couleur : « défaut » + pastilles prédéfinies + pioche personnalisée. */
function ColorField({
  value,
  defaultHex,
  swatches,
  defaultRainbow,
  onPick,
}: {
  value?: string | null;
  defaultHex: string;
  swatches: { label: string; hex: string }[];
  defaultRainbow?: boolean;
  /** commit=false pendant le glissement dans le picker natif (flux continu → debounce côté parent). */
  onPick: (hex: string | null, commit: boolean) => void;
}) {
  const sel = (value || "").toLowerCase();
  const isCustom = !!value && !swatches.some((s) => s.hex.toLowerCase() === sel);
  const dot = (extra: React.CSSProperties): React.CSSProperties => ({ width: 30, height: 30, borderRadius: "50%", cursor: "pointer", ...extra });
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <button
        onClick={() => onPick(null, true)}
        title="Défaut"
        style={dot({ border: "1px solid var(--border-strong)", background: defaultRainbow ? "conic-gradient(#C63D26,#C9871F,#2F5D3A,#27496B,#C63D26)" : defaultHex, outline: !value ? "2px solid var(--ink-900)" : "none", outlineOffset: 2 })}
      />
      {swatches.map((c) => (
        <button key={c.hex} onClick={() => onPick(c.hex, true)} title={c.label} style={dot({ border: "none", background: c.hex, outline: sel === c.hex.toLowerCase() ? "2px solid var(--ink-900)" : "none", outlineOffset: 2 })} />
      ))}
      <label
        title="Couleur personnalisée"
        style={dot({ position: "relative", overflow: "hidden", border: isCustom ? "none" : "1px dashed var(--border-strong)", background: isCustom ? (value as string) : "var(--cream-100)", outline: isCustom ? "2px solid var(--ink-900)" : "none", outlineOffset: 2, display: "flex", alignItems: "center", justifyContent: "center" })}
      >
        <input type="color" value={value || defaultHex} onChange={(e) => onPick(e.target.value, false)} style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%", height: "100%", border: "none", padding: 0 }} />
        {!isCustom && <Plus size={14} color="var(--stone-500)" />}
      </label>
    </div>
  );
}
const SECTIONS = [
  { id: "global", label: "Global", preview: "" },
  { id: "accueil", label: "Accueil", preview: "" },
  { id: "concept", label: "Concept", preview: "/concept" },
  { id: "equipe", label: "Équipe", preview: "/equipe" },
  { id: "actualites", label: "Actualités", preview: "/actualites" },
  { id: "infos", label: "Nous trouver", preview: "/infos" },
  // Pas une page de la vitrine : le kit comptoir (chevalet, QR, affiche), qui
  // remplace formulaire et aperçu par les siens.
  { id: "qr", label: "QR code", preview: "" },
];
const areaStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  fontFamily: "var(--font-text)",
  fontSize: 14.5,
  color: "var(--ink-900)",
  background: "var(--surface-card)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-sm)",
  padding: "10px 12px",
  resize: "vertical",
  lineHeight: 1.5,
};

// Un <div>, surtout pas un <label> : un label retransmet tout clic (titre, texte d'aide, espaces)
// au premier contrôle qu'il contient — ici le bouton « Défaut », ce qui réinitialisait la couleur.
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      <span style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)" }}>{label}</span>
      {children}
    </div>
  );
}
function Area({ label, value, onChange, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <Field label={label}>
      <textarea style={areaStyle} rows={rows} value={value || ""} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
function Eyebrow({ children }: { children: React.ReactNode }) {
  return <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 12, color: "var(--tomato-500)", fontWeight: 600, margin: "4px 0 2px" }}>{children}</div>;
}

/** En-tête de sous-section avec interrupteur d'affichage (montrer/masquer la section sur la vitrine). */
function SectionToggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12, paddingTop: 14, borderTop: "1px solid var(--border-hair)" }}>
      <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 12.5, color: on ? "var(--tomato-500)" : "var(--text-muted)", fontWeight: 600 }}>{label}</span>
      <Switch checked={on} onChange={onChange} />
    </div>
  );
}

type Step = { title: string; body: string };
/** Éditeur de la liste d'étapes du concept (ajout / suppression / édition en place). */
function StepsEditor({ steps, onChange }: { steps: Step[]; onChange: (s: Step[]) => void }) {
  const set = (i: number, field: keyof Step, val: string) => onChange(steps.map((s, j) => (j === i ? { ...s, [field]: val } : s)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {steps.map((s, i) => (
        <div key={i} style={{ border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ flex: "none", width: 24, height: 24, borderRadius: "50%", background: "var(--tomato-500)", color: "var(--cream-50)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 13 }}>{i + 1}</span>
            <input value={s.title} onChange={(e) => set(i, "title", e.target.value)} placeholder="Titre de l'étape" style={{ ...areaStyle, flex: 1, resize: "none" }} />
            <button onClick={() => onChange(steps.filter((_, j) => j !== i))} title="Retirer l'étape" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", display: "inline-flex" }}>
              <Trash2 size={15} />
            </button>
          </div>
          <textarea value={s.body} onChange={(e) => set(i, "body", e.target.value)} rows={2} placeholder="Description" style={areaStyle} />
        </div>
      ))}
      <Button variant="outline" size="sm" iconLeft={<Plus size={15} />} onClick={() => onChange([...steps, { title: "", body: "" }])}>
        Ajouter une étape
      </Button>
    </div>
  );
}

export function PhotoUploader({ label, value, folder, onChange, h = 100, fit = "cover", placeholderUrl = null, previewBg }: { label: string; value?: string | null; folder: string; onChange: (url: string | null) => void; h?: number; fit?: "cover" | "contain"; placeholderUrl?: string | null; previewBg?: string }) {
  const inputId = React.useId();
  const [up, setUp] = React.useState(false);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (isSvgFile(f)) {
      toast.error("Le SVG n'est pas accepté — utilise un PNG (fond transparent) ou un JPEG.");
      e.target.value = "";
      return;
    }
    setUp(true);
    const url = await uploadImage(f, folder, 1100);
    setUp(false);
    if (url) onChange(url);
    e.target.value = "";
  };
  const shown = value || placeholderUrl;
  return (
    <div>
      <label htmlFor={inputId} style={{ position: "relative", height: h, borderRadius: "var(--radius-sm)", cursor: "pointer", overflow: "hidden", border: "1px solid var(--border-hair)", background: shown ? `center/${fit} no-repeat url(${shown}) ${previewBg || "var(--cream-100)"}` : previewBg || "var(--cream-200)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {!shown && <span style={{ color: "var(--stone-500)" }}>{up ? "…" : <ImagePlus size={20} />}</span>}
      </label>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, gap: 8 }}>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        {value ? (
          <button onClick={() => onChange(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600 }}>
            Retirer
          </button>
        ) : (
          placeholderUrl && <span style={{ flex: "none", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)", fontStyle: "italic" }}>Par défaut (catalogue)</span>
        )}
      </div>
      <input id={inputId} type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} style={{ display: "none" }} />
    </div>
  );
}

/**
 * Emplacement photo de page : uploader + rangée de vignettes du catalogue
 * plateforme (sélection tenant, gestion admin). L'emplacement vide affiche la
 * première photo du catalogue (le défaut appliqué par la vitrine).
 */
function PhotoSlotField({ label, slotKey, folder, cuisine, value, onChange, presets, isAdmin, h, fit }: { label: string; slotKey: PhotoSlot; folder: string; cuisine: string; value?: string | null; onChange: (url: string | null) => void; presets: PhotoPreset[]; isAdmin: boolean; h?: number; fit?: "cover" | "contain" }) {
  const router = useRouter();
  const inputId = React.useId();
  const [busy, setBusy] = React.useState(false);

  const run = async (fn: () => Promise<{ ok: boolean } & { error?: string }>) => {
    if (busy) return;
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (!res.ok) toast.error(res.error || "L'action a échoué, réessaie.");
    else router.refresh();
  };
  const move = (i: number, dir: -1 | 1) => {
    const ids = presets.map((p) => p.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(() => reorderPhotoPresets(slotKey, ids));
  };
  const addFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || busy) return;
    if (isSvgFile(f)) {
      toast.error("Le SVG n'est pas accepté — utilise un PNG ou un JPEG.");
      return;
    }
    setBusy(true);
    const url = await uploadImage(f, `${presetFolder(cuisine)}/${slotKey}`, 1100);
    setBusy(false);
    if (!url) return;
    void run(() => addPhotoPreset(slotKey, url));
  };

  const adminBtn = (title: string, onClick: () => void, children: React.ReactNode): React.ReactNode => (
    <button title={title} onClick={onClick} disabled={busy} style={{ cursor: "pointer", border: "none", background: "color-mix(in srgb, var(--admin-600) 82%, transparent)", color: "#fff", borderRadius: 4, width: 16, height: 16, fontSize: 10, lineHeight: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
      {children}
    </button>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <PhotoUploader label={label} value={value} folder={folder} onChange={onChange} h={h} fit={fit} placeholderUrl={presets[0]?.url ?? null} />
      {(presets.length > 0 || isAdmin) && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
          {presets.map((p, i) => {
            const selected = value === p.url;
            const isDefault = !value && i === 0;
            return (
              <div key={p.id} style={{ position: "relative", flex: "none" }}>
                <button title={selected ? "Photo sélectionnée" : "Choisir cette photo"} onClick={() => !busy && onChange(selected ? null : p.url)} style={{ display: "block", width: 64, height: 48, padding: 0, cursor: "pointer", borderRadius: 6, border: "1px solid var(--border-hair)", background: `center/cover no-repeat url(${p.url}) var(--cream-100)`, outline: selected || isDefault ? "2px solid var(--ink-900)" : "none", outlineOffset: 1, opacity: busy ? 0.6 : 1 }} />
                {isDefault && (
                  <span style={{ position: "absolute", left: 3, bottom: 3, fontFamily: "var(--font-text)", fontSize: 9, fontWeight: 700, color: "#fff", background: "rgba(0,0,0,0.55)", borderRadius: 4, padding: "1px 4px" }}>Défaut</span>
                )}
                {isAdmin && (
                  <span style={{ position: "absolute", top: 2, right: 2, display: "inline-flex", gap: 2 }}>
                    {i > 0 && adminBtn("Avancer", () => move(i, -1), "◀")}
                    {i < presets.length - 1 && adminBtn("Reculer", () => move(i, 1), "▶")}
                    {adminBtn("Retirer du catalogue", () => {
                      if (window.confirm("Retirer cette photo du catalogue ? Les pizzerias qui l'ont choisie la gardent.")) void run(() => removePhotoPreset(p.id));
                    }, "✕")}
                  </span>
                )}
              </div>
            );
          })}
          {isAdmin && (
            <>
              <label htmlFor={inputId} title="Ajouter au catalogue (admin plateforme)" style={{ flex: "none", width: 64, height: 48, borderRadius: 6, border: "1px dashed var(--admin-300)", background: "var(--admin-50)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--admin-500)" }}>
                {busy ? "…" : <ImagePlus size={16} />}
              </label>
              <input id={inputId} type="file" accept="image/png,image/jpeg,image/webp" onChange={addFile} style={{ display: "none" }} />
            </>
          )}
        </div>
      )}
      {value && presets.length > 0 && (
        <button onClick={() => onChange(null)} style={{ alignSelf: "flex-start", cursor: "pointer", background: "none", border: "none", padding: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-link)", textDecoration: "underline" }}>
          Revenir à la photo par défaut
        </button>
      )}
    </div>
  );
}

/** Ce que l'autosave de Mes pages persiste d'un brouillon. */
function pagesPatch(d: PizzeriaConfig) {
  return {
    name: d.name,
    tagline: d.tagline,
    intro: d.intro,
    logo: d.logo,
    logoLight: d.logoLight,
    showLogo: d.showLogo,
    brandColor: d.brandColor,
    secondaryColor: d.secondaryColor,
    accentColor: d.accentColor,
    heroFrom: d.heroFrom,
    heroMid: d.heroMid,
    heroTo: d.heroTo,
    font: d.font,
    roundness: d.roundness,
    pages: d.pages,
    photos: d.photos,
  };
}

export function PagesClient({ config, team, isPlatformAdmin = false, presets = {}, siteRequest = null, siteUrl = "", initialSection }: { config: PizzeriaConfig; team: TeamMember[]; isPlatformAdmin?: boolean; presets?: Record<string, PhotoPreset[]>; siteRequest?: SiteRequest | null; siteUrl?: string; initialSection?: string }) {
  // Comportement uniquement (retrait de l'iframe d'aperçu du DOM mobile) —
  // le layout responsive reste piloté par CSS.
  const { isMobile } = useViewport();
  const router = useRouter();
  const [section, setSection] = React.useState(() => (SECTIONS.some((s) => s.id === initialSection) ? (initialSection as string) : "global"));
  const [draft, setDraft] = React.useState(config);
  // Dégradé par défaut de la CUISINE : le « Réinitialiser » y retombe.
  const cuisineHero = defaultHero(config.cuisine);
  const [previewNonce, setPreviewNonce] = React.useState(0); // force le rechargement de l'aperçu

  // Tuto « Bien démarrer » : arriver sur la page coche « Découvrir Mes pages » ;
  // la personnalisation se coche côté serveur, à la première sauvegarde.
  const tour = config.onboardingTour ?? null;
  const tourActive = isTourActive(tour);
  const pagesSeenPending = tourActive && !tour.steps.pages_seen;
  React.useEffect(() => {
    if (!pagesSeenPending) return;
    completeTourStep("pages_seen").then(() => router.refresh());
  }, [pagesSeenPending, router]);

  const autosave = useAutoSave(
    draft,
    config,
    (d, base) => {
      // Seules les clés modifiées partent : un changement fait ailleurs (assistant)
      // n'est pas écrasé, et le nom (section Réglages) ne part que s'il a bougé.
      const patch = diffPatch(pagesPatch(base), pagesPatch(d));
      return Object.keys(patch).length ? updatePizzeriaConfig(patch) : Promise.resolve({ ok: true });
    },
    (ok) => {
      if (ok) setPreviewNonce((n) => n + 1); // recharge l'aperçu avec l'état persisté
      router.refresh();
    },
  );
  const { saveState, persist, markImmediate } = autosave;
  useServerRebase(config, autosave, setDraft, pagesPatch, () => setPreviewNonce((n) => n + 1));

  const photos = draft.photos || {};
  const setPhoto = (k: string, url: string | null) => {
    const next = { ...photos };
    if (url) next[k] = url;
    else delete next[k];
    markImmediate(); // image → sauvegarde immédiate
    setDraft((d) => ({ ...d, photos: next }));
  };
  const slotField = (slotKey: PhotoSlot, label: string, folder: string, h?: number) => (
    <PhotoSlotField label={label} slotKey={slotKey} folder={folder} cuisine={config.cuisine} value={photos[slotKey]} onChange={(url) => setPhoto(slotKey, url)} presets={presets[slotKey] || []} isAdmin={isPlatformAdmin} h={h} />
  );
  const setPage = (key: string, field: string, value: unknown) => {
    const pages: PagesConfig = { ...(draft.pages || {}) };
    pages[key] = { ...getPage(draft, key), [field]: value };
    setDraft((d) => ({ ...d, pages }));
  };

  const previewSrc = `/${config.slug}${SECTIONS.find((s) => s.id === section)?.preview || ""}`;

  const [importing, setImporting] = React.useState(false);
  const runImport = async () => {
    setImporting(true);
    const res = await importActivePizzeriaPhotos();
    setImporting(false);
    if (!res.ok) toast.error(res.error);
    else {
      toast.success(res.imported ? `${res.imported} photo(s) importée(s) dans le catalogue.` : "Rien à importer : tout y est déjà.");
      router.refresh();
    }
  };

  // team handlers (immediate)
  const onTeamPhoto = async (id: string, url: string | null) => {
    await updateTeamMember(id, { photo_url: url });
    router.refresh();
  };
  const saveMember = async (m: TeamMember) => {
    await updateTeamMember(m.id, { name: m.name, role: m.role, bio: m.bio });
    router.refresh();
  };
  const addMember = async () => {
    await createTeamMember({ name: "Nouveau membre", role: "Rôle", bio: "" });
    router.refresh();
  };
  const removeMember = async (id: string) => {
    await deleteTeamMember(id);
    router.refresh();
  };

  const global = getPage(draft, "global") as Record<string, unknown>;
  const concept = getPage(draft, "concept") as Record<string, unknown>;
  const equipe = getPage(draft, "equipe") as Record<string, unknown>;
  const actualites = getPage(draft, "actualites") as Record<string, unknown>;
  const infos = getPage(draft, "infos") as Record<string, unknown>;
  const accueil = getPage(draft, "accueil") as Record<string, unknown>;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 18, gap: 16, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Mes pages</h2>
          <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Le global s&apos;applique partout ; chaque page a son contenu.</p>
        </div>
        <SaveStatus state={saveState} onRetry={persist} />
      </div>

      {tourActive && !tour.steps.pages_saved && (
        <div style={{ marginBottom: 18 }}>
          <TourHint>Change une photo, une couleur ou un texte — tout s&apos;enregistre tout seul, et l&apos;aperçu montre le résultat ✨</TourHint>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
        {SECTIONS.map((s) => {
          const on = section === s.id;
          return (
            <button key={s.id} onClick={() => setSection(s.id)} style={{ cursor: "pointer", border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: on ? "var(--ink-900)" : "var(--surface-card)", color: on ? "var(--cream-50)" : "var(--ink-800)", borderRadius: "var(--radius-pill)", padding: "8px 16px", fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 13, fontWeight: 600 }}>
              {s.label}
            </button>
          );
        })}
      </div>

      {section === "qr" ? (
        <CounterKit config={config} siteUrl={siteUrl} onEditLogo={() => setSection("global")} />
      ) : (
      <>
      <a className="forn-mobile-only" href={previewSrc} target="_blank" rel="noopener" style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 16, textDecoration: "none", fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)", border: "1px solid var(--border-strong)", background: "var(--surface-card)", borderRadius: "var(--radius-sm)", padding: "10px 14px" }}>
        <Eye size={16} /> Voir l&apos;aperçu de la vitrine <ExternalLink size={14} />
      </a>

      <div className="forn-grid-collapse-lg" style={{ "--cols": "minmax(0,480px) minmax(0,1fr)", gap: 24, alignItems: "start" } as React.CSSProperties}>
        <Card padding="lg">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {section === "global" && (
              <>
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
                  Ces réglages s&apos;appliquent à <strong>tout le site</strong>.
                </p>
                <Input label={vocab(config.cuisine).nameLabel} value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
                <Field label="Logo">
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <PhotoUploader label="Version sombre — navigation" value={draft.logo} folder="logos" fit="contain" onChange={(url) => { markImmediate(); setDraft((d) => ({ ...d, logo: url })); }} h={56} />
                    <PhotoUploader label="Version claire — bannière" value={draft.logoLight} folder="logos" fit="contain" previewBg="var(--ink-900)" onChange={(url) => { markImmediate(); setDraft((d) => ({ ...d, logoLight: url })); }} h={56} />
                  </div>
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>PNG fond transparent. La version sombre s&apos;affiche sur la barre de navigation (fond clair), la claire remplace le nom sur la bannière d&apos;accueil (fond sombre).</p>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 10 }}>
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)" }}>Afficher le logo à la place du nom</span>
                    <Switch checked={draft.showLogo} onChange={(v) => { markImmediate(); setDraft((d) => ({ ...d, showLogo: v })); }} />
                  </div>
                  <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>Désactivé, le nom reste en texte partout. Sans logo importé pour un emplacement, le nom s&apos;affiche de toute façon.</p>
                </Field>
                <Field label="Couleur principale">
                  <ColorField value={draft.brandColor} defaultHex={CUISINE_META[config.cuisine].brand.primary} defaultRainbow swatches={COLORS} onPick={(hex, commit) => { markImmediate(commit); setDraft((d) => ({ ...d, brandColor: hex })); }} />
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>Boutons, prix, liens et badges de la vitrine.</p>
                </Field>
                <Field label="Couleur secondaire">
                  <ColorField value={draft.secondaryColor} defaultHex={CUISINE_META[config.cuisine].brand.secondary} swatches={SECONDARY_COLORS} onPick={(hex, commit) => { markImmediate(commit); setDraft((d) => ({ ...d, secondaryColor: hex })); }} />
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>Le doré : intitulés (eyebrows), pied de page, icônes et reflets des {vocab(config.cuisine).items}.</p>
                </Field>
                <Field label="Couleur d'appoint">
                  <ColorField value={draft.accentColor} defaultHex={ACCENT_COLORS[0].hex} swatches={ACCENT_COLORS} onPick={(hex, commit) => { markImmediate(commit); setDraft((d) => ({ ...d, accentColor: hex })); }} />
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>Le vert : statut « ouvert », confirmations et icônes d&apos;informations.</p>
                </Field>
                <Field label="Dégradé de la bannière">
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ height: 48, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-hair)", background: `radial-gradient(circle at 72% 22%, ${draft.heroFrom || cuisineHero.from} 0%, ${draft.heroMid || cuisineHero.mid} 48%, ${draft.heroTo || cuisineHero.to} 100%)` }} />
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
                      {([["heroFrom", "Haut", cuisineHero.from], ["heroMid", "Milieu", cuisineHero.mid], ["heroTo", "Bas", cuisineHero.to]] as const).map(([key, label, def]) => (
                        <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                          <span style={{ position: "relative", width: 30, height: 30, flex: "none", borderRadius: 8, overflow: "hidden", border: "1px solid var(--border-strong)", background: draft[key] || def }}>
                            <input type="color" value={draft[key] || def} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%", height: "100%", border: "none", padding: 0 }} />
                          </span>
                          {label}
                        </label>
                      ))}
                    </div>
                    <button onClick={() => { markImmediate(); setDraft((d) => ({ ...d, heroFrom: null, heroMid: null, heroTo: null })); }} style={{ alignSelf: "flex-start", cursor: "pointer", background: "none", border: "none", padding: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-link)", textDecoration: "underline" }}>Réinitialiser le dégradé</button>
                  </div>
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>Visible seulement quand aucune photo n&apos;est définie pour la bannière.</p>
                </Field>
                <Field label="Typographie">
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
                    {TENANT_FONT_KEYS.map((id) => {
                      const fnt = FONTS[id];
                      const on = (draft.font ?? "trattoria") === id;
                      return (
                        <button key={id} onClick={() => { markImmediate(); setDraft((d) => ({ ...d, font: id })); }} style={{ cursor: "pointer", border: `1.5px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: "var(--surface-card)", borderRadius: "var(--radius-sm)", padding: "10px 12px", display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start", textAlign: "left" }}>
                          <span style={{ fontFamily: `${fnt.display}, sans-serif`, fontSize: 19, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-900)", lineHeight: 1 }}>{fnt.label}</span>
                          <span style={{ fontFamily: `${fnt.text}, sans-serif`, fontSize: 12.5, color: "var(--text-muted)" }}>{vocab(config.cuisine).itemPlaceholder}</span>
                        </button>
                      );
                    })}
                  </div>
                </Field>
                <Field label="Coins">
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
                    {Object.entries(ROUNDNESS).map(([id, r]) => {
                      const on = (draft.roundness ?? "doux") === id;
                      const rad = r.vars["--radius-md"] ?? "14px";
                      return (
                        <button key={id} onClick={() => { markImmediate(); setDraft((d) => ({ ...d, roundness: id })); }} style={{ cursor: "pointer", border: `1.5px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`, background: "var(--surface-card)", borderRadius: "var(--radius-sm)", padding: 10, display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
                          <div style={{ width: 34, height: 34, background: "var(--tomato-500)", borderRadius: rad }} />
                          <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, color: on ? "var(--ink-900)" : "var(--text-muted)" }}>{r.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </Field>
                <Input label="Texte du footer" value={(global.footerText as string) ?? ""} onChange={(e) => setPage("global", "footerText", e.target.value)} />
                <p style={{ margin: "-8px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>Affiché en bas de toutes les pages, après l&apos;accroche. Laisse vide pour n&apos;afficher que l&apos;accroche.</p>
                <CustomSiteOffer cuisine={config.cuisine} request={siteRequest} />
                {isPlatformAdmin && (
                  <AdminZone label="Admin plateforme" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.5, color: "var(--text-body)" }}>
                      Ajoute les photos de pages de cette pizzeria au catalogue proposé à toutes les autres (les fichiers sont copiés, rien n&apos;est remplacé).
                    </div>
                    <Button size="sm" variant="secondary" disabled={importing} onClick={runImport}>
                      {importing ? "Import en cours…" : "Importer les photos de cette pizzeria dans le catalogue"}
                    </Button>
                  </AdminZone>
                )}
              </>
            )}

            {section === "accueil" && (
              <>
                <Eyebrow>Hero</Eyebrow>
                <Input label="Accroche (eyebrow)" value={draft.tagline} onChange={(e) => setDraft((d) => ({ ...d, tagline: e.target.value }))} />
                <Area label="Texte d'intro" value={draft.intro} onChange={(v) => setDraft((d) => ({ ...d, intro: v }))} />
                <Input label="Bouton (CTA)" value={(accueil.heroCta as string) || ""} onChange={(e) => setPage("accueil", "heroCta", e.target.value)} />
                <Field label="Photo du hero">
                  {slotField("hero", "Hero", "hero", 120)}
                </Field>
                <Input label="Pastille" value={(accueil.heroNote as string) ?? ""} onChange={(e) => setPage("accueil", "heroNote", e.target.value)} />
                <p style={{ margin: "-4px 0 0", fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>
                  Laisse vide pour afficher automatiquement le prochain créneau d&apos;ouverture (et le lieu du jour si tu es en food truck). Un texte saisi ici le remplace. La note affichée dans le hero provient des avis clients (onglet Avis).
                </p>
                <Eyebrow>Section carte</Eyebrow>
                <Input label="Eyebrow" value={(accueil.menuEyebrow as string) || ""} onChange={(e) => setPage("accueil", "menuEyebrow", e.target.value)} />
                <Input label="Titre" value={(accueil.menuTitle as string) || ""} onChange={(e) => setPage("accueil", "menuTitle", e.target.value)} />
              </>
            )}

            {section === "concept" && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 14px", borderRadius: "var(--radius-sm)", background: concept.enabled !== false ? "var(--basil-50)" : "var(--cream-200)", border: "1px solid var(--border-hair)" }}>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 700, color: "var(--ink-900)" }}>{concept.enabled !== false ? "Page activée" : "Page désactivée"}</div>
                  <Switch checked={concept.enabled !== false} onChange={(v) => setPage("concept", "enabled", v)} />
                </div>
                <Eyebrow>En-tête</Eyebrow>
                <Input label="Eyebrow" value={(concept.eyebrow as string) || ""} onChange={(e) => setPage("concept", "eyebrow", e.target.value)} />
                <Input label="Titre" value={(concept.title as string) || ""} onChange={(e) => setPage("concept", "title", e.target.value)} />
                <Area label="Intro" value={(concept.intro as string) || ""} onChange={(v) => setPage("concept", "intro", v)} />
                <Field label="Photo de couverture (en-tête)">
                  {slotField("conceptHeader", "Couverture", "concept", 120)}
                </Field>

                <SectionToggle label="Section « Histoire »" on={concept.showStory !== false} onChange={(v) => setPage("concept", "showStory", v)} />
                <Input label="Eyebrow" value={(concept.s1Eyebrow as string) || ""} onChange={(e) => setPage("concept", "s1Eyebrow", e.target.value)} />
                <Input label="Titre" value={(concept.s1Title as string) || ""} onChange={(e) => setPage("concept", "s1Title", e.target.value)} />
                <Area label="Paragraphe 1" value={(concept.s1p1 as string) || ""} onChange={(v) => setPage("concept", "s1p1", v)} />
                <Area label="Paragraphe 2" value={(concept.s1p2 as string) || ""} onChange={(v) => setPage("concept", "s1p2", v)} />
                <Field label={`Photo (${(CUISINE_META[config.cuisine].slotLabels.conceptPate ?? "Pâte / four").toLowerCase()})`}>
                  {slotField("conceptPate", CUISINE_META[config.cuisine].slotLabels.conceptPate ?? "Pâte / four", "concept")}
                </Field>

                <SectionToggle label="Section « Étapes »" on={concept.showSteps !== false} onChange={(v) => setPage("concept", "showSteps", v)} />
                <Input label="Eyebrow" value={(concept.stepsEyebrow as string) || ""} onChange={(e) => setPage("concept", "stepsEyebrow", e.target.value)} />
                <Input label="Titre" value={(concept.stepsTitle as string) || ""} onChange={(e) => setPage("concept", "stepsTitle", e.target.value)} />
                <StepsEditor steps={(concept.steps as Step[]) || []} onChange={(s) => setPage("concept", "steps", s)} />

                <SectionToggle label="Section « Marché »" on={concept.showMarche !== false} onChange={(v) => setPage("concept", "showMarche", v)} />
                <Input label="Eyebrow" value={(concept.s2Eyebrow as string) || ""} onChange={(e) => setPage("concept", "s2Eyebrow", e.target.value)} />
                <Input label="Titre" value={(concept.s2Title as string) || ""} onChange={(e) => setPage("concept", "s2Title", e.target.value)} />
                <Area label="Texte" value={(concept.s2p as string) || ""} onChange={(v) => setPage("concept", "s2p", v)} />
                <Input label="Badges (séparés par des virgules)" value={(concept.s2Badges as string) ?? ""} onChange={(e) => setPage("concept", "s2Badges", e.target.value)} />
                <Field label="Photo (marché)">
                  {slotField("conceptMarche", CUISINE_META[config.cuisine].slotLabels.conceptMarche ?? "Marché", "concept")}
                </Field>

                <SectionToggle label="Section « Appel à l'action »" on={concept.showCta !== false} onChange={(v) => setPage("concept", "showCta", v)} />
                <Input label="Titre CTA" value={(concept.ctaTitle as string) || ""} onChange={(e) => setPage("concept", "ctaTitle", e.target.value)} />
                <Area label="Texte CTA" value={(concept.ctaText as string) || ""} onChange={(v) => setPage("concept", "ctaText", v)} rows={2} />
              </>
            )}

            {section === "equipe" && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 14px", borderRadius: "var(--radius-sm)", background: equipe.enabled !== false ? "var(--basil-50)" : "var(--cream-200)", border: "1px solid var(--border-hair)" }}>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 700, color: "var(--ink-900)" }}>{equipe.enabled !== false ? "Page activée" : "Page désactivée"}</div>
                  <Switch checked={equipe.enabled !== false} onChange={(v) => setPage("equipe", "enabled", v)} />
                </div>
                <Eyebrow>En-tête</Eyebrow>
                <Input label="Eyebrow" value={(equipe.eyebrow as string) || ""} onChange={(e) => setPage("equipe", "eyebrow", e.target.value)} />
                <Input label="Titre" value={(equipe.title as string) || ""} onChange={(e) => setPage("equipe", "title", e.target.value)} />
                <Area label="Intro" value={(equipe.intro as string) || ""} onChange={(v) => setPage("equipe", "intro", v)} />
                <Field label="Photo de couverture (en-tête)">
                  {slotField("equipeHeader", "Couverture", "equipe", 120)}
                </Field>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <Eyebrow>L&apos;équipe · {team.length}</Eyebrow>
                  <Button variant="primary" size="sm" iconLeft={<Plus size={15} />} onClick={addMember}>
                    Ajouter
                  </Button>
                </div>
                <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>L&apos;équipe est enregistrée immédiatement.</p>
                {team.map((m) => (
                  <TeamRow key={m.id} member={m} onPhoto={onTeamPhoto} onSave={saveMember} onRemove={removeMember} />
                ))}

                <SectionToggle label="Section « Recrutement »" on={equipe.showRecruit !== false} onChange={(v) => setPage("equipe", "showRecruit", v)} />
                <Input label="Eyebrow" value={(equipe.recruitEyebrow as string) || ""} onChange={(e) => setPage("equipe", "recruitEyebrow", e.target.value)} />
                <Input label="Titre" value={(equipe.recruitTitle as string) || ""} onChange={(e) => setPage("equipe", "recruitTitle", e.target.value)} />
                <Area label="Texte" value={(equipe.recruitText as string) || ""} onChange={(v) => setPage("equipe", "recruitText", v)} />
                <Field label="Photo de groupe">
                  {slotField("teamGroup", "Équipe", "equipe")}
                </Field>
              </>
            )}

            {section === "actualites" && (
              <>
                <Eyebrow>En-tête</Eyebrow>
                <Input label="Eyebrow" value={(actualites.eyebrow as string) || ""} onChange={(e) => setPage("actualites", "eyebrow", e.target.value)} />
                <Input label="Titre" value={(actualites.title as string) || ""} onChange={(e) => setPage("actualites", "title", e.target.value)} />
                <Area label="Intro" value={(actualites.intro as string) || ""} onChange={(v) => setPage("actualites", "intro", v)} />
                <Field label="Couverture">
                  {slotField("actualitesHeader", "Couverture", "actualites", 120)}
                </Field>
                <div style={{ background: "var(--cream-200)", borderRadius: "var(--radius-sm)", padding: "12px 14px", fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.5, color: "var(--text-body)" }}>
                  Les actus elles-mêmes se gèrent dans <strong>Actualités</strong> (menu de gauche) ; la liaison Instagram dans <strong>Réglages → Instagram</strong>. La page n&apos;apparaît sur ton site que lorsqu&apos;au moins une actu est publiée.
                </div>
              </>
            )}

            {section === "infos" && (
              <>
                <Eyebrow>En-tête</Eyebrow>
                <Input label="Eyebrow" value={(infos.eyebrow as string) || ""} onChange={(e) => setPage("infos", "eyebrow", e.target.value)} />
                <Input label="Titre" value={(infos.title as string) || ""} onChange={(e) => setPage("infos", "title", e.target.value)} />
                <Area label="Intro" value={(infos.intro as string) || ""} onChange={(v) => setPage("infos", "intro", v)} />
                <Field label="Photo de couverture (en-tête)">
                  {slotField("infosHeader", "Couverture", "infos", 120)}
                </Field>
                <Input label="Titre CTA" value={(infos.ctaTitle as string) || ""} onChange={(e) => setPage("infos", "ctaTitle", e.target.value)} />
                <Area label="Texte CTA" value={(infos.ctaText as string) || ""} onChange={(v) => setPage("infos", "ctaText", v)} rows={2} />
                <div style={{ background: "var(--cream-200)", borderRadius: "var(--radius-sm)", padding: "12px 14px", fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.5, color: "var(--text-body)" }}>
                  Adresse, téléphone et horaires se règlent dans <strong>Réglages</strong>. La carte de la page suit automatiquement l&apos;adresse du jour (et les localisations ponctuelles).
                </div>
              </>
            )}
          </div>
        </Card>

        <Card padding="none" className="forn-desktop-only forn-unstick" style={{ overflow: "hidden", position: "sticky", top: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid var(--border-hair)", background: "var(--cream-50)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
              <Eye size={16} /> Aperçu — {SECTIONS.find((s) => s.id === section)?.label}
            </span>
            <a href={previewSrc} target="_blank" rel="noopener" style={{ textDecoration: "none" }}>
              <IconButton variant="soft" label="Ouvrir" size="sm">
                <ExternalLink size={15} />
              </IconButton>
            </a>
          </div>
          <div style={{ background: "var(--cream-200)", height: 600, overflow: "hidden" }}>
            {/* Rendu conditionnel : une iframe masquée en CSS chargerait quand même la vitrine sur mobile. */}
            {!isMobile && <iframe key={`${section}-${config.slug}-${previewNonce}`} src={previewSrc} title="Aperçu vitrine" style={{ border: "none", width: "100%", height: "100%", background: "#fff" }} />}
          </div>
        </Card>
      </div>
      </>
      )}
    </div>
  );
}

function TeamRow({ member, onPhoto, onSave, onRemove }: { member: TeamMember; onPhoto: (id: string, url: string | null) => void; onSave: (m: TeamMember) => void; onRemove: (id: string) => void }) {
  const [m, setM] = React.useState(member);
  React.useEffect(() => setM(member), [member]);
  const dirty = m.name !== member.name || m.role !== member.role || m.bio !== member.bio;
  return (
    <div style={{ border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 12 }}>
        <div style={{ width: 80, flex: "none" }}>
          <PhotoUploader label="Photo" value={member.photo_url} folder="team" onChange={(url) => onPhoto(member.id, url)} h={80} />
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
          <Input label="Nom" value={m.name} onChange={(e) => setM((p) => ({ ...p, name: e.target.value }))} />
          <Input label="Rôle" value={m.role} onChange={(e) => setM((p) => ({ ...p, role: e.target.value }))} />
        </div>
      </div>
      <Field label="Bio">
        <textarea style={areaStyle} rows={2} value={m.bio} onChange={(e) => setM((p) => ({ ...p, bio: e.target.value }))} />
      </Field>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <button onClick={() => onRemove(member.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", fontFamily: "var(--font-text)", fontSize: 12.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}>
          <Trash2 size={14} /> Retirer
        </button>
        {dirty && (
          <Button size="sm" variant="primary" onClick={() => onSave(m)}>
            Enregistrer
          </Button>
        )}
      </div>
    </div>
  );
}
