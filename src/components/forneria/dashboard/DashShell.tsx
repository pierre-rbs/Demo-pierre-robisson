"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Receipt, Armchair, CalendarCheck, PhoneCall, Pizza, BarChart3, Users, Star, Newspaper, Layout as LayoutIcon, Settings, ExternalLink, Tv, LogOut, ChevronUp, Menu as MenuIcon, X, Check, Plus, Briefcase, CircleHelp, PenLine, Store, Megaphone, Eye, ShieldCheck, MessagesSquare, UserPlus, Sparkles, Landmark } from "lucide-react";
import { Avatar, IconButton, Switch } from "../ui";
import { AdminBadge, AdminBanner } from "../AdminMark";
import ForneriaLogo from "../ForneriaLogo";
import { OnboardingChecklist } from "./OnboardingChecklist";
import { AssistantButton } from "./assistant/AssistantButton";
import { AssistantPanel } from "./assistant/AssistantPanel";
import { useAssistantChat } from "./assistant/useAssistantChat";
import { isTourActive } from "@/lib/forneria/onboarding-tour";
import { activeClosure } from "@/lib/forneria/closures";
import { SubscriptionBanner } from "./SubscriptionBanner";
import { PrintStation } from "./PrintStation";
import { lockBodyScroll, unlockBodyScroll } from "../scrollLock";
import { createClient } from "@/lib/supabase/client";
import { isOpenNow } from "@/lib/forneria/availability";
import { updatePizzeriaConfig } from "@/lib/forneria/actions/config";
import { setViewAsOwner, switchPizzeria } from "@/lib/forneria/actions/platform";
import { restartTour } from "@/lib/forneria/actions/onboarding-tour";
import type { PizzeriaConfig } from "@/lib/forneria/types";
import type { SubscriptionAccess } from "@/lib/forneria/subscription";
import { landingPath, type Section } from "@/lib/forneria/sections";

export type PizzeriaSummary = { id: string; name: string; slug: string };

const NAV: { id: string; label: string; icon: React.ComponentType<{ size?: number | string }>; adminOnly?: boolean }[] = [
  { id: "commandes", label: "Commandes", icon: Receipt },
  { id: "salle", label: "Salle & caisse", icon: Armchair },
  { id: "reservations", label: "Réservations", icon: CalendarCheck },
  { id: "standard", label: "Standard", icon: PhoneCall },
  { id: "menu", label: "Ma carte", icon: Pizza },
  { id: "stats", label: "Statistiques", icon: BarChart3 },
  // Les Z, l'export des ventes et l'envoi mensuel au comptable.
  { id: "compta", label: "Compta", icon: Landmark },
  { id: "clients", label: "Clients", icon: Users },
  { id: "avis", label: "Avis", icon: Star },
  { id: "actualites", label: "Actualités", icon: Newspaper },
  { id: "pages", label: "Mes pages", icon: LayoutIcon },
  // Les offres d'emploi de la pizzeria, publiées sur forneria.fr/forum/emploi.
  { id: "recruter", label: "Recruter", icon: UserPlus },
  { id: "reglages", label: "Réglages", icon: Settings },
  // Annuaire de tous les sites (démos + clients) : masqué pour les tenants
  // (la page RSC re-gate côté serveur, le masquage NAV n'est que cosmétique).
  { id: "sites", label: "Sites", icon: Store, adminOnly: true },
  // CRM cross-pizzerias du fondateur : même posture.
  { id: "prospection", label: "Prospection", icon: Briefcase, adminOnly: true },
  // Blog plateforme (SEO forneria.fr/blog) : même posture que Prospection.
  { id: "blog", label: "Blog", icon: PenLine, adminOnly: true },
  { id: "forum", label: "Forum", icon: MessagesSquare, adminOnly: true },
  // Planning éditorial Instagram de la plateforme : idem, la page RSC re-gate.
  { id: "contenu", label: "Contenu", icon: Megaphone, adminOnly: true },
  // Suivi de l'assistant des pizzaiolos : conversations, cartes, coûts, avis négatifs.
  { id: "assistant", label: "Assistant", icon: Sparkles, adminOnly: true },
];

