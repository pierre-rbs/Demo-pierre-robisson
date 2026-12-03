"use client";
import * as React from "react";
import { ChevronDown, Download, Mail, Phone, Repeat, Search, ShoppingBag, Users } from "lucide-react";
import { Avatar, Badge, Card, Button, Input, Tabs } from "../ui";
import { fmtPrice } from "@/lib/forneria/format";
import { toCustomersCsv, type CustomerAgg } from "@/lib/forneria/customers";

type SortKey = "recent" | "spent" | "count";

const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const fmtDay = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "—");

function fullName(c: CustomerAgg): string {
  return `${c.firstName} ${c.lastName}`.trim() || "Client";
}

function consentBadge(c: CustomerAgg) {
  if (c.marketingConsent === true) return <Badge tone="basil" dot>Offres OK</Badge>;
  if (c.marketingConsent === false) return <Badge tone="tomato">Refusé</Badge>;
  return <Badge tone="neutral">Inconnu</Badge>;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card padding="md">
      <span style={{ width: 38, height: 38, borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--cream-200)", color: "var(--ink-800)" }}>{icon}</span>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 32, color: "var(--ink-900)", marginTop: 14, lineHeight: 1 }}>{value}</div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </Card>
  );
}

const cellLabel: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" };
// Les valeurs chiffrées du carnet sont en Oswald gras (la display du thème).
const cellValue: React.CSSProperties = { fontFamily: "var(--font-display)", fontSize: 15, color: "var(--ink-900)", fontWeight: 700, fontVariantNumeric: "tabular-nums" };
const headLabel: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)" };

