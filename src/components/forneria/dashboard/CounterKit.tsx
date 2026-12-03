"use client";
/**
 * Mes pages > QR code — le kit comptoir : le chevalet à plier (logo + QR de la
 * vitrine), le QR code seul (PNG, SVG) et l'affiche A4. Rangé dans Mes pages
 * parce que le QR mène à la vitrine : c'est là que le pizzaiolo règle son site,
 * son logo et ses couleurs. Les Stats (Mise en place) renvoient ici.
 *
 * Les PDF sortent de /api/export-pdf (Chromium : quelques secondes au premier
 * appel) — d'où le téléchargement par fetch, avec un bouton qui patiente, au
 * lieu d'un lien qui laisserait croire que rien ne se passe.
 */
import * as React from "react";
import { Copy, Download, Eye, FileText, ImageIcon, Printer } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Card } from "../ui";
import type { PizzeriaConfig } from "@/lib/forneria/types";

/** Une face du chevalet : A5 paysage, 210 × 148,5 mm à 96 dpi. */
const FACE_W = 794;
const FACE_H = 561;

const muted: React.CSSProperties = { margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.55, color: "var(--text-muted)" };

function Block({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 16, borderTop: "1px solid var(--border-hair)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 15, fontWeight: 600, color: "var(--ink-900)" }}>
        <span style={{ display: "inline-flex", color: "var(--tomato-500)" }}>{icon}</span>
        {title}
      </div>
      {children}
    </div>
  );
}

export function CounterKit({ config, siteUrl, onEditLogo }: { config: PizzeriaConfig; siteUrl: string; onEditLogo: () => void }) {
  const [busy, setBusy] = React.useState<"chevalet" | "flyer" | null>(null);
  const previewRef = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(0.6);
  const qrBase = `/api/dashboard/qr?pizzeriaId=${config.id}`;

  // L'aperçu est la vraie face du chevalet (même HTML que le PDF), réduite à
  // la largeur de la colonne.
  React.useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / FACE_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const downloadPdf = async (variant: "chevalet" | "flyer") => {
    setBusy(variant);
    try {
      const res = await fetch(`/api/export-pdf?pizzeriaId=${config.id}&variant=${variant}`);
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `${variant === "chevalet" ? "chevalet" : "affiche"}-${config.slug}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Le PDF n'a pas pu être préparé, réessaie.");
    } finally {
      setBusy(null);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(siteUrl);
      toast.success("Lien copié");
    } catch {
      toast.error("Copie impossible — sélectionne le lien à la main.");
    }
  };

  const displayUrl = siteUrl.replace(/^https?:\/\//, "");

  return (
    <div className="forn-grid-collapse-lg" style={{ "--cols": "minmax(0,480px) minmax(0,1fr)", gap: 24, alignItems: "start" } as React.CSSProperties}>
      <Card padding="lg">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <p style={muted}>
            Tes clients scannent et arrivent sur ta vitrine, prêts à commander. Le QR suit tout ce que tu changes — carte, prix, photos : pas besoin de le réimprimer.
          </p>

          <Block icon={<Printer size={17} />} title="Chevalet de comptoir">
            <p style={muted}>Une feuille A4 à plier en deux : il tient debout tout seul près de la caisse, avec ton logo et le QR des deux côtés.</p>
            <div>
              <Button variant="primary" iconLeft={<Download size={16} />} loading={busy === "chevalet"} disabled={busy !== null} onClick={() => downloadPdf("chevalet")}>
                {busy === "chevalet" ? "Préparation…" : "Télécharger le chevalet (PDF)"}
              </Button>
            </div>
            <p style={{ ...muted, fontSize: 12.5 }}>Imprime-le sur du papier épais (160 g ou plus), puis plie sur les pointillés.</p>
            {!config.logo && (
              <p style={{ ...muted, fontSize: 12.5 }}>
                Pas encore de logo : ton nom s&apos;affiche à sa place.{" "}
                <button onClick={onEditLogo} style={{ cursor: "pointer", background: "none", border: "none", padding: 0, fontFamily: "inherit", fontSize: "inherit", color: "var(--text-link)", textDecoration: "underline" }}>
                  Ajouter mon logo
                </button>
              </p>
            )}
          </Block>

          <Block icon={<ImageIcon size={17} />} title="Le QR code seul">
            <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- image générée à la volée par la route, rien à optimiser */}
              <img src={qrBase} alt={`QR code vers ${displayUrl}`} width={112} height={112} style={{ display: "block", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-hair)", background: "#fff" }} />
              <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: 10 }}>
                <p style={muted}>Pour tes cartes, sacs, flyers ou ta story Instagram.</p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <a href={`${qrBase}&download=1`} style={{ textDecoration: "none" }}>
                    <Button variant="outline" size="sm" iconLeft={<Download size={15} />}>
                      Télécharger (PNG)
                    </Button>
                  </a>
                  <a href={`${qrBase}&format=svg&download=1`} style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-link)" }}>
                    Version SVG pour l&apos;imprimeur
                  </a>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", padding: "8px 8px 8px 12px", background: "var(--cream-50)" }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-900)" }}>{displayUrl}</span>
              <Button variant="ghost" size="sm" iconLeft={<Copy size={14} />} onClick={copyLink}>
                Copier
              </Button>
            </div>
          </Block>

          <Block icon={<FileText size={17} />} title="Affiche A4">
            <p style={muted}>Pour la vitrine ou le mur : un grand QR, lisible de loin.</p>
            <div>
              <Button variant="outline" size="sm" iconLeft={<Download size={15} />} loading={busy === "flyer"} disabled={busy !== null} onClick={() => downloadPdf("flyer")}>
                {busy === "flyer" ? "Préparation…" : "Télécharger l'affiche (PDF)"}
              </Button>
            </div>
          </Block>
        </div>
      </Card>

      <Card padding="none" className="forn-unstick" style={{ overflow: "hidden", position: "sticky", top: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: "1px solid var(--border-hair)", background: "var(--cream-50)", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          <Eye size={16} /> Aperçu — Chevalet
        </div>
        <div style={{ background: "var(--cream-200)", padding: 20 }}>
          <div ref={previewRef} style={{ width: "100%", height: FACE_H * scale, overflow: "hidden", borderRadius: "var(--radius-sm)", boxShadow: "var(--shadow-sm)", background: "#fff" }}>
            <iframe
              src={`${qrBase}&format=chevalet`}
              title="Aperçu du chevalet"
              scrolling="no"
              style={{ border: "none", width: FACE_W, height: FACE_H, transform: `scale(${scale})`, transformOrigin: "0 0", display: "block", pointerEvents: "none" }}
            />
          </div>
          <p style={{ ...muted, fontSize: 12.5, marginTop: 12, textAlign: "center" }}>La même face de chaque côté du pli.</p>
        </div>
      </Card>
    </div>
  );
}
