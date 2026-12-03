"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ChevronDown, ChevronUp, Crop, ImageIcon, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, IconButton, Input } from "../ui";
import { Modal } from "../Modal";
import { ImageFocusEditor } from "./ImageFocusEditor";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { fileToCompressedDataUrl, isSvgFile } from "@/lib/forneria/upload";
import {
  addPlatformSupplement,
  regeneratePlatformSupplementStyle,
  removePlatformSupplement,
  renamePlatformSupplement,
  reorderPlatformSupplements,
  setPlatformSupplementFocus,
  setPlatformSupplementPhoto,
} from "@/lib/forneria/actions/platform-supplements";
import { AI_IMAGE_STYLES, aiImageStyleLabel } from "@/lib/forneria/ai-image-styles";
import { pickSupplementVisual, type PlatformSupplement } from "@/lib/forneria/platform-supplements";

/**
 * Gestion admin du catalogue plateforme de suppléments : ajout (nom + photo →
 * génération IA des deux styles, 2 appels OpenAI une fois pour toute la
 * plateforme), renommage, changement de photo (relance les deux styles),
 * cadrage de la photo brute, régénération d'un style, réordonnancement et
 * suppression. Realtime souscrit uniquement pendant que le modal est ouvert,
 * comme la bibliothèque de boissons.
 */
