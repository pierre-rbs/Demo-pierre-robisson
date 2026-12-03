"use client";
/**
 * Forneria — le raccourci « Ruptures » de la page du standard.
 *
 * Un article vient à manquer en plein service : on le coupe ici, sans ouvrir
 * la carte, avec le même interrupteur Dispo/Épuisé que « Ma carte »
 * (toggleMenuItem). Le standard cesse de le proposer à l'appel suivant, la
 * vitrine à la requête suivante. Deux tailles : la liste complète (mise en
 * route) ou les chips des épuisés + un bouton (page en service).
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { PackageX, X } from "lucide-react";
import { Badge, Button, Card, Input, Switch } from "../ui";
import { Modal } from "../Modal";
import { toggleMenuItem } from "@/lib/forneria/actions/menu";
import { menuTypes, typeLabel } from "@/lib/forneria/cuisines";
import { isSpecialVisible } from "@/lib/forneria/menu-special";
import type { MenuItem, PizzeriaConfig } from "@/lib/forneria/types";

const title: React.CSSProperties = { margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 18, color: "var(--ink-900)" };
const muted: React.CSSProperties = { margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.5 };

export function RupturesBlock({ config, menu, variant }: { config: PizzeriaConfig; menu: MenuItem[]; variant: "full" | "compact" }) {
  const router = useRouter();
  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({});
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState(false);

  // Le serveur a rattrapé l'optimisme : on oublie les surcharges devenues vraies.
  React.useEffect(() => {
    setOverrides((prev) => {
      const next: Record<string, boolean> = {};
      for (const [id, v] of Object.entries(prev)) {
        const m = menu.find((x) => x.id === id);
        if (m && (m.dispo !== false) !== v) next[id] = v;
      }
      return next;
    });
  }, [menu]);

  const dispoOf = (m: MenuItem) => overrides[m.id] ?? m.dispo !== false;
  const items = React.useMemo(() => {
    const now = new Date();
    const order = [...menuTypes(config.cuisine).map((t) => t.value), "supplement"];
    return menu
      .filter((m) => isSpecialVisible(m, now, config.timezone))
      .sort((a, b) => {
        const ta = order.indexOf(a.type);
        const tb = order.indexOf(b.type);
        if (ta !== tb) return (ta < 0 ? 99 : ta) - (tb < 0 ? 99 : tb);
        return (a.position ?? 0) - (b.position ?? 0);
      });
  }, [menu, config.cuisine, config.timezone]);
  const out = items.filter((m) => !dispoOf(m));
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((m) => m.name.toLowerCase().includes(q)) : items;

  const toggle = async (m: MenuItem) => {
    const next = !dispoOf(m);
    setOverrides((o) => ({ ...o, [m.id]: next }));
    const res = await toggleMenuItem(m.id, next);
    if (!res.ok) {
      setOverrides((o) => {
        const { [m.id]: _drop, ...rest } = o;
        return rest;
      });
      toast.error(res.error ?? "Impossible de modifier l'article.");
      return;
    }
    toast.success(next ? `${m.name} de retour à la carte.` : `${m.name} marqué épuisé.`);
    router.refresh();
  };

  const list = (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {items.length > 12 && <Input placeholder="Chercher un article…" value={query} onChange={(e) => setQuery(e.target.value)} containerStyle={{ marginBottom: 10 }} />}
      {shown.map((m) => {
        const dispo = dispoOf(m);
        return (
          <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 8px", borderTop: "1px solid var(--border-hair)", background: dispo ? "transparent" : "color-mix(in srgb, var(--amber-100) 55%, transparent)", borderRadius: dispo ? 0 : "var(--radius-sm)" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, fontWeight: 600, color: "var(--ink-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {m.name}
                {!dispo && (
                  <Badge tone="amber" style={{ marginLeft: 8 }}>
                    Épuisé
                  </Badge>
                )}
              </div>
              <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{typeLabel(m.type, config.cuisine)}</div>
            </div>
            <Switch checked={dispo} onChange={() => toggle(m)} label={dispo ? "Dispo" : "Épuisé"} />
          </div>
        );
      })}
      {!shown.length && <p style={muted}>Aucun article.</p>}
    </div>
  );

  if (variant === "full") {
    return (
      <Card padding="lg">
        <h3 style={title}>Ruptures</h3>
        <p style={{ ...muted, marginBottom: 12 }}>Un article vient à manquer ? Coupe-le ici : le standard arrête de le proposer dans la seconde, la vitrine aussi.</p>
        {list}
      </Card>
    );
  }

  return (
    <Card padding="md">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 700, color: "var(--ink-900)" }}>Ruptures :</span>
          {out.length === 0 && <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Tout est disponible.</span>}
          {out.map((m) => (
            <button key={m.id} onClick={() => toggle(m)} title="Remettre à la carte" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 10px", borderRadius: "var(--radius-pill)", border: "1px solid var(--amber-400)", background: "var(--amber-100)", color: "var(--amber-500)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
              {m.name} <X size={13} />
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" iconLeft={<PackageX size={15} />} onClick={() => setOpen(true)}>
          Marquer un article épuisé
        </Button>
      </div>
      {open && (
        <Modal title="Ruptures" onClose={() => setOpen(false)} width={560} fitViewport>
          {/* La modale laisse le padding à son contenu. */}
          <div style={{ padding: "18px 22px 22px" }}>
            <p style={{ ...muted, margin: "0 0 12px" }}>Coupe ce qui manque ce soir — le standard et la vitrine s&apos;y tiennent aussitôt.</p>
            {list}
          </div>
        </Modal>
      )}
    </Card>
  );
}
