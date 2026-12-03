"use client";
/**
 * Forneria — annuaire admin de tous les sites (démos + clients). Recherche
 * texte (nom, slug, email owner), pills démo/client, toggle is_demo et
 * bascule du site actif (« Ouvrir ») — le dashboard admin peut entrer sur
 * n'importe quel site, y compris celui d'un client (bandeau d'avertissement
 * dans le shell).
 *
 * Sur les sites DÉMO uniquement : « Peupler » génère commandes, réservations et
 * avis de démonstration (captures d'écran), « Vider » les efface. Les deux
 * actions re-vérifient is_demo côté serveur — le masquage ici n'est que
 * cosmétique, comme partout ailleurs.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Eraser, ExternalLink, LayoutDashboard, Palette, PhoneCall, Search, Sparkles } from "lucide-react";
import { Badge, Button, Card, Input, Switch } from "../../ui";
import { AdminBanner } from "../../AdminMark";
import { CUISINE_META } from "@/lib/forneria/cuisines";
import { fmtPrice } from "@/lib/forneria/format";
import { filterSites, type SiteFilter } from "@/lib/forneria/sites-filter";
import { setSiteDemo } from "@/lib/forneria/actions/sites";
import { switchPizzeria } from "@/lib/forneria/actions/platform";
import { clearDemoData, seedDemoData } from "@/lib/forneria/actions/demo-data";
import { SiteRequestsBoard } from "./SiteRequestsBoard";
import { SiteThemeModal } from "./SiteThemeModal";
import { hasCustomTheme } from "@/lib/forneria/site-theme";
import { adminOpenPath } from "@/lib/forneria/admin-open";
import type { PlatformSiteRow, SiteRequestRow } from "@/lib/forneria/sites";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

const statLabelStyle: React.CSSProperties = {
  fontFamily: "var(--font-text)",
  fontSize: 11,
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  color: "var(--text-muted)",
};

const statValueStyle: React.CSSProperties = {
  fontFamily: "var(--font-text)",
  fontSize: 13.5,
  fontWeight: 700,
};

export function SitesClient({ sites, requests = [] }: { sites: PlatformSiteRow[]; requests?: SiteRequestRow[] }) {
  const router = useRouter();
  // Site dont on édite le thème sur-mesure (null = aucune modale ouverte).
  const [themeSite, setThemeSite] = React.useState<PlatformSiteRow | null>(null);
  const [q, setQ] = React.useState("");
  const [filter, setFilter] = React.useState<SiteFilter>("all");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const demoCount = sites.filter((s) => s.isDemo).length;
  const shown = React.useMemo(() => filterSites(sites, q, filter), [sites, q, filter]);
  // Totaux sur la sélection affichée : filtrer sur « Clients » donne le
  // CA/coût du parc client, « Démos » le coût de la prospection.
  const totals = React.useMemo(
    () =>
      shown.reduce(
        (t, s) => ({
          revenue: t.revenue + s.revenueEur,
          forneria: t.forneria + s.forneriaRevenueEur,
          cost: t.cost + s.costEur,
          orders: t.orders + s.ordersCount,
        }),
        { revenue: 0, forneria: 0, cost: 0, orders: 0 },
      ),
    [shown],
  );

  const filters: { value: SiteFilter; label: string }[] = [
    { value: "all", label: `Tous (${sites.length})` },
    { value: "demo", label: `Démos (${demoCount})` },
    { value: "client", label: `Clients (${sites.length - demoCount})` },
  ];

  const toggleDemo = async (site: PlatformSiteRow, isDemo: boolean) => {
    setBusyId(site.id);
    setError(null);
    const res = await setSiteDemo(site.id, isDemo);
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else router.refresh();
  };

  const seedDemo = async (site: PlatformSiteRow) => {
    // Le peuplement DÉTRUIT les données générées du site : on demande, comme
    // partout ailleurs dans le dashboard pour une action destructrice.
    if (!window.confirm(`Générer des données de démonstration pour « ${site.name} » ? Les commandes, réservations et avis déjà générés sur ce site seront remplacés.`)) return;
    setBusyId(site.id);
    setError(null);
    setNotice(null);
    const res = await seedDemoData(site.id);
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const { orders, reservations, reviews, revenueEur } = res.counts;
    setNotice(
      `${site.name} — ${orders} commandes, ${reservations} réservations, ${reviews} avis. ${fmtPrice(revenueEur)} de chiffre d'affaires généré.`,
    );
    router.refresh();
  };

  const clearDemo = async (site: PlatformSiteRow) => {
    if (!window.confirm(`Effacer les données de démonstration de « ${site.name} » ?`)) return;
    setBusyId(site.id);
    setError(null);
    setNotice(null);
    const res = await clearDemoData(site.id);
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(`${site.name} — données de démonstration effacées.`);
    router.refresh();
  };

  const openDashboard = async (site: PlatformSiteRow) => {
    setBusyId(site.id);
    setError(null);
    const res = await switchPizzeria(site.id);
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <div>
      <AdminBanner>
        Tous les sites de la plateforme. « Ouvrir » bascule ton dashboard sur le site — y compris celui
        d&apos;un client, où toute modification est réelle.
      </AdminBanner>

      <SiteRequestsBoard requests={requests} />

      <div style={{ marginBottom: 18 }}>
        <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Sites</h2>
        <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>
          Les démos se personnalisent et se transfèrent ; les sites clients s&apos;ouvrent pour dépanner.
        </p>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <Input
          placeholder="Chercher un nom, un slug, un email…"
          iconLeft={<Search size={16} />}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          containerStyle={{ flex: 1, minWidth: 220 }}
        />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              style={{
                border: "1px solid var(--border-strong)",
                borderRadius: 999,
                padding: "6px 14px",
                fontFamily: "var(--font-text)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                background: filter === f.value ? "var(--ink-900)" : "var(--surface-card)",
                color: filter === f.value ? "var(--cream-100)" : "var(--ink-700)",
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Totaux de la sélection courante (suivent recherche + filtre).
          CA resto = les commandes des sites (l'argent des restaurateurs) ;
          CA Forneria = les abonnements encaissés à date (ton argent). */}
      <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
        {shown.length} site{shown.length > 1 ? "s" : ""} · CA resto{" "}
        <strong style={{ color: "var(--ink-900)" }}>{fmtPrice(totals.revenue)}</strong> ({totals.orders} commande
        {totals.orders > 1 ? "s" : ""}) · CA Forneria{" "}
        <strong style={{ color: "var(--ink-900)" }}>{fmtPrice(totals.forneria)}</strong> · coût plateforme{" "}
        <strong style={{ color: "var(--ink-900)" }}>{fmtPrice(totals.cost)}</strong>
      </p>

      {error && <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--tomato-600)" }}>{error}</p>}
      {notice && <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--basil-600, var(--basil-500))" }}>{notice}</p>}

      {shown.length === 0 ? (
        <Card padding="lg">
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
            Aucun site ne correspond à cette recherche.
          </p>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {shown.map((site) => (
            <Card key={site.id} padding="sm" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 15, color: "var(--ink-900)" }}>{site.name}</span>
                  {site.isDemo && (
                    <Badge style={{ background: "var(--admin-50)", color: "var(--admin-700)" }}>Démo</Badge>
                  )}
                  <Badge tone={site.published ? "basil" : "amber"}>{site.published ? "Publié" : "Fermé"}</Badge>
                  <Badge>{CUISINE_META[site.cuisine].label}</Badge>
                  {hasCustomTheme(site.siteTheme) && <Badge tone="amber">Sur-mesure</Badge>}
                  {/* Demande en attente : le lien bascule sur le site et ouvre
                      sa page Standard, où se trouve le bouton d'activation. */}
                  {site.standardRequestedAt && (
                    <a href={adminOpenPath(site.id, "/dashboard/standard")} style={{ textDecoration: "none" }} title="Ouvrir sa page Standard pour l'activer">
                      <Badge tone="tomato">
                        <PhoneCall size={12} /> Standard demandé le {fmtDate(site.standardRequestedAt)}
                      </Badge>
                    </a>
                  )}
                </div>
                <div style={{ marginTop: 3, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                  /{site.slug}
                  {site.customDomain ? ` · ${site.customDomain}` : ""}
                  {" · "}
                  {site.ownerEmail || "sans propriétaire"}
                  {" · "}créé le {fmtDate(site.createdAt)}
                </div>
              </div>
              {/* CA resto = commandes du site (l'argent du restaurateur) ;
                  CA Forneria = abonnement encaissé à date (l'argent de la
                  plateforme) ; Coût = platform_cost attribué (IA, photos,
                  courrier). */}
              <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ minWidth: 92 }}>
                  <div style={statLabelStyle}>CA resto</div>
                  <div style={{ ...statValueStyle, color: site.ordersCount > 0 ? "var(--ink-900)" : "var(--text-muted)" }}>
                    {site.ordersCount > 0 ? fmtPrice(site.revenueEur) : "—"}
                  </div>
                  {site.ordersCount > 0 && (
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 11.5, color: "var(--text-muted)" }}>
                      {site.ordersCount} commande{site.ordersCount > 1 ? "s" : ""}
                    </div>
                  )}
                </div>
                <div style={{ minWidth: 92 }}>
                  <div style={statLabelStyle}>CA Forneria</div>
                  <div style={{ ...statValueStyle, color: site.forneriaRevenueEur > 0 ? "var(--basil-600, var(--basil-500))" : "var(--text-muted)" }}>
                    {site.forneriaRevenueEur > 0 ? fmtPrice(site.forneriaRevenueEur) : "—"}
                  </div>
                </div>
                <div style={{ minWidth: 78 }}>
                  <div style={statLabelStyle}>Coût</div>
                  <div style={{ ...statValueStyle, color: site.costEur > 0 ? "var(--ink-900)" : "var(--text-muted)" }}>
                    {site.costEur > 0 ? fmtPrice(site.costEur) : "—"}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <Switch
                  checked={site.isDemo}
                  disabled={busyId === site.id}
                  onChange={(v) => toggleDemo(site, v)}
                  label={<span style={{ fontSize: 13, color: "var(--text-muted)" }}>Démo</span>}
                />
                {site.isDemo && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={busyId === site.id}
                      disabled={busyId === site.id}
                      iconLeft={<Sparkles size={14} />}
                      onClick={() => seedDemo(site)}
                    >
                      Peupler
                    </Button>
                    {site.ordersCount > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busyId === site.id}
                        iconLeft={<Eraser size={14} />}
                        onClick={() => clearDemo(site)}
                      >
                        Vider
                      </Button>
                    )}
                  </>
                )}
                <Button variant="ghost" size="sm" iconLeft={<Palette size={14} />} onClick={() => setThemeSite(site)}>
                  Thème
                </Button>
                <a href={`/${site.slug}`} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                  <Button variant="ghost" size="sm" iconLeft={<ExternalLink size={14} />}>Vitrine</Button>
                </a>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyId === site.id}
                  iconLeft={<LayoutDashboard size={14} />}
                  onClick={() => openDashboard(site)}
                >
                  Ouvrir
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {themeSite && <SiteThemeModal site={themeSite} onClose={() => setThemeSite(null)} />}
    </div>
  );
}
