"use client";
/**
 * Éditeur du thème sur-mesure d'une vitrine (colonne pizzeria.site_theme).
 * C'est l'outil de LIVRAISON de la prestation : le JSON dessiné pour le client
 * s'écrit ici, jamais en SQL direct sur la base de prod.
 *
 * Le serveur ré-enregistre la forme normalisée (parseSiteTheme) : ce qui part
 * ici et ce que la vitrine rend ne peuvent pas diverger.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Button, Textarea } from "../../ui";
import { Modal } from "../../Modal";
import { setSiteTheme } from "@/lib/forneria/actions/sites";
import { SECTION_VARIANTS, type SiteTheme } from "@/lib/forneria/site-theme";
import type { PlatformSiteRow } from "@/lib/forneria/sites";

const EXEMPLE = `{
  "font": "editoriale",
  "sections": { "hero": "plein-ecran", "menu": "liste" },
  "tokens": {
    "--cream-100": "#141210",
    "--surface-card": "#1c1917",
    "--ink-900": "#f5efe4",
    "--card-border": "1px solid rgba(255,255,255,0.10)"
  },
  "css": ".fr-upsell-card { border-radius: 0 !important; }"
}`;

export function SiteThemeModal({ site, onClose }: { site: PlatformSiteRow; onClose: () => void }) {
  const router = useRouter();
  const [json, setJson] = React.useState(() => stringify(site.siteTheme));
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const save = async () => {
    setPending(true);
    setError(null);
    const res = await setSiteTheme(site.id, json);
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(`Thème appliqué à ${site.name}.`);
    onClose();
    router.refresh();
  };

  return (
    <Modal
      title={`Thème sur-mesure — ${site.name}`}
      onClose={onClose}
      width={640}
      admin
      fitViewport
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <Button variant="ghost" onClick={() => setJson("{}")} disabled={pending}>
            Revenir à la vitrine standard
          </Button>
          <div style={{ display: "flex", gap: 10 }}>
            <a href={`/${site.slug}`} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
              <Button variant="ghost">Voir la vitrine</Button>
            </a>
            <Button variant="primary" onClick={save} loading={pending} disabled={pending}>
              Appliquer
            </Button>
          </div>
        </div>
      }
    >
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.6, color: "var(--text-body)" }}>
          <code>{"{}"}</code> = vitrine standard. Les <code>tokens</code> sont des variables CSS (voir le bloc « VITRINE »
          de <code>globals.css</code>) ; le <code>css</code> est confiné à la vitrine, et comme tout y est en style inline,
          il lui faut souvent <code>!important</code>.
        </p>
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
          Variantes disponibles —{" "}
          {Object.entries(SECTION_VARIANTS)
            .map(([zone, list]) => `${zone} : ${list.join(" · ")}`)
            .join("   |   ")}
        </p>
        <Textarea
          rows={18}
          value={json}
          spellCheck={false}
          onChange={(e) => setJson(e.target.value)}
          style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, lineHeight: 1.55 }}
        />
        {error && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>}
        <details>
          <summary style={{ cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-link)" }}>
            Voir un exemple complet
          </summary>
          <pre style={{ margin: "8px 0 0", padding: 12, borderRadius: "var(--radius-sm)", background: "var(--cream-100)", overflowX: "auto", fontSize: 12, lineHeight: 1.5 }}>
            {EXEMPLE}
          </pre>
        </details>
      </div>
    </Modal>
  );
}

function stringify(theme: SiteTheme): string {
  return Object.keys(theme).length === 0 ? "{}" : JSON.stringify(theme, null, 2);
}