export function SupplementCatalogModal({ supplements, onClose }: { supplements: PlatformSupplement[]; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [confirmId, setConfirmId] = React.useState<string | null>(null);
  const [framingId, setFramingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const addFileRef = React.useRef<HTMLInputElement>(null);
  const photoFileRef = React.useRef<HTMLInputElement>(null);
  const photoTargetRef = React.useRef<string | null>(null);

  // Le handler Realtime résout le nom du supplément depuis la liste courante
  // sans re-souscrire à chaque rafraîchissement (pattern DrinkLibraryModal).
  const supplementsRef = React.useRef(supplements);
  supplementsRef.current = supplements;

  React.useEffect(() => {
    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel("platform-supplement-images")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "platform_supplement_image" },
        (payload) => {
          const next = payload.new as { status?: string; supplement_id?: string; style?: string } | null;
          const prev = payload.old as { status?: string } | null;
          if (!next?.status || next.status === prev?.status) {
            router.refresh();
            return;
          }
          const sup = supplementsRef.current.find((s) => s.id === next.supplement_id);
          const label = aiImageStyleLabel(next.style || "", "supplement");
          if (next.status === "done") {
            toast.success(`✨ Image « ${label} » de « ${sup?.name ?? "le supplément"} » prête.`);
          } else if (next.status === "failed") {
            toast.error(`Échec de la génération « ${label} » pour « ${sup?.name ?? "le supplément"} ».`);
          }
          router.refresh();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [router]);

  const readFile = (e: React.ChangeEvent<HTMLInputElement>): File | null => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return null;
    if (isSvgFile(f)) {
      toast.error("Le SVG n'est pas accepté — utilise un PNG ou un JPEG.");
      return null;
    }
    return f;
  };

  const add = async () => {
    if (!name.trim() || !file) return;
    setAdding(true);
    setError(null);
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1024);
      const res = await addPlatformSupplement(name, dataUrl);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setName("");
      setFile(null);
      toast.success("Supplément ajouté au catalogue.");
      router.refresh();
    } catch {
      setError("L'envoi de la photo a échoué.");
    } finally {
      setAdding(false);
    }
  };

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusyKey(key);
    setError(null);
    const res = await fn();
    setBusyKey(null);
    if (!res.ok) setError(res.error ?? "Une erreur est survenue.");
    else router.refresh();
    return res.ok;
  };

  const rename = (id: string, value: string) => {
    const current = supplements.find((s) => s.id === id);
    if (!current || current.name === value.trim() || !value.trim()) return;
    void run(`rename-${id}`, () => renamePlatformSupplement(id, value));
  };

  const changePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = readFile(e);
    const id = photoTargetRef.current;
    if (!f || !id) return;
    const dataUrl = await fileToCompressedDataUrl(f, 1024);
    await run(`photo-${id}`, () => setPlatformSupplementPhoto(id, dataUrl));
  };

  const move = (id: string, dir: -1 | 1) => {
    const ids = supplements.map((s) => s.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run(`move-${id}`, () => reorderPlatformSupplements(ids));
  };

  const remove = async (id: string) => {
    const ok = await run(`remove-${id}`, () => removePlatformSupplement(id));
    if (ok) setConfirmId(null);
  };

  const muted: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" };

  return (
    <Modal title="Catalogue de suppléments" onClose={onClose} width={680} admin>
      <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
        <p style={{ margin: 0, ...muted }}>
          Les suppléments courants (burrata, œuf, mozzarella…) illustrés une fois pour toutes les pizzerias : ajouter
          une photo lance la génération IA des deux styles (2 appels facturés), chacune les reprend ensuite depuis sa
          fiche article et complète prix et ciblage. L&apos;image apparaît dans le sélecteur de suppléments du panier.
        </p>

        <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 200px" }}>
            <Input label="Nom du supplément" placeholder="Burrata" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button variant="outline" onClick={() => addFileRef.current?.click()} disabled={adding}>
            {file ? file.name.slice(0, 24) : "Photo"}
          </Button>
          <Button variant="primary" iconLeft={<Plus size={15} />} onClick={add} disabled={!name.trim() || !file} loading={adding}>
            Ajouter
          </Button>
          <input ref={addFileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(readFile(e))} style={{ display: "none" }} />
        </div>

        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>{error}</span>}

        {!supplements.length && <p style={{ margin: 0, ...muted }}>Aucun supplément pour le moment.</p>}

        <div style={{ display: "flex", flexDirection: "column" }}>
          {supplements.map((s, i) => (
            <div key={s.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", borderTop: "1px solid var(--border-hair)", padding: "12px 0" }}>
              <span
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: "var(--radius-sm)",
                  flex: "none",
                  border: "1px solid var(--border-hair)",
                  background: `url(${pickSupplementVisual(s, "top-down")?.url ?? s.imageUrl}) center/cover no-repeat`,
                }}
              />
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                <Input defaultValue={s.name} onBlur={(e) => rename(s.id, e.target.value)} />
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  {AI_IMAGE_STYLES.map((st) => {
                    const v = s.images.find((x) => x.style === st.id);
                    const inFlight = v?.status === "pending" || v?.status === "processing";
                    return (
                      <span key={st.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--ink-800)", fontWeight: 600 }}>
                          {aiImageStyleLabel(st.id, "supplement")}
                        </span>
                        {inFlight && <Sparkles size={13} className="forn-spin" style={{ color: "var(--tomato-600)" }} />}
                        {v?.status === "done" && <Badge tone="basil">prête</Badge>}
                        {v?.status === "failed" && <Badge tone="tomato">échec</Badge>}
                        {!v && <Badge tone="neutral">absente</Badge>}
                        {s.hasSource && !inFlight && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label={`Régénérer « ${aiImageStyleLabel(st.id, "supplement")} » (appel facturé)`}
                            onClick={() => void run(`regen-${s.id}-${st.id}`, () => regeneratePlatformSupplementStyle(s.id, st.id))}
                            disabled={busyKey === `regen-${s.id}-${st.id}`}
                          >
                            <RefreshCw size={13} />
                          </IconButton>
                        )}
                      </span>
                    );
                  })}
                  {!s.hasSource && (
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>
                      Pas de photo source — change la photo pour lancer la génération IA.
                    </span>
                  )}
                </div>
                {s.images.find((v) => v.status === "failed")?.error && (
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--tomato-600)" }}>
                    {s.images.find((v) => v.status === "failed")?.error}
                  </span>
                )}
                {framingId === s.id && (
                  <ImageFocusEditor
                    imageUrl={s.imageUrl}
                    x={s.focusX}
                    y={s.focusY}
                    onChange={(x, y) => void run(`focus-${s.id}`, () => setPlatformSupplementFocus(s.id, x, y))}
                  />
                )}
                {confirmId === s.id && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--ink-800)" }}>
                      Retirer du catalogue ? Les pizzerias qui l&apos;utilisent gardent leur image.
                    </span>
                    <Button variant="primary" size="sm" onClick={() => void remove(s.id)} loading={busyKey === `remove-${s.id}`}>
                      Retirer
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setConfirmId(null)}>
                      Annuler
                    </Button>
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 2, flex: "none" }}>
                <IconButton
                  variant="ghost"
                  size="sm"
                  label="Changer la photo"
                  onClick={() => {
                    photoTargetRef.current = s.id;
                    photoFileRef.current?.click();
                  }}
                  disabled={busyKey === `photo-${s.id}`}
                >
                  <ImageIcon size={15} />
                </IconButton>
                <IconButton
                  variant="ghost"
                  size="sm"
                  label="Cadrage"
                  onClick={() => setFramingId((v) => (v === s.id ? null : s.id))}
                >
                  <Crop size={15} />
                </IconButton>
                <IconButton variant="ghost" size="sm" label="Monter" onClick={() => move(s.id, -1)} disabled={i === 0}>
                  <ChevronUp size={15} />
                </IconButton>
                <IconButton variant="ghost" size="sm" label="Descendre" onClick={() => move(s.id, 1)} disabled={i === supplements.length - 1}>
                  <ChevronDown size={15} />
                </IconButton>
                <IconButton variant="ghost" size="sm" label="Retirer" onClick={() => setConfirmId(s.id)}>
                  <Trash2 size={15} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
        <input ref={photoFileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={changePhoto} style={{ display: "none" }} />
      </div>
    </Modal>
  );
}
