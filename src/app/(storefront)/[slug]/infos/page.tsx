import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Phone, Clock, Utensils, ShoppingBag, Bike, UtensilsCrossed, ArrowRight, ArrowUpRight } from "lucide-react";
import { Badge, Button } from "@/components/forneria/ui";
import { TopBar } from "@/components/forneria/storefront/TopBar";
import { Footer } from "@/components/forneria/storefront/Footer";
import { PageHeader } from "@/components/forneria/storefront/PageHeader";
import { MapEmbed } from "@/components/forneria/storefront/MapEmbed";
import { getPizzeriaBySlug } from "@/lib/forneria/queries";
import { getPage, mapsUrl } from "@/lib/forneria/format";
import { getSchedule, fmtSlots, openingPastille, dayAddress, hasDayAddresses, todayDayKey, currentAddress } from "@/lib/forneria/availability";
import { DAYS } from "@/lib/forneria/defaults";

function InfoCard({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-sm)", padding: 22 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <span style={{ display: "inline-flex", width: 36, height: 36, borderRadius: "var(--radius-pill)", background: "var(--tomato-50)", color: "var(--tomato-600)", alignItems: "center", justifyContent: "center" }}>
          {icon}
        </span>
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 16, color: "var(--ink-900)" }}>{label}</h3>
      </div>
      {children}
    </div>
  );
}