const navLinkStyle = (on: boolean): React.CSSProperties => ({
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "11px 12px",
  borderRadius: "var(--radius-sm)",
  textDecoration: "none",
  fontFamily: "var(--font-text)",
  fontWeight: 600,
  fontSize: 14.5,
  background: on ? "var(--tomato-500)" : "transparent",
  color: on ? "var(--cream-50)" : "var(--stone-300)",
});

function NavLinks({
  activeId,
  isPlatformAdmin,
  sections,
  navBadges = {},
  onNavigate,
}: {
  activeId: string;
  isPlatformAdmin: boolean;
  sections: Section[];
  /** Pastilles par section (appels du standard non vus). */
  navBadges?: Partial<Record<string, number>>;
  onNavigate?: () => void;
}) {
  return (
    <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {/* Les entrées admin restent gardées par l'email plateforme ; les autres
          par les sections du compte. Masquage COSMÉTIQUE dans les deux cas :
          chaque page RSC re-gate côté serveur, et RLS derrière elle. */}
      {NAV.filter((n) => (n.adminOnly ? isPlatformAdmin : sections.includes(n.id as Section))).map((n) => {
        const Icon = n.icon;
        return (
          <Link key={n.id} href={`/dashboard/${n.id}`} onClick={onNavigate} style={navLinkStyle(n.id === activeId)}>
            <Icon size={18} /> {n.label}
            {n.adminOnly && <AdminBadge compact style={{ marginLeft: "auto" }} />}
            {!!navBadges[n.id] && (
              <span style={{ marginLeft: "auto", minWidth: 20, padding: "1px 7px", borderRadius: "var(--radius-pill)", background: n.id === activeId ? "var(--cream-50)" : "var(--tomato-500)", color: n.id === activeId ? "var(--tomato-600)" : "var(--cream-50)", fontFamily: "var(--font-text)", fontSize: 11.5, fontWeight: 700, textAlign: "center", lineHeight: "18px" }}>
                {navBadges[n.id]}
              </span>
            )}
          </Link>
        );
      })}
      {sections.includes("kds") && (
        <Link href="/kds" target="_blank" rel="noopener" onClick={onNavigate} style={navLinkStyle(false)}>
          <Tv size={18} /> Écran cuisine
          <ExternalLink size={13} style={{ marginLeft: "auto", opacity: 0.6 }} />
        </Link>
      )}
    </nav>
  );
}

const popupItemStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  width: "100%",
  padding: "10px 12px",
  border: "none",
  background: "transparent",
  borderRadius: "var(--radius-sm)",
  color: "var(--cream-100)",
  fontFamily: "var(--font-text)",
  fontWeight: 600,
  fontSize: 13.5,
  cursor: "pointer",
  textAlign: "left",
  textDecoration: "none",
};

const popupHover = {
  onMouseEnter: (e: React.MouseEvent<HTMLElement>) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)"),
  onMouseLeave: (e: React.MouseEvent<HTMLElement>) => (e.currentTarget.style.background = "transparent"),
};