export function ClientsClient({
  slug,
  customers,
  weekdayCounts,
  peak,
}: {
  slug: string;
  customers: CustomerAgg[];
  weekdayCounts: { label: string; count: number }[];
  peak: { dayLabel: string; hour: number; count: number } | null;
}) {
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("recent");
  const [open, setOpen] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    const base = needle
      ? customers.filter((c) =>
          [fullName(c), c.phone || "", c.email || ""].some((v) => v.toLowerCase().includes(needle)),
        )
      : [...customers];
    base.sort((a, b) => {
      if (sort === "spent") return b.totalSpent - a.totalSpent;
      if (sort === "count") return b.orderCount - a.orderCount;
      return (b.lastOrderAt || "").localeCompare(a.lastOrderAt || "");
    });
    return base;
  }, [customers, q, sort]);

  const totalOrders = customers.reduce((s, c) => s + c.orderCount, 0);
  const totalSpent = customers.reduce((s, c) => s + c.totalSpent, 0);
  const repeaters = customers.filter((c) => c.orderCount >= 2).length;
  const optIns = customers.filter((c) => c.marketingConsent === true).length;
  const top = [...customers].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 10);

  // Clic sur le top 10 → fiche dépliée dans le carnet dessous. La recherche est
  // réinitialisée (elle pourrait masquer la ligne), le scroll attend le re-rendu.
  const rowRefs = React.useRef(new Map<string, HTMLDivElement | null>());
  const [jump, setJump] = React.useState<string | null>(null);
  const jumpTo = (key: string) => {
    setQ("");
    setOpen(key);
    setJump(key);
  };
  React.useEffect(() => {
    if (!jump) return;
    rowRefs.current.get(jump)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setJump(null);
  }, [jump]);

  const exportCsv = () => {
    // Exporte la liste FILTRÉE : la recherche sert aussi à cibler l'export.
    const csv = toCustomersCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clients-${slug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 26 }}>
        <Stat icon={<Users size={19} />} label="Clients" value={String(customers.length)} />
        <Stat icon={<Repeat size={19} />} label="Clients fidèles (2 commandes ou +)" value={String(repeaters)} />
        <Stat icon={<Mail size={19} />} label="OK pour recevoir tes offres" value={String(optIns)} />
        <Stat icon={<ShoppingBag size={19} />} label="Panier moyen" value={totalOrders ? fmtPrice(totalSpent / totalOrders) : "—"} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 20 }}>
        {/* Sous-grille pleine largeur : le carnet (1 / -1) maintient sinon toutes
            les colonnes de la grille parente, et les deux graphes n'en prendraient
            qu'une chacun sur grand écran. Ici : moitié/moitié, empilés sur mobile. */}
        <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 20 }}>
        <Card padding="lg">
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Tes 10 meilleurs clients</h3>
          <p style={{ margin: "4px 0 20px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Par total dépensé</p>
          {top.length === 0 && <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Pas encore de commandes en ligne — tes clients apparaîtront ici tout seuls.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {top.map((c, i) => {
              const topMax = Math.max(1, top[0]?.totalSpent || 0);
              return (
                <div
                  key={c.key}
                  onClick={() => jumpTo(c.key)}
                  title="Voir sa fiche dans le carnet"
                  style={{ display: "grid", gridTemplateColumns: "18px minmax(96px,150px) 1fr 78px", gap: 12, alignItems: "center", cursor: "pointer" }}
                >
                  <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 14, color: i < 3 ? "var(--tomato-500)" : "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                  <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14.5, color: "var(--ink-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(c)}</span>
                  <div style={{ height: 10, borderRadius: "var(--radius-pill)", background: "var(--cream-200)", overflow: "hidden" }}>
                    <div style={{ width: `${(c.totalSpent / topMax) * 100}%`, height: "100%", borderRadius: "var(--radius-pill)", background: i < 3 ? "var(--tomato-500)" : "var(--amber-400)" }} />
                  </div>
                  <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 15, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums", textAlign: "right" }}>{fmtPrice(c.totalSpent)}</span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card padding="lg">
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Quand ta clientèle commande</h3>
          <p style={{ margin: "4px 0 20px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Commandes cumulées par jour de la semaine</p>
          {(() => {
            const maxCount = Math.max(1, ...weekdayCounts.map((w) => w.count));
            return (
              <div style={{ display: "flex", alignItems: "flex-end", gap: "clamp(6px,1.5vw,16px)", height: 180 }}>
                {weekdayCounts.map((w) => (
                  <div key={w.label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, height: "100%", justifyContent: "flex-end" }}>
                    <span style={{ fontFamily: "var(--font-display)", fontSize: 13, color: "var(--ink-800)", fontVariantNumeric: "tabular-nums" }}>{w.count ? w.count : "—"}</span>
                    <div style={{ width: "100%", maxWidth: 46, height: `${(w.count / maxCount) * 100}%`, minHeight: w.count ? 4 : 0, borderRadius: "10px 10px 0 0", background: w.count === maxCount && w.count > 0 ? "var(--tomato-500)" : "var(--amber-400)" }} />
                    <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{w.label}</span>
                  </div>
                ))}
              </div>
            );
          })()}
          {peak && (
            <p style={{ margin: "18px 0 0", paddingTop: 16, borderTop: "1px solid var(--border-hair)", fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-body)" }}>
              Ton pic : le <strong style={{ color: "var(--ink-900)" }}>{peak.dayLabel}</strong>, surtout{" "}
              <strong style={{ color: "var(--ink-900)" }}>
                {peak.hour}h–{peak.hour + 1 === 24 ? "minuit" : `${peak.hour + 1}h`}
              </strong>
              . Pense à tes campagnes le {peak.dayLabel} matin !
            </p>
          )}
        </Card>
        </div>

        <Card padding="lg" style={{ gridColumn: "1 / -1" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>Carnet d&apos;adresses</h3>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length} iconLeft={<Download size={15} />}>
              Exporter CSV
            </Button>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 18 }}>
            <Input placeholder="Chercher un nom, un téléphone, un email…" iconLeft={<Search size={16} />} value={q} onChange={(e) => setQ(e.target.value)} containerStyle={{ flex: 1, minWidth: 220 }} />
            <Tabs
              items={[
                { value: "recent", label: "Récents" },
                { value: "spent", label: "Total dépensé" },
                { value: "count", label: "Nb commandes" },
              ]}
              value={sort}
              onChange={(v) => setSort(v as SortKey)}
            />
          </div>

          {filtered.length === 0 && (
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
              {q ? "Aucun client ne correspond à cette recherche." : "Pas encore de clients : ils apparaîtront ici à leur première commande en ligne."}
            </p>
          )}

          <div style={{ display: "flex", flexDirection: "column" }}>
            {filtered.length > 0 && (
              <div className="forn-clients-head" style={{ padding: "0 4px 10px" }}>
                <span style={headLabel}>Client</span>
                <span style={{ ...headLabel, textAlign: "right" }}>Commandes</span>
                <span style={{ ...headLabel, textAlign: "right" }}>Total dépensé</span>
                <span style={{ ...headLabel, textAlign: "right" }}>Dernière commande</span>
                <span style={headLabel}>Offres</span>
                <span />
              </div>
            )}
            {filtered.map((c) => {
              const isOpen = open === c.key;
              // Fréquence : commandes par mois entre la première et la dernière commande.
              const first = c.orders.length ? c.orders[c.orders.length - 1].date : null;
              const spanMonths = first && c.lastOrderAt ? Math.max(1, (new Date(c.lastOrderAt).getTime() - new Date(first).getTime()) / (30.44 * 86400000)) : 1;
              const perMonth = c.orderCount / spanMonths;
              return (
                <div
                  key={c.key}
                  ref={(el) => {
                    rowRefs.current.set(c.key, el);
                  }}
                  style={{ borderTop: "1px solid var(--border-hair)" }}
                >
                  <div
                    className="forn-clients-row"
                    onClick={() => setOpen(isOpen ? null : c.key)}
                    style={{ padding: "13px 4px", cursor: "pointer" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                      <Avatar name={fullName(c)} size="sm" />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14.5, color: "var(--ink-900)" }}>{fullName(c)}</div>
                        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                          {c.phone && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <Phone size={12} /> {c.phone}
                            </span>
                          )}
                          {c.email && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
                              <Mail size={12} /> {c.email}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={cellValue}>{c.orderCount}</div>
                      <div className="forn-cell-sub" style={cellLabel}>commandes</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={cellValue}>{fmtPrice(c.totalSpent)}</div>
                      <div className="forn-cell-sub" style={cellLabel}>dépensé</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={cellValue}>{fmtDay(c.lastOrderAt)}</div>
                      <div className="forn-cell-sub" style={cellLabel}>dernière commande</div>
                    </div>
                    <div>{consentBadge(c)}</div>
                    <ChevronDown size={16} style={{ color: "var(--text-muted)", transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
                  </div>
                  {isOpen && (
                    <div style={{ padding: "0 4px 16px 58px" }}>
                      <div style={{ display: "flex", gap: "clamp(16px,3vw,36px)", flexWrap: "wrap", marginBottom: 12 }}>
                        <div>
                          <div style={cellLabel}>Pizza préférée</div>
                          <div style={{ ...cellValue, fontSize: 14.5 }}>{c.favoriteItem || "—"}</div>
                        </div>
                        <div>
                          <div style={cellLabel}>Panier moyen</div>
                          <div style={{ ...cellValue, fontSize: 14.5 }}>{c.orderCount ? fmtPrice(c.avgBasket) : "—"}</div>
                        </div>
                        <div>
                          <div style={cellLabel}>Fréquence</div>
                          <div style={{ ...cellValue, fontSize: 14.5 }}>{c.orderCount ? `${perMonth.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} / mois` : "—"}</div>
                        </div>
                        {c.reservationCount > 0 && (
                          <div>
                            <div style={cellLabel}>Réservations</div>
                            <div style={{ ...cellValue, fontSize: 14.5 }}>{c.reservationCount}</div>
                          </div>
                        )}
                      </div>
                      {c.orders.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {c.orders.slice(0, 8).map((o) => (
                            <div key={`${o.ref}-${o.date}`} style={{ display: "flex", gap: 12, alignItems: "baseline", fontFamily: "var(--font-text)", fontSize: 13.5 }}>
                              <span style={{ color: "var(--text-muted)", fontVariantNumeric: "tabular-nums", flex: "none" }}>{fmtDay(o.date)}</span>
                              <span style={{ color: "var(--ink-800)", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.label || o.ref}</span>
                              <span style={{ fontFamily: "var(--font-display)", color: "var(--ink-900)", fontWeight: 700, fontVariantNumeric: "tabular-nums", flex: "none" }}>{fmtPrice(o.total)}</span>
                            </div>
                          ))}
                          {c.orders.length > 8 && (
                            <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>… et {c.orders.length - 8} autre{c.orders.length - 8 > 1 ? "s" : ""}</span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