export default async function InfosPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getPizzeriaBySlug(slug);
  if (!config) notFound();
  const P = getPage(config, "infos") as Record<string, unknown>;
  const sch = getSchedule(config);
  const todayKey = todayDayKey(config);
  // État d'ouverture dans le fuseau de la pizzeria (le serveur tourne en UTC).
  const pastille = openingPastille(config);
  const openNow = pastille?.open ?? false;
  const todayAddr = dayAddress(config, todayKey);
  const showDayAddresses = hasDayAddresses(config);
  // Adresse du moment pour la carte : annonce ponctuelle > adresse du jour > adresse principale.
  const mapAddr = currentAddress(config);

  const modes: { icon: React.ReactNode; t: string; s: string; on: boolean; href?: string }[] = [
    { icon: <ShoppingBag size={18} />, t: "À emporter", s: "Prête au créneau choisi", on: config.modes?.emporter !== false },
    { icon: <Bike size={18} />, t: "Livraison", s: `Dans un rayon de ${config.deliveryRadius || 3} km`, on: config.modes?.livraison !== false },
    { icon: <UtensilsCrossed size={18} />, t: "Sur place", s: "Réserve ta table en ligne", on: config.reservation?.enabled !== false, href: `/${slug}/reserver` },
  ];

  return (
    <>
      <TopBar config={config} slug={slug} active="Nous trouver" />
      <PageHeader config={config} eyebrow={P.eyebrow as string} title={P.title as string} intro={P.intro as string} cover={config.photos?.infosHeader} />

      <section
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          padding: "clamp(48px,7vw,80px) 20px",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))",
          gap: "clamp(24px,3vw,32px)",
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "clamp(20px,3vw,24px)" }}>
          <InfoCard icon={<MapPin size={18} />} label="Adresse">
            <p style={{ margin: "0 0 14px", fontFamily: "var(--font-text)", fontSize: 16, lineHeight: 1.6, color: "var(--text-body)" }}>
              {todayAddr}
              {todayAddr !== config.address && (
                <span style={{ display: "block", fontSize: 13.5, color: "var(--text-muted)", marginTop: 4 }}>
                  Aujourd&apos;hui · adresse principale : {config.address}
                </span>
              )}
            </p>
            <a href={mapsUrl(todayAddr)} target="_blank" rel="noopener" style={{ textDecoration: "none" }}>
              <Button variant="outline" size="sm" iconRight={<ArrowUpRight size={16} />}>
                Itinéraire
              </Button>
            </a>
          </InfoCard>
          <InfoCard icon={<Phone size={18} />} label="Téléphone">
            <a href={`tel:${config.phone.replace(/\s/g, "")}`} style={{ fontFamily: "var(--font-display)", fontSize: 24, letterSpacing: "0.02em", color: "var(--ink-900)", textDecoration: "none", fontVariantNumeric: "tabular-nums" }}>
              {config.phone}
            </a>
            <p style={{ margin: "8px 0 0", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>Pour réserver ou commander à emporter.</p>
          </InfoCard>
          <InfoCard icon={<Utensils size={18} />} label="Comment déguster">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {modes.filter((m) => m.on).map((m) => {
                const row = (
                  <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
                    <span style={{ color: "var(--basil-500)" }}>{m.icon}</span>
                    <div>
                      <strong style={{ fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)" }}>{m.t}</strong>{" "}
                      <span style={{ color: "var(--text-muted)", fontSize: 14 }}>· {m.s}</span>
                    </div>
                    {m.href && <ArrowRight size={15} style={{ marginLeft: "auto", color: "var(--tomato-500)" }} />}
                  </div>
                );
                return m.href ? (
                  <Link key={m.t} href={m.href} style={{ textDecoration: "none" }}>
                    {row}
                  </Link>
                ) : (
                  <div key={m.t}>{row}</div>
                );
              })}
            </div>
          </InfoCard>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "clamp(20px,3vw,24px)" }}>
          <InfoCard icon={<Clock size={18} />} label="Horaires">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <Badge tone={openNow ? "basil" : "neutral"} dot>
                {openNow ? "Ouvert maintenant" : "Fermé"}
              </Badge>
              {!openNow && pastille && (
                <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{pastille.text}</span>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {DAYS.map(([key, label], i) => {
                const day = sch[key];
                const isToday = key === todayKey;
                const closed = !day || day.closed || !(day.slots || []).length;
                const addr = !closed && showDayAddresses ? day?.address?.trim() : undefined;
                return (
                  <div key={key} style={{ display: "flex", flexDirection: "column", gap: 4, padding: "10px 0", borderTop: i === 0 ? "none" : "1px solid var(--border-hair)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                      <span style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: isToday ? 700 : 500, color: isToday ? "var(--ink-900)" : "var(--text-body)", display: "inline-flex", alignItems: "center", gap: 8 }}>
                        {label}
                        {isToday && (
                          <Badge tone="basil" dot>
                            Aujourd&apos;hui
                          </Badge>
                        )}
                      </span>
                      <span style={{ fontFamily: "var(--font-text)", fontSize: 14.5, color: closed ? "var(--text-subtle)" : "var(--text-body)", fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
                        {fmtSlots(day)}
                      </span>
                    </div>
                    {addr && (
                      <a
                        href={mapsUrl(addr)}
                        target="_blank"
                        rel="noopener"
                        style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 5, textDecoration: "none", alignSelf: "flex-start" }}
                      >
                        <MapPin size={13} style={{ flex: "none" }} /> {addr}
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </InfoCard>
          <MapEmbed address={mapAddr} style={{ height: "clamp(220px,26vw,300px)" }} />
        </div>
      </section>

      <section style={{ background: "var(--cream-200)" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: "clamp(44px,6vw,72px) 20px", textAlign: "center" }}>
          <h2 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(26px,3.4vw,42px)", color: "var(--ink-900)", lineHeight: 1.02 }}>
            {P.ctaTitle as string}
          </h2>
          <p style={{ margin: "0 auto 22px", maxWidth: 460, fontFamily: "var(--font-text)", fontSize: 16.5, lineHeight: 1.6, color: "var(--text-body)" }}>{P.ctaText as string}</p>
          <Link href={`/${slug}#carte`} style={{ textDecoration: "none" }}>
            <Button variant="primary" size="lg" iconRight={<ArrowRight size={18} />}>
              Commander
            </Button>
          </Link>
        </div>
      </section>

      <Footer config={config} slug={slug} />
    </>
  );
}