function AccountBlock({
  config,
  pizzerias,
  clientSites,
  isPlatformAdmin,
  viewAsOwner,
  onSwitch,
  onViewAsOwner,
  onSignOut,
  onRestartTour,
}: {
  config: PizzeriaConfig;
  pizzerias: PizzeriaSummary[];
  /** Admin plateforme : les sites récupérés par leur patron, en seconde liste. */
  clientSites: PizzeriaSummary[];
  isPlatformAdmin: boolean;
  /** Admin déguisé en pizzaiolo : seul endroit de l'app où le mode se voit. */
  viewAsOwner: boolean;
  onSwitch: (id: string) => void;
  onViewAsOwner: (on: boolean) => void;
  onSignOut: () => void;
  onRestartTour?: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  // Switcher : réservé au fondateur, mais aussi affiché si un compte se
  // retrouve avec plusieurs pizzerias (il doit pouvoir naviguer entre elles).
  const showSwitcher = isPlatformAdmin || pizzerias.length > 1;

  const siteItem = (p: PizzeriaSummary) => {
    const active = p.id === config.id;
    return (
      <button
        key={p.id}
        type="button"
        onClick={() => {
          setOpen(false);
          if (!active) onSwitch(p.id);
        }}
        style={popupItemStyle}
        {...popupHover}
      >
        <span style={{ width: 16, flex: "none", display: "inline-flex" }}>{active && <Check size={16} style={{ color: "var(--tomato-500)" }} />}</span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
          <span style={{ display: "block", fontWeight: 500, fontSize: 11.5, color: "var(--stone-400)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>/{p.slug}</span>
        </span>
      </button>
    );
  };

  React.useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div ref={ref} style={{ marginTop: "auto", position: "relative" }}>
      {open && (
        <div
          style={{
            position: "absolute",
            bottom: "100%",
            left: 0,
            right: 0,
            marginBottom: 8,
            background: "var(--ink-800)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "var(--radius-sm)",
            padding: 4,
            boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
          }}
        >
          {showSwitcher && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px 4px", fontFamily: "var(--font-text)", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--stone-400)" }}>
                Mes pizzerias
                {isPlatformAdmin && <AdminBadge compact />}
              </div>
              <div style={{ maxHeight: 320, overflowY: "auto" }}>
                {pizzerias.map(siteItem)}
                {/* Sites clients : une démo récupérée par son patron sort de
                    la liste du dessus — on y revient d'ici (standard à
                    activer, dépannage), le bandeau rouge rappelle où l'on est. */}
                {clientSites.length > 0 && (
                  <>
                    <div style={{ padding: "10px 12px 4px", fontFamily: "var(--font-text)", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--stone-400)" }}>Sites clients</div>
                    {clientSites.map(siteItem)}
                  </>
                )}
              </div>
              {isPlatformAdmin && (
                <>
                  <Link href="/onboarding" onClick={() => setOpen(false)} style={popupItemStyle} {...popupHover}>
                    <Plus size={16} style={{ flex: "none" }} /> Nouvelle pizzeria
                    <AdminBadge compact style={{ marginLeft: "auto" }} />
                  </Link>
                  <Link href="/dashboard/sites" onClick={() => setOpen(false)} style={popupItemStyle} {...popupHover}>
                    <Store size={16} style={{ flex: "none" }} /> Tous les sites
                    <AdminBadge compact style={{ marginLeft: "auto" }} />
                  </Link>
                  {/* Déguisement pour les captures d'écran : l'interface
                      devient celle d'un tenant. Le retour vit plus bas, dans
                      la branche viewAsOwner — rien ne subsiste à l'écran. */}
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onViewAsOwner(true);
                    }}
                    style={popupItemStyle}
                    {...popupHover}
                  >
                    <Eye size={16} style={{ flex: "none" }} /> Voir en tant que pizzaiolo
                    <AdminBadge compact style={{ marginLeft: "auto" }} />
                  </button>
                </>
              )}
              <div style={{ height: 1, background: "rgba(255,255,255,0.1)", margin: "4px 8px" }} />
            </>
          )}
          {/* Sortie du déguisement. Seul vestige du mode dans toute l'app, et
              seulement popup ouvert : les captures n'en voient rien. */}
          {viewAsOwner && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onViewAsOwner(false);
              }}
              style={popupItemStyle}
              {...popupHover}
            >
              <ShieldCheck size={16} style={{ flex: "none", color: "var(--admin-300)" }} /> Revenir en admin
            </button>
          )}
          {onRestartTour && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onRestartTour();
              }}
              style={popupItemStyle}
              {...popupHover}
            >
              <CircleHelp size={16} /> Revoir le guide
            </button>
          )}
          <button type="button" onClick={onSignOut} style={popupItemStyle} {...popupHover}>
            <LogOut size={16} /> Se déconnecter
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          width: "100%",
          minWidth: 0,
          paddingTop: 12,
          paddingBottom: 0,
          paddingLeft: 0,
          paddingRight: 0,
          borderTop: "1px solid rgba(255,255,255,0.1)",
          borderBottom: "none",
          borderLeft: "none",
          borderRight: "none",
          background: "transparent",
          cursor: "pointer",
          textAlign: "left",
          fontFamily: "inherit",
        }}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <Avatar name={config.name} size="sm" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--cream-50)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{config.name}</div>
          <div style={{ fontSize: 12, color: "var(--stone-400)", whiteSpace: "nowrap" }}>{(config.address || "").split(",").slice(-1)[0].trim() || "Pizzeria"}</div>
        </div>
        <ChevronUp size={15} style={{ color: "var(--stone-400)", flex: "none", transform: open ? "rotate(180deg)" : "none", transition: "transform 120ms" }} />
      </button>
    </div>
  );
}

