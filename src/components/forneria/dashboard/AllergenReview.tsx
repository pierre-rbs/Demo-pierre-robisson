"use client";
/**
 * Allergènes (règlement INCO) côté dashboard : les chips des 14 allergènes
 * (fiche article et relecture), le bandeau « N articles attendent la
 * confirmation » de la carte, la modale de relecture qui confirme article
 * par article sans ouvrir chaque fiche, et l'avertissement des réglages sur
 * ce qui manque encore à l'information du consommateur.
 *
 * La vitrine n'affiche les allergènes d'un article qu'une fois relus : tout
 * ici sert à rendre cette relecture rapide, jamais à la contourner.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Check, TriangleAlert } from "lucide-react";
import { Button, Tag } from "../ui";
import { Modal } from "../Modal";
import { ALLERGENS, detectItemAllergens, normalizeAllergens, type AllergenKey } from "@/lib/forneria/allergens";
import { confirmMenuItemAllergens } from "@/lib/forneria/actions/menu";
import { adminMenuTypes, type Cuisine } from "@/lib/forneria/cuisines";
import type { MenuItem } from "@/lib/forneria/types";

/** Les 14 allergènes en pastilles à cocher, dans l'ordre de l'annexe II. */
export function AllergenChips({ value, onChange }: { value: readonly AllergenKey[]; onChange: (next: AllergenKey[]) => void }) {
  const on = new Set(value);
  return (
    <div role="group" aria-label="Allergènes" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {ALLERGENS.map((a) => {
        const selected = on.has(a.key);
        return (
          <Tag
            key={a.key}
            selected={selected}
            title={a.label}
            style={{ fontSize: 12.5, padding: "6px 11px" }}
            onClick={() => onChange(normalizeAllergens(selected ? value.filter((k) => k !== a.key) : [...value, a.key]))}
          >
            {a.short}
          </Tag>
        );
      })}
    </div>
  );
}

const noticeStyle: React.CSSProperties = {
  display: "flex",
  gap: 10,
  alignItems: "flex-start",
  padding: "12px 14px",
  marginBottom: 16,
  borderRadius: "var(--radius-sm)",
  background: "var(--amber-100)",
  border: "1px solid var(--amber-400)",
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  lineHeight: 1.5,
  color: "var(--ink-900)",
};

/** Bandeau de la carte : le backlog des articles jamais relus. */
export function AllergenReviewBanner({ count, onOpen }: { count: number; onOpen: () => void }) {
  if (count <= 0) return null;
  return (
    <div role="status" style={noticeStyle}>
      <TriangleAlert size={17} style={{ flex: "none", marginTop: 1, color: "var(--amber-500)" }} />
      <div style={{ flex: 1 }}>
        <strong>
          {count === 1 ? "1 article attend la confirmation de ses allergènes." : `${count} articles attendent la confirmation de leurs allergènes.`}
        </strong>{" "}
        Ta vitrine ne les affiche qu&apos;une fois relus — c&apos;est ce que la loi demande à une carte en ligne, et ce que ta page Facebook ne fait pas.
        <div style={{ marginTop: 8 }}>
          <Button variant="outline" size="sm" onClick={onOpen}>
            Vérifier maintenant
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Avertissement des réglages : ce qui manque encore à l'information du consommateur. */
export function ConsumerInfoNotice({ gaps, action }: { gaps: string[]; action?: React.ReactNode }) {
  if (!gaps.length) return null;
  return (
    <div role="status" style={noticeStyle}>
      <TriangleAlert size={17} style={{ flex: "none", marginTop: 1, color: "var(--amber-500)" }} />
      <div>
        <strong>Il manque : {gaps.join(", ")}.</strong> Ta vitrine n&apos;affiche que ce que tu as confirmé — le reste, tes clients ne le voient pas encore.
        {action && <div style={{ marginTop: 8 }}>{action}</div>}
      </div>
    </div>
  );
}

/**
 * Relecture en série : chaque article jamais relu, avec la détection
 * pré-cochée, un bouton « Confirmer » par ligne. Le nom ouvre la fiche
 * complète pour qui veut aussi corriger les ingrédients.
 */
export function AllergenReviewModal({
  items,
  cuisine = "pizzeria",
  onClose,
  onEdit,
}: {
  items: MenuItem[];
  cuisine?: Cuisine;
  onClose: () => void;
  onEdit: (item: MenuItem) => void;
}) {
  const router = useRouter();
  const [lists, setLists] = React.useState<Record<string, AllergenKey[]>>(() =>
    Object.fromEntries(items.map((m) => [m.id, m.allergens?.length ? normalizeAllergens(m.allergens) : detectItemAllergens(m, cuisine)])),
  );
  const [done, setDone] = React.useState<Set<string>>(() => new Set());
  const [busy, setBusy] = React.useState<string | null>(null);

  const types = adminMenuTypes(cuisine);
  const rank = new Map(types.map((t, i) => [t.value as string, i]));
  const labelOf = (t: string) => types.find((x) => x.value === t)?.label ?? t;
  const remaining = items
    .filter((m) => !done.has(m.id))
    .sort((a, b) => (rank.get(a.type) ?? 99) - (rank.get(b.type) ?? 99) || (a.position ?? 0) - (b.position ?? 0));

  const confirm = async (m: MenuItem) => {
    setBusy(m.id);
    const res = await confirmMenuItemAllergens(m.id, lists[m.id] ?? []);
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const next = new Set(done);
    next.add(m.id);
    setDone(next);
    router.refresh();
    if (next.size >= items.length) {
      toast.success("Tout est confirmé — ta vitrine affiche maintenant les allergènes.");
      onClose();
      return;
    }
    toast.success(`Allergènes de « ${m.name} » confirmés.`);
  };

  return (
    <Modal title={`Allergènes à confirmer (${remaining.length})`} onClose={onClose} width={640} fitViewport>
      <div style={{ padding: "18px 22px 22px", display: "flex", flexDirection: "column" }}>
        <p style={{ margin: "0 0 6px", fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.5, color: "var(--text-muted)" }}>
          Coche ce qui manque, décoche ce qui est en trop, confirme : ta vitrine affiche la liste dès que tu l&apos;as relue.
        </p>
        {remaining.length === 0 && (
          <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--ink-800)" }}>Tout est relu.</p>
        )}
        {remaining.map((m) => (
          <div key={m.id} style={{ borderTop: "1px solid var(--border-hair)", padding: "16px 0", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => onEdit(m)}
                title="Ouvrir la fiche"
                style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "var(--font-display)", fontWeight: 600, textTransform: "uppercase", fontSize: 16, color: "var(--ink-900)" }}
              >
                {m.name}
              </button>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>· {labelOf(m.type)}</span>
            </div>
            {m.ingredients && (
              <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.5, color: "var(--text-muted)" }}>{m.ingredients}</div>
            )}
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 320px", minWidth: 0 }}>
                <AllergenChips value={lists[m.id] ?? []} onChange={(next) => setLists((l) => ({ ...l, [m.id]: next }))} />
              </div>
              <Button variant="primary" size="sm" iconLeft={<Check size={14} />} disabled={busy === m.id} onClick={() => confirm(m)}>
                {busy === m.id ? "…" : "Confirmer"}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
