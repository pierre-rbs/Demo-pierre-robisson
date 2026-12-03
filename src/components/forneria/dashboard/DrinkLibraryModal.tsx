"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ChevronDown, ChevronUp, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, IconButton, Input } from "../ui";
import { Modal } from "../Modal";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { fileToCompressedDataUrl, isSvgFile } from "@/lib/forneria/upload";
import {
  addPlatformDrink,
  regeneratePlatformDrinkStyle,
  removePlatformDrink,
  renamePlatformDrink,
  reorderPlatformDrinks,
} from "@/lib/forneria/actions/platform-drinks";
import { AI_IMAGE_STYLES, aiImageStyleLabel } from "@/lib/forneria/ai-image-styles";
import { pickDrinkVariant, type PlatformDrink } from "@/lib/forneria/platform-drinks";

/**
 * Gestion admin de la bibliothèque plateforme de boissons : ajout (photo
 * produit → génération IA des deux styles, 2 appels OpenAI), renommage,
 * réordonnancement, régénération d'un style et suppression. Realtime souscrit
 * uniquement pendant que le modal est ouvert (table plateforme sans filtre —
 * lecture publique) : toast sur transition done/failed + refresh.
 */
export function DrinkLibraryModal({ drinks, onClose }: { drinks: PlatformDrink[]; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [confirmId, setConfirmId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  // Le handler Realtime résout le nom de la boisson depuis la liste courante
  // sans re-souscrire à chaque rafraîchissement (pattern menuRef de MenuClient).
  const drinksRef = React.useRef(drinks);
  drinksRef.current = drinks;

  React.useEffect(() => {
    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel("platform-drink-images")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "platform_drink_image" },
        (payload) => {
          const next = payload.new as { status?: string; drink_id?: string; style?: string; error?: string | null } | null;
          const prev = payload.old as { status?: string } | null;
          if (!next?.status || next.status === prev?.status) {
            router.refresh();
            return;
          }
          const drink = drinksRef.current.find((d) => d.id === next.drink_id);
          const label = aiImageStyleLabel(next.style || "", "boisson");
          if (next.status === "done") {
            toast.success(`✨ Image « ${label} » de « ${drink?.name ?? "la boisson"} » prête.`);
          } else if (next.status === "failed") {
            toast.error(`Échec de la génération « ${label} » pour « ${drink?.name ?? "la boisson"} ».`);
          }
          router.refresh();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [router]);

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (isSvgFile(f)) {
      toast.error("Le SVG n'est pas accepté — utilise un PNG ou un JPEG.");
      return;
    }
    setFile(f);
  };

  const add = async () => {
    if (!name.trim() || !file) return;
    setAdding(true);
    setError(null);
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1536);
      const res = await addPlatformDrink(name, dataUrl);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setName("");
      setFile(null);
      toast.success("Boisson ajoutée — génération lancée pour les deux styles.");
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
    const current = drinks.find((d) => d.id === id);
    if (!current || current.name === value.trim() || !value.trim()) return;
    void run(`rename-${id}`, () => renamePlatformDrink(id, value));
  };

  const move = (id: string, dir: -1 | 1) => {
    const ids = drinks.map((d) => d.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run(`move-${id}`, () => reorderPlatformDrinks(ids));
  };

  const remove = async (id: string) => {
    const ok = await run(`remove-${id}`, () => removePlatformDrink(id));
    if (ok) setConfirmId(null);
  };

  const muted: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" };

  return (
    <Modal title="Bibliothèque de boissons" onClose={onClose} width={720} admin>
      <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
        <p style={{ margin: 0, ...muted }}>
          Les boissons de marque générées UNE fois pour toutes les pizzerias : chacune les applique depuis sa fiche
          article, sans nouvel appel OpenAI. Ajouter une boisson lance la génération des deux styles (2 appels facturés).
        </p>

        {/* Ajout : nom + photo produit → génération des deux styles. */}
        <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 200px" }}>
            <Input label="Nom du produit" placeholder="Coca-Cola 33 cl" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={adding}>
            {file ? file.name.slice(0, 24) : "Photo produit"}
          </Button>
          <Button variant="primary" iconLeft={<Sparkles size={15} />} onClick={add} disabled={!name.trim() || !file} loading={adding}>
            Ajouter
          </Button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickFile} style={{ display: "none" }} />
        </div>

        {error && <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--tomato-600)" }}>{error}</span>}

        {!drinks.length && <p style={{ margin: 0, ...muted }}>Aucune boisson pour le moment.</p>}

        <div style={{ display: "flex", flexDirection: "column" }}>
          {drinks.map((d, i) => {
            const thumb = pickDrinkVariant(d, "top-down");
            return (
              <div key={d.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", borderTop: "1px solid var(--border-hair)", padding: "12px 0" }}>
                <span
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: "var(--radius-sm)",
                    flex: "none",
                    border: "1px solid var(--border-hair)",
                    background: thumb?.url
                      ? `center/cover url(${thumb.url})`
                      : "radial-gradient(circle at 38% 32%, var(--amber-400), var(--tomato-600))",
                  }}
                />
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                  <Input defaultValue={d.name} onBlur={(e) => rename(d.id, e.target.value)} />
                  <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                    {AI_IMAGE_STYLES.map((s) => {
                      const v = d.images.find((x) => x.style === s.id);
                      const inFlight = v?.status === "pending" || v?.status === "processing";
                      return (
                        <span key={s.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--ink-800)", fontWeight: 600 }}>
                            {aiImageStyleLabel(s.id, "boisson")}
                          </span>
                          {inFlight && <Sparkles size={13} className="forn-spin" style={{ color: "var(--tomato-600)" }} />}
                          {v?.status === "done" && <Badge tone="basil">prête</Badge>}
                          {v?.status === "failed" && <Badge tone="tomato">échec</Badge>}
                          {!v && <Badge tone="neutral">absente</Badge>}
                          {d.hasSource && !inFlight && (
                            <IconButton
                              variant="ghost"
                              size="sm"
                              label={`Régénérer « ${aiImageStyleLabel(s.id, "boisson")} » (appel facturé)`}
                              onClick={() => void run(`regen-${d.id}-${s.id}`, () => regeneratePlatformDrinkStyle(d.id, s.id))}
                              disabled={busyKey === `regen-${d.id}-${s.id}`}
                            >
                              <RefreshCw size={13} />
                            </IconButton>
                          )}
                        </span>
                      );
                    })}
                    {!d.hasSource && (
                      <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>
                        Promue sans photo d&apos;origine — régénération indisponible.
                      </span>
                    )}
                  </div>
                  {d.images.find((v) => v.status === "failed")?.error && (
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--tomato-600)" }}>
                      {d.images.find((v) => v.status === "failed")?.error}
                    </span>
                  )}
                  {confirmId === d.id && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--ink-800)" }}>
                        Retirer de la bibliothèque ? Les pizzerias qui l&apos;affichent gardent leur image.
                      </span>
                      <Button variant="primary" size="sm" onClick={() => void remove(d.id)} loading={busyKey === `remove-${d.id}`}>
                        Retirer
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setConfirmId(null)}>
                        Annuler
                      </Button>
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 2, flex: "none" }}>
                  <IconButton variant="ghost" size="sm" label="Monter" onClick={() => move(d.id, -1)} disabled={i === 0}>
                    <ChevronUp size={15} />
                  </IconButton>
                  <IconButton variant="ghost" size="sm" label="Descendre" onClick={() => move(d.id, 1)} disabled={i === drinks.length - 1}>
                    <ChevronDown size={15} />
                  </IconButton>
                  <IconButton variant="ghost" size="sm" label="Retirer" onClick={() => setConfirmId(d.id)}>
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