export function DashShell({
  config,
  pizzerias = [],
  clientSites = [],
  isPlatformAdmin = false,
  viewAsOwner = false,
  foreignSite = null,
  subscription = null,
  sections,
  role = "owner",
  navBadges = {},
  assistantEnabled = false,
  children,
}: {
  config: PizzeriaConfig;
  /** Pastilles par entrée de menu — les appels du standard non vus. */
  navBadges?: Partial<Record<string, number>>;
  /** Assistant branché (clé, interrupteur) et accès non verrouillé par l'abonnement. */
  assistantEnabled?: boolean;
  pizzerias?: PizzeriaSummary[];
  /** Admin plateforme : les sites clients, seconde liste du switcher. */
  clientSites?: PizzeriaSummary[];
  isPlatformAdmin?: boolean;
  /** Admin déguisé en pizzaiolo (captures d'écran) : `isPlatformAdmin` est déjà
   * faux dans ce cas, ce drapeau ne sert QU'À afficher le retour en admin. */
  viewAsOwner?: boolean;
  /** Admin sur un site qui n'est pas à lui : "client" affiche le bandeau
   * d'avertissement (les démos se modifient sans cérémonie). */
  foreignSite?: "client" | "demo" | null;
  /** L'abonnement de l'établissement, pour le bandeau (patron uniquement :
   * le layout passe null à un collaborateur). */
  subscription?: SubscriptionAccess | null;
  /** Sections auxquelles ce compte a droit — toutes pour un propriétaire. */
  sections: Section[];
  /** Un collaborateur n'a ni switch de fermeture ni tuto de mise en route. */
  role?: "owner" | "member";
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // Repli sur la première section du compte, et non sur « commandes » : un
  // serveur qui n'a que les réservations n'a pas d'onglet Commandes à allumer.
  const activeId = NAV.find((n) => pathname.startsWith(`/dashboard/${n.id}`))?.id || landingPath(sections).split("/").pop() || "";
  const title = NAV.find((n) => n.id === activeId)?.label || "";
  const openNow = isOpenNow(config);
  const [pending, setPending] = React.useState(false);
  const [navOpen, setNavOpen] = React.useState(false);
  // L'assistant vit ici, au niveau du layout : sa conversation suit d'une page à l'autre.
  const assistant = useAssistantChat({ enabled: assistantEnabled });

  // drawer : fermeture à la navigation, sur Échap, et scroll-lock du fond
  React.useEffect(() => {
    setNavOpen(false);
  }, [pathname]);
  React.useEffect(() => {
    if (!navOpen) return;
    lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      unlockBodyScroll();
      document.removeEventListener("keydown", onKey);
    };
  }, [navOpen]);

  const signOut = async () => {
    // Le déguisement tombe avec la session : sinon le compte suivant sur cette
    // machine (un pizzaiolo à qui on montre l'outil) hériterait du cookie.
    if (viewAsOwner) await setViewAsOwner(false);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const switchTo = async (id: string) => {
    const res = await switchPizzeria(id);
    if (res.ok) router.refresh();
  };

  // Refus possible : la vue est réservée aux sites de démo (sur un site client,
  // le bandeau d'avertissement ne doit pas pouvoir s'éteindre).
  const [viewError, setViewError] = React.useState<string | null>(null);
  const toggleViewAsOwner = async (on: boolean) => {
    setViewError(null);
    const res = await setViewAsOwner(on);
    if (!res.ok) {
      setViewError(res.error);
      return;
    }
    // Retour à la racine du dashboard : en entrant dans le mode depuis un
    // onglet admin (Sites, Contenu…), rester sur place déclencherait le
    // redirect serveur de la page — autant partir d'un écran de tenant.
    router.push("/dashboard");
    router.refresh();
  };

  const toggleClosed = async (v: boolean) => {
    setPending(true);
    await updatePizzeriaConfig({ forceClosed: v });
    setPending(false);
    router.refresh();
  };

  // « Revoir le guide » : seulement si un tuto a existé et n'est plus affiché
  // (masqué ou terminé) — sinon la checklist est déjà à l'écran.
  const tour = config.onboardingTour;
  const restartGuide = async () => {
    await restartTour();
    router.refresh();
  };
  const onRestartTour = tour && (tour.dismissed_at || tour.completed_at) ? restartGuide : undefined;

  return (
    <div style={{ background: "var(--cream-100)", minHeight: "100vh", fontFamily: "var(--font-text)" }}>
      <div style={{ display: "flex", minHeight: "100vh" }}>
        <aside
          className="dash-sidebar"
          style={{
            width: 232,
            flex: "none",
            background: "var(--ink-900)",
            color: "var(--cream-100)",
            flexDirection: "column",
            padding: "22px 16px",
            position: "sticky",
            top: 0,
            height: "100dvh",
          }}
        >
          <Link href="/dashboard" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "inherit", padding: "4px 8px 22px" }}>
            <span style={{ display: "inline-flex" }}><ForneriaLogo height={19} /></span>
          </Link>
          {/* Seule la liste défile quand l'écran est trop bas : le logo et le
              bloc compte restent en place. Pas d'overflow sur l'aside lui-même,
              il rognerait le menu du compte, qui s'ouvre vers le haut. Les
              marges négatives collent la barre de défilement au bord. */}
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", margin: "0 -16px 12px", padding: "0 16px", scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.2) transparent" }}>
            <NavLinks activeId={activeId} isPlatformAdmin={isPlatformAdmin} sections={sections} navBadges={navBadges} />
          </div>
          <AccountBlock config={config} pizzerias={pizzerias} clientSites={clientSites} isPlatformAdmin={isPlatformAdmin} viewAsOwner={viewAsOwner} onSwitch={switchTo} onViewAsOwner={toggleViewAsOwner} onSignOut={signOut} onRestartTour={onRestartTour} />
        </aside>

        {navOpen && (
          <>
            <div onClick={() => setNavOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(20,18,16,0.5)", zIndex: 70 }} />
            <aside
              style={{
                position: "fixed",
                top: 0,
                bottom: 0,
                left: 0,
                zIndex: 71,
                width: "min(300px, 85vw)",
                background: "var(--ink-900)",
                color: "var(--cream-100)",
                display: "flex",
                flexDirection: "column",
                padding: "22px 16px",
                paddingBottom: "calc(16px + var(--safe-b))",
                overflowY: "auto",
                boxShadow: "var(--shadow-lg)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 8px 18px" }}>
                <span style={{ display: "inline-flex" }}><ForneriaLogo height={19} /></span>
                <button
                  type="button"
                  onClick={() => setNavOpen(false)}
                  aria-label="Fermer le menu"
                  style={{ border: "none", background: "transparent", color: "var(--stone-300)", cursor: "pointer", padding: 6, display: "inline-flex" }}
                >
                  <X size={20} />
                </button>
              </div>
              <NavLinks activeId={activeId} isPlatformAdmin={isPlatformAdmin} sections={sections} navBadges={navBadges} onNavigate={() => setNavOpen(false)} />
              <Link href={`/${config.slug}`} target="_blank" rel="noopener" onClick={() => setNavOpen(false)} style={{ ...navLinkStyle(false), marginTop: 4 }}>
                <ExternalLink size={18} /> Voir la vitrine
              </Link>
              <AccountBlock config={config} pizzerias={pizzerias} clientSites={clientSites} isPlatformAdmin={isPlatformAdmin} viewAsOwner={viewAsOwner} onSwitch={switchTo} onViewAsOwner={toggleViewAsOwner} onSignOut={signOut} onRestartTour={onRestartTour} />
            </aside>
          </>
        )}

        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <header className="dash-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, borderBottom: "1px solid var(--border-hair)", background: "var(--cream-50)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <span className="forn-mobile-only" style={{ display: "inline-flex" }}>
                <IconButton variant="soft" label="Menu" onClick={() => setNavOpen(true)}>
                  <MenuIcon size={19} />
                </IconButton>
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="forn-desktop-only" style={{ fontSize: 13, color: "var(--text-muted)", fontFamily: "var(--font-text)" }}>Buongiorno 👋</div>
                <h1 style={{ margin: "2px 0 0", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: "clamp(19px, 5.5vw, 26px)", color: "var(--ink-900)" }}>{title}</h1>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <span
                className="forn-desktop-only"
                title="Calculé automatiquement selon tes horaires"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "7px 12px",
                  borderRadius: "var(--radius-pill)",
                  background: openNow ? "var(--basil-50)" : "var(--cream-200)",
                  color: openNow ? "var(--basil-600)" : "var(--stone-600)",
                  fontFamily: "var(--font-text)",
                  fontSize: 13,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: openNow ? "var(--basil-500)" : "var(--stone-400)" }} />
                {openNow ? "Ouverte" : config.forceClosed ? "Fermée (manuel)" : activeClosure(config) ? "Fermée (congés)" : "Fermée"}
              </span>
              {sections.includes("commandes") && (
                <span className="forn-desktop-only" style={{ display: "inline-flex" }}>
                  <Switch checked={!!config.forceClosed} onChange={toggleClosed} label="Fermeture except." disabled={pending} />
                </span>
              )}
              <PrintStation pizzeriaId={config.id} enabled={config.posPrint} />
              {assistantEnabled && <AssistantButton open={assistant.open} onToggle={() => assistant.setOpen(!assistant.open)} />}
              <Link href={`/${config.slug}`} target="_blank" rel="noopener" style={{ textDecoration: "none" }}>
                <IconButton variant="soft" label="Voir la vitrine">
                  <ExternalLink size={18} />
                </IconButton>
              </Link>
            </div>
          </header>
          {viewError && (
            <AdminBanner style={{ margin: "14px 16px 0", marginBottom: 0 }}>{viewError}</AdminBanner>
          )}
          {foreignSite === "client" && (
            <AdminBanner style={{ margin: "14px 16px 0", marginBottom: 0 }}>
              Tu es sur le site d&apos;un client ({config.name}) — toute modification est réelle et visible en ligne.
            </AdminBanner>
          )}
          {subscription && <SubscriptionBanner access={subscription} />}
          <main className="dash-main" style={{ maxWidth: 1600, width: "100%", margin: "0 auto", boxSizing: "border-box" }}>{children}</main>
          {role === "owner" && <OnboardingChecklist config={config} hidden={assistant.open} />}
        </div>
        {assistantEnabled && <AssistantPanel chat={assistant} sections={sections} setupInProgress={role === "owner" && isTourActive(config.onboardingTour)} />}
      </div>
    </div>
  );
}
