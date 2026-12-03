"use client";
/**
 * Forneria — site vitrine marketing (landing one-page).
 * Vend la solution SaaS aux pizzerias. Styles inline + variables CSS (globals.css).
 */
import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Globe,
  ShoppingBag,
  CreditCard,
  CalendarCheck,
  Monitor,
  Activity,
  Sparkles,
  Palette,
  BarChart3,
  Check,
  X as XIcon,
  ChevronDown,
  ArrowRight,
  UserPlus,
  Settings2,
  Rocket,
  Menu,
  Users,
  Download,
  Phone,
  Mail,
} from "lucide-react";
import posthog from "posthog-js";
import { Button, Card, Badge, Rating, Avatar } from "../ui";
import ForneriaLogo from "../ForneriaLogo";
import { RoiSimulator } from "./RoiSimulator";
import { vocab, type Cuisine, type CuisineVocab } from "@/lib/forneria/cuisines";
import { BOOKING_URL, CONTACT_EMAIL, FAQ, LANDING_COPY, type LandingCopy } from "@/lib/forneria/marketing";
import { STANCER_FEE_LABEL } from "@/lib/forneria/stancer-fees";
import type { PublicTestimonial } from "@/lib/forneria/testimonials";
import type { BlogPostRow } from "@/lib/forneria/blog";
import { BlogCard } from "./BlogCard";

const MAXW = 1120;

/* ------------------------------------------------- contexte de la verticale */

// La landing existe en 5 verticales (home pizzeria + /burger /tacos /asiatique
// /healthy) : même structure, copy et mockups déclinés. Le contexte évite de
// threader cuisine/copy dans chaque pièce interne.
type LandingCtxValue = { cuisine: Cuisine; copy: LandingCopy; v: CuisineVocab; signupHref: string };
const LandingCtx = React.createContext<LandingCtxValue>({
  cuisine: "pizzeria",
  copy: LANDING_COPY.pizzeria,
  v: vocab("pizzeria"),
  signupHref: "/signup",
});
const useLanding = () => React.useContext(LandingCtx);

/* ------------------------------------------------------------------ données */

const featuresFor = (copy: LandingCopy, v: CuisineVocab): { icon: React.ReactNode; title: string; text: string }[] => [
  {
    icon: <ShoppingBag size={22} />,
    title: "Commande en ligne",
    text: "Suppléments, boissons et desserts proposés à chaque commande — le panier monte tout seul. À emporter en click & collect, en livraison ou sur place.",
  },
  {
    icon: <Activity size={22} />,
    title: `Suivi & ${v.workload.toLowerCase()}`,
    text: copy.featureWorkloadText,
  },
  {
    icon: <CreditCard size={22} />,
    title: "Paiement en ligne",
    text: `Tes clients paient par carte, les fonds arrivent directement sur ton compte via Stancer. 0 commission Forneria — juste les frais bancaires Stancer (${STANCER_FEE_LABEL}/paiement), parmi les plus bas du marché.`,
  },
  {
    icon: <Monitor size={22} />,
    title: "Écran cuisine (KDS)",
    text: "Toutes les commandes en direct sur un écran dédié, avec alerte sonore à chaque nouvelle commande. Fini le cahier.",
  },
  {
    icon: <CalendarCheck size={22} />,
    title: "Réservation de table",
    text: "Réservations en ligne avec disponibilité en temps réel, services midi / soir et gestion de la capacité.",
  },
  {
    icon: <Globe size={22} />,
    title: "Vitrine sur-mesure",
    text: copy.featureVitrineText,
  },
  {
    icon: <Sparkles size={22} />,
    title: "Photos par IA",
    text: copy.featureAiPhotoText,
  },
  {
    icon: <Palette size={22} />,
    title: "Ta marque, ton domaine",
    text: "Couleurs, typographie, logo, photos et nom de domaine perso : ton site te ressemble, sans une ligne de code.",
  },
  {
    icon: <BarChart3 size={22} />,
    title: "Pilotage & caisse",
    text: "Chiffre d'affaires, panier moyen, best-sellers en un coup d'œil. Connexion à la caisse SumUp POS Pro en finalisation.",
  },
];

const STEPS: { icon: React.ReactNode; title: string; text: string }[] = [
  {
    icon: <UserPlus size={20} />,
    title: "Inscris-toi",
    text: "Crée ton compte en 2 minutes. Un menu de démo est déjà prêt pour démarrer tout de suite.",
  },
  {
    icon: <Settings2 size={20} />,
    title: "Configure ton resto",
    text: "Ta carte, tes horaires, tes modes de retrait, tes couleurs — tout depuis le tableau de bord.",
  },
  {
    icon: <Rocket size={20} />,
    title: "Vends",
    text: "Partage ton site (ou ton domaine perso). Les commandes tombent, s'impriment et s'affichent en cuisine.",
  },
];

type Plan = {
  name: string;
  price: string;
  tagline: string;
  highlight: boolean;
  cta: string;
  features: { label: string; included: boolean }[];
};

/** Un seul plan, tout compris — pas de paliers, pas d'options cachées. */
const plansFor = (copy: LandingCopy): Plan[] => [
  {
    name: "Forneria",
    price: "79",
    tagline: "Toute la machine : vendre, encaisser, produire.",
    highlight: true,
    cta: "Créer mon site",
    features: [
      { label: "Site multi-pages personnalisable (carte, concept, couleurs, logo, photos)", included: true },
      { label: "Nom de domaine personnalisé & certificat SSL inclus", included: true },
      { label: "Commande en ligne (emporter, livraison, sur place)", included: true },
      { label: `Paiement en ligne Stancer — 0 commission Forneria (frais bancaires ${STANCER_FEE_LABEL})`, included: true },
      { label: "Réservation de table en temps réel", included: true },
      { label: "Écran cuisine (KDS) + alerte sonore", included: true },
      { label: "Impression automatique des tickets (CloudPRNT)", included: true },
      { label: copy.pricingAiPhotoLabel, included: true },
      { label: "Statistiques & connexion caisse (SumUp, à venir)", included: true },
    ],
  },
];

/* ------------------------------------------------------------------ pièces */

const NAV_LINKS = [
  { label: "Fonctionnalités", href: "#fonctionnalites" },
  { label: "Simulateur", href: "#simulateur" },
  { label: "Tarifs", href: "#tarifs" },
  { label: "FAQ", href: "#faq" },
  { label: "Contact", href: "#contact" },
  // Route, pas ancre : le rendu bascule sur <Link> (même règle que le footer).
  { label: "Blog", href: "/blog" },
];

const navLinkStyle: React.CSSProperties = {
  fontFamily: "var(--font-text)",
  fontWeight: 600,
  fontSize: 14.5,
  color: "var(--ink-700)",
  textDecoration: "none",
};

function Header() {
  const { signupHref } = useLanding();
  const [open, setOpen] = React.useState(false);
  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 40,
        background: "rgba(248,241,226,0.94)",
        backdropFilter: "blur(10px)",
        borderBottom: "1px solid var(--border-hair)",
      }}
    >
      <div
        style={{
          maxWidth: MAXW,
          margin: "0 auto",
          padding: "14px 24px",
          display: "flex",
          alignItems: "center",
          gap: 16,
        }}
      >
        <Link href="/" aria-label="Forneria — accueil" style={{ color: "var(--ink-900)", textDecoration: "none", display: "inline-flex" }}>
          <ForneriaLogo height={22} />
        </Link>
        {/* nav desktop */}
        <nav
          className="fr-nav-desktop"
          style={{
            marginLeft: "auto",
            gap: 26,
            alignItems: "center",
          }}
        >
          {NAV_LINKS.map((l) =>
            l.href.startsWith("#") ? (
              <a key={l.href} href={l.href} className="fr-navlink" style={navLinkStyle}>
                {l.label}
              </a>
            ) : (
              <Link key={l.href} href={l.href} className="fr-navlink" style={navLinkStyle}>
                {l.label}
              </Link>
            )
          )}
          <Link href="/login" className="fr-navlink" style={navLinkStyle}>
            Connexion
          </Link>
          <Link href={signupHref} style={{ textDecoration: "none" }}>
            <Button variant="primary" size="sm" style={{ whiteSpace: "nowrap" }}>
              Créer mon site
            </Button>
          </Link>
        </nav>
        {/* burger mobile */}
        <button
          type="button"
          className="fr-nav-burger"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
          style={{
            marginLeft: "auto",
            width: 40,
            height: 40,
            alignItems: "center",
            justifyContent: "center",
            background: "transparent",
            border: "1px solid var(--border-hair)",
            borderRadius: "var(--radius-md)",
            color: "var(--ink-900)",
            cursor: "pointer",
          }}
        >
          {open ? <XIcon size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {/* panneau mobile */}
      {open && (
        <nav
          className="fr-nav-panel"
          style={{
            borderTop: "1px solid var(--border-hair)",
            padding: "8px 24px 18px",
            flexDirection: "column",
          }}
        >
          {NAV_LINKS.map((l) => {
            const style = {
              ...navLinkStyle,
              fontSize: 16,
              padding: "12px 0",
              borderBottom: "1px solid var(--border-hair)",
            };
            return l.href.startsWith("#") ? (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} style={style}>
                {l.label}
              </a>
            ) : (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} style={style}>
                {l.label}
              </Link>
            );
          })}
          <Link
            href="/login"
            onClick={() => setOpen(false)}
            style={{ ...navLinkStyle, fontSize: 16, padding: "12px 0" }}
          >
            Connexion
          </Link>
          <Link href={signupHref} style={{ textDecoration: "none", marginTop: 6 }}>
            <Button variant="primary" size="md" fullWidth>
              Créer mon site
            </Button>
          </Link>
        </nav>
      )}
    </header>
  );
}

function Hero() {
  const { copy, signupHref } = useLanding();
  return (
    <section
      style={{
        position: "relative",
        overflow: "hidden",
        background:
          "radial-gradient(circle at 82% 12%, var(--cream-50) 0%, var(--cream-100) 42%, var(--cream-200) 100%)",
      }}
    >
      <style>{`
        .fr-hero{display:grid;grid-template-columns:1fr;gap:clamp(36px,6vw,64px);align-items:center;text-align:center}
        .fr-hero-row{justify-content:center}
        .fr-hero-copy{margin:22px auto 0}
        @media (min-width:920px){
          .fr-hero{grid-template-columns:1.15fr 1fr;text-align:left}
          .fr-hero-row{justify-content:flex-start}
          .fr-hero-copy{margin:22px 0 0}
        }
      `}</style>
      <div
        style={{
          maxWidth: MAXW,
          margin: "0 auto",
          padding: "clamp(48px,8vw,104px) 24px clamp(40px,7vw,88px)",
        }}
      >
        <div className="fr-hero">
          <div>
        <div
          style={{
            fontFamily: "var(--font-display)",
            textTransform: "uppercase",
            letterSpacing: "0.18em",
            fontSize: 13,
            color: "var(--tomato-500)",
            fontWeight: 500,
          }}
        >
          {copy.heroEyebrow}
        </div>
        <h1
          style={{
            margin: "14px 0 0",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            textTransform: "uppercase",
            fontSize: "clamp(32px,4.6vw,52px)",
            lineHeight: 1.02,
            color: "var(--ink-900)",
            letterSpacing: "-0.01em",
          }}
        >
          {copy.heroH1[0]}
          <br />
          {copy.heroH1[1]}
        </h1>
        <p
          className="fr-hero-copy"
          style={{
            maxWidth: 600,
            fontFamily: "var(--font-text)",
            fontSize: "clamp(17px,2vw,20px)",
            lineHeight: 1.6,
            color: "var(--text-body)",
          }}
        >
          En ligne, le dessert et la boisson sont proposés à chaque commande — +15&nbsp;% de panier en moyenne. Forneria
          encaisse ce que le téléphone laisse filer.
        </p>
        <div
          className="fr-hero-row"
          style={{
            display: "flex",
            gap: 14,
            flexWrap: "wrap",
            marginTop: 30,
          }}
        >
          <Link href={signupHref} style={{ textDecoration: "none" }}>
            <Button variant="primary" size="lg" iconRight={<ArrowRight size={18} />}>
              Créer mon site
            </Button>
          </Link>
          <a href="#simulateur" style={{ textDecoration: "none" }}>
            <Button variant="outline" size="lg">
              Calculer ce que tu laisses filer
            </Button>
          </a>
        </div>
        <div
          className="fr-hero-row"
          style={{
            marginTop: 26,
            display: "flex",
            gap: "10px 26px",
            flexWrap: "wrap",
            fontFamily: "var(--font-text)",
            fontSize: 14.5,
            color: "var(--text-muted)",
          }}
        >
          {["14 jours d'essai gratuit", "Sans engagement", "0 commission Forneria"].map((t) => (
            <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Check size={16} style={{ color: "var(--basil-500)" }} /> {t}
            </span>
          ))}
        </div>
          </div>
          <UpsellMockup />
        </div>
      </div>
    </section>
  );
}

/**
 * Mockup du hero : la vente additionnelle en action. Une commande de deux
 * articles, et les suggestions — supplément, boisson, dessert — qu'on ajoute
 * d'un tap. Le panier monte sous les yeux du visiteur : c'est l'argument n° 1
 * (« au téléphone, personne ne vend le tiramisu ») rendu tangible.
 */
const upsellEur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €`;

function UpsellMockup() {
  const { copy } = useLanding();
  const [added, setAdded] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(copy.upsellItems.map((it) => [it.key, true])),
  );
  const extra = copy.upsellItems.reduce((sum, it) => sum + (added[it.key] ? it.price : 0), 0);

  return (
    <div
      style={{
        width: "100%",
        maxWidth: 400,
        margin: "0 auto",
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-lg)",
        overflow: "hidden",
        textAlign: "left",
      }}
    >
      <div style={{ padding: "16px 18px 12px", borderBottom: "1px solid var(--border-hair)" }}>
        <PanelLabel>Commande en ligne</PanelLabel>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
            fontFamily: "var(--font-text)",
            fontSize: 14.5,
            fontWeight: 600,
            color: "var(--ink-900)",
          }}
        >
          <span>{copy.upsellBase.label}</span>
          <span>{upsellEur(copy.upsellBase.price)}</span>
        </div>
      </div>

      <div style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 4 }}>
        <PanelLabel>Et avec ça ?</PanelLabel>
        {copy.upsellItems.map((it) => {
          const on = !!added[it.key];
          return (
            <button
              key={it.key}
              type="button"
              onClick={() => setAdded((a) => ({ ...a, [it.key]: !a[it.key] }))}
              aria-pressed={on}
              aria-label={`${on ? "Retirer" : "Ajouter"} ${it.label} (${upsellEur(it.price)})`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                width: "100%",
                padding: "8px 0",
                background: "transparent",
                border: "none",
                borderBottom: "1px solid var(--border-hair)",
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span
                  style={{
                    fontFamily: "var(--font-text)",
                    fontWeight: 600,
                    fontSize: 14,
                    color: "var(--ink-900)",
                  }}
                >
                  {it.label}
                </span>
                <span
                  style={{
                    fontFamily: "var(--font-text)",
                    fontSize: 11.5,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--text-subtle)",
                  }}
                >
                  {it.cat}
                </span>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flex: "none" }}>
                <span
                  style={{
                    fontFamily: "var(--font-text)",
                    fontWeight: 600,
                    fontSize: 13.5,
                    color: on ? "var(--basil-500)" : "var(--text-muted)",
                  }}
                >
                  +{upsellEur(it.price)}
                </span>
                <span
                  aria-hidden
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: "var(--font-text)",
                    fontWeight: 700,
                    fontSize: 15,
                    lineHeight: 1,
                    background: on ? "var(--basil-500)" : "transparent",
                    border: on ? "1.5px solid var(--basil-500)" : "1.5px solid var(--tomato-500)",
                    color: on ? "var(--cream-50)" : "var(--tomato-600)",
                    transition: "background var(--dur-base) var(--ease-out)",
                  }}
                >
                  {on ? <Check size={15} /> : "+"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div
        style={{
          padding: "14px 18px 16px",
          background: "var(--cream-50)",
          borderTop: "1px solid var(--border-hair)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <span style={{ fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-body)" }}>
          Panier{" "}
          {extra > 0 && (
            <s style={{ color: "var(--text-subtle)" }}>{upsellEur(copy.upsellBase.price)}</s>
          )}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 22,
              color: "var(--ink-900)",
            }}
          >
            {upsellEur(copy.upsellBase.price + extra)}
          </span>
          {extra > 0 && (
            <span
              style={{
                fontFamily: "var(--font-text)",
                fontWeight: 700,
                fontSize: 13,
                padding: "3px 10px",
                borderRadius: "var(--radius-pill)",
                background: "var(--basil-500)",
                color: "var(--cream-50)",
              }}
            >
              +{upsellEur(extra)}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

/**
 * Traite frontalement l'objection n° 1 entendue en prospection : « pas
 * besoin, j'ai mes habitués ». On ne vend pas un site (personne n'en veut),
 * on montre le manque à gagner — téléphone vs en ligne, jamais méprisant
 * pour le téléphone : il continue, Forneria vient en plus.
 */
const compareFor = (copy: LandingCopy): { title: string; highlight: boolean; rows: string[] }[] => [
  {
    title: "La commande au téléphone",
    highlight: false,
    rows: [
      "On note, on raccroche — personne n'a le temps de proposer le dessert",
      copy.compareErrorRow,
      "La commande jamais récupérée part à la poubelle : elle n'était pas payée",
      "Le client raccroche, et tu ne sais rien de lui — aucun contact, aucun fichier",
    ],
  },
  {
    title: "La même commande, en ligne",
    highlight: true,
    rows: [
      "Suppléments, boissons et desserts proposés à chaque commande : +15 % de panier en moyenne",
      "La commande arrive écrite par le client, et payée d'avance",
      copy.compareCapacityRow,
      "Chaque commande enrichit ton fichier client — tes clients sont à toi, pas à une plateforme",
    ],
  },
];

function Compare() {
  const { copy } = useLanding();
  return (
    <Section
      eyebrow="« J'ai mes habitués »"
      title="Justement : ils commandent la même chose depuis trois ans."
      intro="Ton téléphone continue de sonner, et c'est très bien. Mais personne ne leur a jamais proposé un dessert. Chaque commande qui passe en ligne rapporte plus — sans que personne n'y passe une seconde."
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
          gap: 22,
          maxWidth: 880,
          margin: "0 auto",
        }}
      >
        {compareFor(copy).map((col) => (
          <Card
            key={col.title}
            padding="lg"
            style={{
              border: col.highlight ? "1.5px solid var(--tomato-500)" : "1px solid var(--border-hair)",
              boxShadow: col.highlight ? "var(--shadow-lg)" : "var(--shadow-sm)",
              opacity: col.highlight ? 1 : 0.92,
            }}
          >
            <h3
              style={{
                margin: "0 0 16px",
                fontFamily: "var(--font-display)",
                fontWeight: 600,
                textTransform: "uppercase",
                fontSize: 20,
                color: col.highlight ? "var(--tomato-600)" : "var(--ink-700)",
              }}
            >
              {col.title}
            </h3>
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
              {col.rows.map((row) => (
                <li
                  key={row}
                  style={{
                    display: "flex",
                    gap: 10,
                    alignItems: "flex-start",
                    fontFamily: "var(--font-text)",
                    fontSize: 15.5,
                    lineHeight: 1.55,
                    color: col.highlight ? "var(--text-body)" : "var(--text-muted)",
                  }}
                >
                  {col.highlight ? (
                    <Check size={17} style={{ color: "var(--basil-500)", flex: "none", marginTop: 3 }} />
                  ) : (
                    <XIcon size={17} style={{ color: "var(--tomato-500)", flex: "none", marginTop: 3 }} />
                  )}
                  {row}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </Section>
  );
}

function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
  bg,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
  bg?: string;
}) {
  return (
    <section id={id} style={{ background: bg || "transparent", scrollMarginTop: 72 }}>
      <div style={{ maxWidth: MAXW, margin: "0 auto", padding: "clamp(56px,8vw,104px) 24px" }}>
        <div style={{ textAlign: "center", maxWidth: 660, margin: "0 auto 48px" }}>
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 500,
              textTransform: "uppercase",
              letterSpacing: "0.18em",
              fontSize: 13,
              color: "var(--tomato-500)",
              marginBottom: 12,
            }}
          >
            {eyebrow}
          </div>
          <h2
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "-0.01em",
              lineHeight: 1.05,
              fontSize: "clamp(30px,3.6vw,48px)",
              color: "var(--ink-900)",
            }}
          >
            {title}
          </h2>
          {intro && (
            <p
              style={{
                margin: "16px auto 0",
                maxWidth: 560,
                fontFamily: "var(--font-text)",
                fontSize: 17,
                lineHeight: 1.6,
                color: "var(--text-body)",
              }}
            >
              {intro}
            </p>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

function Testimonials({ testimonials }: { testimonials: PublicTestimonial[] }) {
  const { copy } = useLanding();
  const items = testimonials.length ? testimonials : copy.fallbackTestimonials;
  return (
    <Section eyebrow="Ils l'ont fait" title="Ça marche déjà chez eux">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
          gap: 24,
          maxWidth: 880,
          margin: "0 auto",
        }}
      >
        {items.map((t) => (
          <Card key={t.pizzeria} padding="lg" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "-0.01em",
                  lineHeight: 1.05,
                  fontSize: "clamp(36px, 5vw, 52px)",
                  color: "var(--tomato-600)",
                }}
              >
                {t.metric}
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontFamily: "var(--font-text)",
                  fontSize: 14,
                  color: "var(--text-subtle)",
                }}
              >
                {t.metricLabel}
              </div>
            </div>
            <blockquote
              style={{
                margin: 0,
                fontFamily: "var(--font-text)",
                fontSize: 16.5,
                lineHeight: 1.6,
                color: "var(--text-body)",
                flex: 1,
              }}
            >
              « {t.quote} »
            </blockquote>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Rating value={5} />
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Avatar name={t.author ?? t.pizzeria} src={t.logo} size="sm" />
                <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5 }}>
                  {t.author && (
                    <>
                      <span style={{ fontWeight: 600, color: "var(--ink-900)" }}>{t.author}</span>
                      <span style={{ color: "var(--text-muted)" }}> — </span>
                    </>
                  )}
                  {t.url ? (
                    <a
                      href={t.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontWeight: 600,
                        color: "var(--tomato-600)",
                        textDecoration: "underline",
                        textUnderlineOffset: 3,
                      }}
                    >
                      {t.pizzeria}
                    </a>
                  ) : (
                    <span style={{ color: "var(--text-muted)" }}>{t.pizzeria}</span>
                  )}
                  {t.city && <span style={{ color: "var(--text-muted)" }}>, {t.city}</span>}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </Section>
  );
}

function Features() {
  const { copy, v } = useLanding();
  return (
    <Section
      id="fonctionnalites"
      eyebrow="Tout est inclus"
      title={copy.featuresTitle}
      intro="Forneria couvre toute la chaîne : faire venir le client, prendre la commande, encaisser et produire en cuisine."
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))",
          gap: 22,
        }}
      >
        {featuresFor(copy, v).map((f) => (
          <Card key={f.title} hover padding="lg">
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: "var(--radius-md)",
                background: "var(--tomato-50)",
                color: "var(--tomato-600)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 16,
              }}
            >
              {f.icon}
            </div>
            <h3
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.01em",
                fontSize: 20,
                color: "var(--ink-900)",
              }}
            >
              {f.title}
            </h3>
            <p
              style={{
                margin: "10px 0 0",
                fontFamily: "var(--font-text)",
                fontSize: 15,
                lineHeight: 1.6,
                color: "var(--text-body)",
              }}
            >
              {f.text}
            </p>
          </Card>
        ))}
      </div>
    </Section>
  );
}

/* ------------------------------------------- zoom : les fonctionnalités en détail */

/** Bande « texte d'un côté, mockup de l'autre » — réutilisable pour chaque zoom.
 * tone="tomato" : fond rouge tomate (celui des boutons) avec texte clair. */
function Spotlight({
  eyebrow,
  title,
  text,
  bullets,
  cta,
  flip,
  tone,
  children,
}: {
  eyebrow: string;
  title: string;
  text: string;
  bullets: string[];
  cta?: { label: string; href: string };
  flip?: boolean;
  tone?: "tomato";
  children: React.ReactNode;
}) {
  const onTomato = tone === "tomato";
  return (
    <section style={{ background: onTomato ? "var(--tomato-500)" : "transparent" }}>
      <div style={{ maxWidth: MAXW, margin: "0 auto", padding: "clamp(56px,8vw,96px) 24px" }}>
        <div className={`fr-spot${flip ? " fr-spot-flip" : ""}`}>
          <div className="fr-spot-text">
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 500,
                textTransform: "uppercase",
                letterSpacing: "0.18em",
                fontSize: 13,
                color: onTomato ? "var(--amber-400)" : "var(--tomato-500)",
                marginBottom: 12,
              }}
            >
              {eyebrow}
            </div>
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "-0.01em",
                lineHeight: 1.05,
                fontSize: "clamp(28px,3.2vw,42px)",
                color: onTomato ? "var(--cream-50)" : "var(--ink-900)",
              }}
            >
              {title}
            </h2>
            <p
              style={{
                margin: "16px 0 0",
                fontFamily: "var(--font-text)",
                fontSize: 16.5,
                lineHeight: 1.65,
                color: onTomato ? "var(--cream-100)" : "var(--text-body)",
              }}
            >
              {text}
            </p>
            <ul style={{ listStyle: "none", margin: "22px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 11 }}>
              {bullets.map((b) => (
                <li
                  key={b}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    fontFamily: "var(--font-text)",
                    fontSize: 15,
                    lineHeight: 1.5,
                    color: onTomato ? "var(--cream-100)" : "var(--text-body)",
                  }}
                >
                  <Check size={17} style={{ color: onTomato ? "var(--amber-400)" : "var(--basil-500)", flex: "none", marginTop: 2 }} />
                  {b}
                </li>
              ))}
            </ul>
            {cta && (
              <Link
                href={cta.href}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 24,
                  fontFamily: "var(--font-text)",
                  fontWeight: 600,
                  fontSize: 15,
                  color: onTomato ? "var(--cream-50)" : "var(--tomato-600)",
                  textDecoration: onTomato ? "underline" : "none",
                  textUnderlineOffset: 4,
                }}
              >
                {cta.label} <ArrowRight size={16} />
              </Link>
            )}
          </div>
          <div className="fr-spot-mock" style={{ minWidth: 0 }}>{children}</div>
        </div>
      </div>
    </section>
  );
}

/* --- mockup : studio de personnalisation de la vitrine --- */

const BRAND_SWATCHES = [
  { name: "Tomate", hex: "#C63D26" },
  { name: "Basilic", hex: "#3A7D44" },
  { name: "Océan", hex: "#2E5E8C" },
  { name: "Aubergine", hex: "#7A3B5E" },
];

const FONT_PRESETS = [
  { key: "trattoria", label: "Trattoria", display: "var(--font-oswald)", text: "var(--font-hanken)", upper: true },
  { key: "elegante", label: "Élégante", display: "var(--font-playfair)", text: "var(--font-lora)", upper: false },
  { key: "moderne", label: "Moderne", display: "var(--font-poppins)", text: "var(--font-inter)", upper: false },
  { key: "caractere", label: "Caractère", display: "var(--font-bebas)", text: "var(--font-work)", upper: true },
];

const PRESET_PAGES = ["Accueil", "La carte", "Le concept", "Infos pratiques", "L'équipe", "Réserver"];

function PanelLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontFamily: "var(--font-text)",
        fontWeight: 700,
        fontSize: 10.5,
        textTransform: "uppercase",
        letterSpacing: "0.12em",
        color: "var(--text-subtle)",
        marginBottom: 8,
      }}
    >
      {children}
    </div>
  );
}

function VitrineMockup() {
  const { copy } = useLanding();
  const [brandIdx, setBrandIdx] = React.useState(0);
  const [fontIdx, setFontIdx] = React.useState(0);
  const brand = BRAND_SWATCHES[brandIdx];
  const font = FONT_PRESETS[fontIdx];
  const upper = font.upper ? ("uppercase" as const) : ("none" as const);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(148px, 172px) 1fr",
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-lg)",
        overflow: "hidden",
      }}
    >
      {/* panneau de réglages */}
      <div
        style={{
          borderRight: "1px solid var(--border-hair)",
          background: "var(--cream-50)",
          padding: "16px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div>
          <PanelLabel>Couleur</PanelLabel>
          <div style={{ display: "flex", gap: 8 }}>
            {BRAND_SWATCHES.map((s, i) => (
              <button
                key={s.name}
                type="button"
                onClick={() => setBrandIdx(i)}
                aria-label={`Couleur ${s.name}`}
                title={s.name}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: "50%",
                  border: "none",
                  cursor: "pointer",
                  background: s.hex,
                  boxShadow: i === brandIdx ? `0 0 0 2px var(--cream-50), 0 0 0 4px ${s.hex}` : "none",
                  transition: "box-shadow var(--dur-base) var(--ease-out)",
                }}
              />
            ))}
          </div>
        </div>
        <div>
          <PanelLabel>Typographie</PanelLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {FONT_PRESETS.map((p, i) => {
              const on = i === fontIdx;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setFontIdx(i)}
                  style={{
                    cursor: "pointer",
                    textAlign: "left",
                    padding: "5px 10px",
                    borderRadius: "var(--radius-pill)",
                    border: `1px solid ${on ? "var(--ink-900)" : "var(--border-hair)"}`,
                    background: on ? "var(--ink-900)" : "var(--surface-card)",
                    color: on ? "var(--cream-50)" : "var(--ink-800)",
                    fontFamily: p.display,
                    fontSize: 12.5,
                    letterSpacing: "0.02em",
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <PanelLabel>Pages incluses</PanelLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {PRESET_PAGES.map((p) => (
              <span
                key={p}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontFamily: "var(--font-text)",
                  fontSize: 12,
                  color: "var(--text-body)",
                }}
              >
                <Check size={13} style={{ color: "var(--basil-500)", flex: "none" }} /> {p}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* aperçu du site */}
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* barre navigateur */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "9px 12px",
            borderBottom: "1px solid var(--border-hair)",
            background: "var(--cream-50)",
          }}
        >
          <span style={{ display: "flex", gap: 4 }}>
            {["#e8695a", "#e5b34c", "#7fb069"].map((c) => (
              <span key={c} style={{ width: 8, height: 8, borderRadius: "50%", background: c }} />
            ))}
          </span>
          <span
            style={{
              flex: 1,
              maxWidth: 190,
              padding: "3px 10px",
              borderRadius: "var(--radius-pill)",
              background: "var(--cream-200)",
              fontFamily: "var(--font-text)",
              fontSize: 10.5,
              color: "var(--text-muted)",
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            {copy.vitrine.domain}
          </span>
        </div>
        {/* mini site */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "var(--cream-100)" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 14px",
              background: "var(--surface-card)",
              borderBottom: "1px solid var(--border-hair)",
            }}
          >
            <span
              style={{
                fontFamily: font.display,
                fontWeight: 700,
                textTransform: upper,
                fontSize: 13,
                color: "var(--ink-900)",
                whiteSpace: "nowrap",
              }}
            >
              {copy.demoName}
            </span>
            <span
              style={{
                marginLeft: "auto",
                display: "flex",
                gap: 10,
                fontFamily: font.text,
                fontSize: 9.5,
                color: "var(--text-muted)",
                whiteSpace: "nowrap",
              }}
            >
              <span>La carte</span>
              <span>Le concept</span>
              <span>Infos</span>
            </span>
          </div>
          <div
            style={{
              padding: "22px 16px",
              textAlign: "center",
              background: `linear-gradient(125deg, color-mix(in srgb, ${brand.hex} 88%, #f5c26b), ${brand.hex} 55%, color-mix(in srgb, ${brand.hex} 55%, black))`,
              transition: "background 0.35s ease",
            }}
          >
            <div
              style={{
                fontFamily: font.text,
                fontSize: 8.5,
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                color: "rgba(255,255,255,0.85)",
              }}
            >
              {copy.vitrine.category}
            </div>
            <div
              style={{
                margin: "5px 0 0",
                fontFamily: font.display,
                fontWeight: 700,
                textTransform: upper,
                fontSize: 22,
                lineHeight: 1.05,
                color: "#fff",
              }}
            >
              {copy.demoName}
            </div>
            <span
              style={{
                display: "inline-block",
                marginTop: 10,
                padding: "4px 12px",
                borderRadius: "var(--radius-pill)",
                background: "#fff",
                fontFamily: font.text,
                fontWeight: 700,
                fontSize: 9.5,
                color: brand.hex,
                transition: "color 0.35s ease",
              }}
            >
              Commander
            </span>
          </div>
          <div
            style={{
              flex: 1,
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
              padding: "12px 14px 14px",
            }}
          >
            {copy.vitrine.items.map((p) => (
              <div
                key={p.name}
                style={{
                  background: "var(--surface-card)",
                  border: "1px solid var(--border-hair)",
                  borderRadius: "var(--radius-md)",
                  padding: "9px 11px",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontFamily: font.display,
                    fontWeight: 600,
                    textTransform: upper,
                    fontSize: 11.5,
                    color: "var(--ink-900)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {p.name}
                </div>
                <div
                  style={{
                    marginTop: 3,
                    fontFamily: font.text,
                    fontWeight: 700,
                    fontSize: 10.5,
                    color: brand.hex,
                    transition: "color 0.35s ease",
                  }}
                >
                  {p.price}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* --- mockup : suivi des commandes + charge du four --- */

const KDS_STATUS = [
  { label: "Reçue", bg: "var(--tomato-50)", color: "var(--tomato-600)" },
  { label: "En préparation", bg: "color-mix(in srgb, var(--amber-400) 24%, white)", color: "var(--amber-500)" },
  { label: "Prête", bg: "var(--basil-50)", color: "var(--basil-600)" },
];

const ovenBarColor = (load: number) =>
  load >= 1 ? "var(--tomato-500)" : load >= 0.6 ? "var(--amber-400)" : "var(--basil-500)";

function CuisineMockup() {
  const { copy, v } = useLanding();
  const [statuses, setStatuses] = React.useState([2, 1, 0]);
  const advance = (i: number) =>
    setStatuses((s) => s.map((v, j) => (j === i ? (v + 1) % KDS_STATUS.length : v)));

  return (
    <div
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-lg)",
        overflow: "hidden",
      }}
    >
      {/* barre d'app cuisine */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 16px",
          background: "var(--ink-900)",
        }}
      >
        <Monitor size={14} style={{ color: "var(--amber-400)", flex: "none" }} />
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            fontSize: 12.5,
            color: "var(--cream-50)",
            whiteSpace: "nowrap",
          }}
        >
          Cuisine · {copy.demoName}
        </span>
        <span
          style={{
            marginLeft: "auto",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontFamily: "var(--font-text)",
            fontWeight: 600,
            fontSize: 10.5,
            color: "var(--cream-50)",
            whiteSpace: "nowrap",
          }}
        >
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--basil-500)" }} />
          En direct
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
        }}
      >
        {/* commandes en cours */}
        <div style={{ padding: "14px 16px", borderRight: "1px solid var(--border-hair)" }}>
          <PanelLabel>Commandes</PanelLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {copy.kdsOrders.map((o, i) => {
              const st = KDS_STATUS[statuses[i]];
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => advance(i)}
                  title="Faire avancer la commande"
                  style={{
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    textAlign: "left",
                    padding: "8px 10px",
                    background: "var(--cream-50)",
                    border: "1px solid var(--border-hair)",
                    borderRadius: "var(--radius-md)",
                  }}
                >
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span
                      style={{
                        display: "block",
                        fontFamily: "var(--font-text)",
                        fontWeight: 700,
                        fontSize: 12,
                        color: "var(--ink-900)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {o.id} · {o.name}
                    </span>
                    <span
                      style={{
                        display: "block",
                        fontFamily: "var(--font-text)",
                        fontSize: 10.5,
                        color: "var(--text-muted)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {o.detail}
                    </span>
                  </span>
                  <span
                    style={{
                      flex: "none",
                      padding: "3px 9px",
                      borderRadius: "var(--radius-pill)",
                      background: st.bg,
                      color: st.color,
                      fontFamily: "var(--font-text)",
                      fontWeight: 700,
                      fontSize: 9.5,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      whiteSpace: "nowrap",
                      transition: "background 0.25s ease, color 0.25s ease",
                    }}
                  >
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* charge du four */}
        <div style={{ padding: "14px 16px" }}>
          <PanelLabel>{v.workload}</PanelLabel>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 96, paddingTop: 14 }}>
            {copy.stationSlots.map((s) => {
              const load = s.booked / copy.stationCap;
              return (
                <div key={s.t} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
                  {load >= 1 && (
                    <span
                      style={{
                        fontFamily: "var(--font-text)",
                        fontWeight: 700,
                        fontSize: 8.5,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color: "var(--tomato-600)",
                      }}
                    >
                      Complet
                    </span>
                  )}
                  <div
                    style={{
                      width: "100%",
                      maxWidth: 26,
                      height: `${Math.round(load * 62)}px`,
                      borderRadius: "3px 3px 0 0",
                      background: ovenBarColor(load),
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 6, borderTop: "1px solid var(--border-hair)", paddingTop: 5 }}>
            {copy.stationSlots.map((s) => (
              <span
                key={s.t}
                style={{
                  flex: 1,
                  textAlign: "center",
                  fontFamily: "var(--font-text)",
                  fontSize: 8.5,
                  color: "var(--text-subtle)",
                  whiteSpace: "nowrap",
                }}
              >
                {s.t}
              </span>
            ))}
          </div>
          <p style={{ margin: "10px 0 0", fontFamily: "var(--font-text)", fontSize: 10.5, color: "var(--text-muted)" }}>
            {copy.capacityNote}
          </p>
        </div>
      </div>
    </div>
  );
}

/* --- mockup : photos par IA (avant / après) --- */

function AiScene({ after }: { after?: boolean }) {
  const { copy } = useLanding();
  // Le zoom Photos IA n'est rendu que si copy.aiAssets existe (cf. Spotlights).
  if (!copy.aiAssets) return null;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <Image
        src={after ? copy.aiAssets.after : copy.aiAssets.before}
        alt={after ? copy.aiAltAfter : copy.aiAltBefore}
        fill
        sizes="(max-width: 900px) 100vw, 540px"
        style={{ objectFit: "cover" }}
      />
      <span
        style={{
          position: "absolute",
          top: 10,
          ...(after ? { right: 12 } : { left: 12 }),
          padding: "4px 11px",
          borderRadius: "var(--radius-pill)",
          background: after ? "var(--basil-500)" : "rgba(30,30,30,0.55)",
          color: "#fff",
          fontFamily: "var(--font-text)",
          fontWeight: 700,
          fontSize: 10,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          whiteSpace: "nowrap",
        }}
      >
        {after && <Sparkles size={11} />}
        {after ? "Visuel IA" : "Ta photo"}
      </span>
    </div>
  );
}

function AiPhotoMockup() {
  const { copy } = useLanding();
  const [pos, setPos] = React.useState(55);
  return (
    <div
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-lg)",
        overflow: "hidden",
      }}
    >
      <div style={{ position: "relative", aspectRatio: "4 / 3", overflow: "hidden", touchAction: "none" }}>
        <AiScene />
        <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 0 0 ${pos}%)` }}>
          <AiScene after />
        </div>
        {/* poignée de comparaison */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `calc(${pos}% - 1px)`,
            width: 2,
            background: "rgba(255,255,255,0.9)",
            boxShadow: "0 0 8px rgba(0,0,0,0.3)",
            pointerEvents: "none",
          }}
        >
          <span
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: 30,
              height: 30,
              borderRadius: "50%",
              background: "#fff",
              boxShadow: "var(--shadow-md)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "var(--font-text)",
              fontWeight: 700,
              fontSize: 12,
              color: "var(--ink-800)",
              letterSpacing: "-0.05em",
            }}
          >
            ⇆
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="Comparer la photo d'origine et le visuel généré par IA"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            opacity: 0,
            cursor: "ew-resize",
            margin: 0,
          }}
        />
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 14px",
          borderTop: "1px solid var(--border-hair)",
          background: "var(--cream-50)",
          fontFamily: "var(--font-text)",
          fontSize: 12,
          color: "var(--text-muted)",
        }}
      >
        <Sparkles size={13} style={{ color: "var(--tomato-500)", flex: "none" }} />
        {copy.aiSpotCaption}
      </div>
    </div>
  );
}

/* --- mockup : carnet d'adresses clients --- */

const MOCK_CLIENTS = [
  {
    name: "Léa Martin",
    phone: "06 12 34 56 78",
    email: "lea.martin@gmail.com",
    orders: 14,
    total: "312,50 €",
    consent: "ok" as const,
    basket: "22,30 €",
    freq: "2,3 / mois",
  },
  {
    name: "Karim Benali",
    phone: "06 45 89 12 03",
    email: "k.benali@outlook.fr",
    orders: 11,
    total: "287,00 €",
    consent: "ok" as const,
    basket: "26,10 €",
    freq: "1,8 / mois",
  },
  {
    name: "Sophie Roux",
    phone: "07 82 14 56 90",
    email: "sophie.roux@free.fr",
    orders: 9,
    total: "231,00 €",
    consent: "unknown" as const,
    basket: "25,70 €",
    freq: "1,5 / mois",
  },
  {
    name: "Marco Pellegrini",
    phone: "06 98 32 47 15",
    email: "marco.pel@gmail.com",
    orders: 8,
    total: "224,50 €",
    consent: "ok" as const,
    basket: "28,00 €",
    freq: "1,2 / mois",
  },
];

const mockClientsGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0,1.7fr) 40px 70px 84px",
  gap: 10,
  alignItems: "center",
};

function ClientsMockup() {
  const { copy } = useLanding();
  const [open, setOpen] = React.useState(0);
  return (
    <div
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-lg)",
        overflow: "hidden",
      }}
    >
      {/* barre d'app clients */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: "var(--ink-900)" }}>
        <Users size={14} style={{ color: "var(--amber-400)", flex: "none" }} />
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            fontSize: 12.5,
            color: "var(--cream-50)",
            whiteSpace: "nowrap",
          }}
        >
          Clients · {copy.demoName}
        </span>
        <span
          style={{
            marginLeft: "auto",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 10px",
            borderRadius: "var(--radius-pill)",
            border: "1px solid var(--amber-400)",
            fontFamily: "var(--font-text)",
            fontWeight: 600,
            fontSize: 10.5,
            color: "var(--amber-400)",
            whiteSpace: "nowrap",
          }}
        >
          <Download size={11} /> Exporter CSV
        </span>
      </div>

      <div style={{ padding: "14px 16px" }}>
        <div style={{ ...mockClientsGrid, paddingBottom: 8 }}>
          {["Client", "Cmd", "Dépensé", "Offres"].map((h, i) => (
            <span
              key={h}
              style={{
                fontFamily: "var(--font-text)",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                fontSize: 10,
                color: "var(--text-muted)",
                textAlign: i === 1 || i === 2 ? "right" : "left",
              }}
            >
              {h}
            </span>
          ))}
        </div>
        {MOCK_CLIENTS.map((c, i) => (
          <div key={c.name} style={{ borderTop: "1px solid var(--border-hair)" }}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              title="Voir la fiche client"
              style={{ ...mockClientsGrid, width: "100%", textAlign: "left", cursor: "pointer", background: "none", border: "none", padding: "9px 0" }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                <span
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    flex: "none",
                    background: "var(--cream-200)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: 10.5,
                    color: "var(--ink-800)",
                  }}
                >
                  {c.name.split(" ").map((w) => w[0]).join("")}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 12.5, color: "var(--ink-900)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {c.name}
                  </span>
                  <span style={{ display: "block", fontFamily: "var(--font-text)", fontSize: 10.5, color: "var(--text-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {c.phone}
                  </span>
                </span>
              </span>
              <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 13.5, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums", textAlign: "right" }}>{c.orders}</span>
              <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 13.5, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums", textAlign: "right", whiteSpace: "nowrap" }}>{c.total}</span>
              <span>
                {c.consent === "ok" ? (
                  <Badge tone="basil" dot style={{ fontSize: 10 }}>
                    Offres OK
                  </Badge>
                ) : (
                  <Badge tone="neutral" style={{ fontSize: 10 }}>
                    Inconnu
                  </Badge>
                )}
              </span>
            </button>
            {open === i && (
              <div
                style={{
                  margin: "0 0 10px",
                  padding: "10px 12px",
                  background: "var(--cream-50)",
                  border: "1px solid var(--border-hair)",
                  borderRadius: "var(--radius-md)",
                  display: "flex",
                  gap: "14px 22px",
                  flexWrap: "wrap",
                }}
              >
                {[
                  [copy.favoriteLabel, copy.clientFavorites[i]],
                  ["Panier moyen", c.basket],
                  ["Fréquence", c.freq],
                ].map(([label, value]) => (
                  <span key={label}>
                    <span style={{ display: "block", fontFamily: "var(--font-text)", fontSize: 10, color: "var(--text-muted)" }}>{label}</span>
                    <span style={{ display: "block", fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 13, color: "var(--ink-900)" }}>{value}</span>
                  </span>
                ))}
                <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 10, fontFamily: "var(--font-text)", fontSize: 10.5, color: "var(--text-muted)" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Phone size={11} /> {c.phone}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Mail size={11} /> {c.email}
                  </span>
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Spotlights() {
  const { copy } = useLanding();
  return (
    <>
      <Spotlight
        tone="tomato"
        eyebrow="Zoom · Cuisine"
        title="Le coup de feu, sous contrôle"
        text={copy.spotCuisineText}
        bullets={[
          "Statuts en un geste : reçue, en préparation, prête",
          copy.spotCuisineBullet,
          "Créneau complet ? Il se ferme tout seul à la commande — impossible d'être débordé",
        ]}
      >
        <CuisineMockup />
      </Spotlight>

      <Spotlight
        flip
        eyebrow="Zoom · Clients"
        title="Tes clients sont à toi"
        text={copy.spotClientsText}
        bullets={[
          "Coordonnées complètes sans rien saisir : nom, téléphone, email",
          copy.spotClientsBullet,
          "Export CSV en un clic pour tes campagnes email ou SMS — consentement inclus",
        ]}
      >
        <ClientsMockup />
      </Spotlight>

      <Spotlight
        tone="tomato"
        eyebrow="Zoom · Site vitrine"
        title="Un vrai site, sans le chantier"
        text="Pas de page blanche, pas de prestataire. Les pages sont déjà construites — accueil, carte, concept, infos pratiques, équipe, réservation. Tu choisis tes couleurs, ton ambiance typographique, tu poses ton logo et tes photos : ton site est prêt."
        bullets={[
          "Tes couleurs appliquées partout, automatiquement",
          "4 ambiances typographiques prêtes à l'emploi",
          "6 pages pré-créées, à remplir avec tes contenus",
        ]}
        cta={{ label: "Voir une vitrine démo", href: `/${copy.demoSlug}` }}
      >
        <VitrineMockup />
      </Spotlight>

      {/* Masqué tant que la verticale n'a pas ses visuels avant/après. */}
      {copy.aiAssets && (
        <Spotlight
          flip
          eyebrow="Zoom · Photos IA"
          title={copy.aiSpotTitle}
          text={copy.aiSpotText}
          bullets={[
            "À partir de ta vraie photo, jamais d'une banque d'images",
            "Ingrédients et garniture respectés — rien d'ajouté, rien d'enlevé",
            "Lumière et mise en scène de pro, prêt pour ta carte",
          ]}
        >
          <AiPhotoMockup />
        </Spotlight>
      )}
    </>
  );
}

function Steps() {
  return (
    <Section
      eyebrow="Comment ça marche"
      title="En ligne en un après-midi"
      intro="Pas de prestataire, pas de devis, pas d'attente. Tu avances à ton rythme."
      bg="var(--surface-sunken)"
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
          gap: 22,
        }}
      >
        {STEPS.map((s, i) => (
          <Card key={s.title} padding="lg" style={{ position: "relative" }}>
            <span
              style={{
                position: "absolute",
                top: 20,
                right: 22,
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 44,
                lineHeight: 1,
                color: "var(--cream-200)",
              }}
            >
              {i + 1}
            </span>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "var(--radius-pill)",
                background: "var(--ink-900)",
                color: "var(--cream-50)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 16,
              }}
            >
              {s.icon}
            </div>
            <h3
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontWeight: 600,
                textTransform: "uppercase",
                fontSize: 21,
                color: "var(--ink-900)",
              }}
            >
              {s.title}
            </h3>
            <p
              style={{
                margin: "10px 0 0",
                fontFamily: "var(--font-text)",
                fontSize: 15.5,
                lineHeight: 1.6,
                color: "var(--text-body)",
              }}
            >
              {s.text}
            </p>
          </Card>
        ))}
      </div>
    </Section>
  );
}

/**
 * Qui est derrière Forneria — la citation de Pierre porte seule la section :
 * constat (un site c'est cher, beaucoup de pizzerias n'en ont pas) puis
 * promesse (solution complète à petit prix, sans sacrifier la qualité).
 * Placée juste avant les tarifs (confiance → prix). Porte aussi l'ancre
 * #contact : c'est d'ici qu'on prend rendez-vous ou qu'on écrit à Pierre.
 */
function About() {
  const { cuisine, copy } = useLanding();
  return (
    <Section id="contact" eyebrow="Qui est derrière Forneria ?" title={copy.aboutTitle} bg="var(--cream-200)">
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "clamp(28px, 5vw, 56px)",
          alignItems: "center",
          justifyContent: "center",
          maxWidth: 880,
          margin: "0 auto",
        }}
      >
        <div style={{ flex: "none", display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
          <Image
            src="/pierre.jpg"
            alt="Pierre, fondateur de Forneria"
            width={200}
            height={200}
            style={{ borderRadius: "50%", boxShadow: "var(--shadow-md)", display: "block" }}
          />
          <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 14.5, color: "var(--ink-800)" }}>
            Pierre — fondateur &amp; développeur
          </span>
        </div>
        <blockquote
          style={{
            flex: 1,
            minWidth: "min(100%, 320px)",
            margin: 0,
            fontFamily: "var(--font-text)",
            fontSize: 17.5,
            lineHeight: 1.7,
            color: "var(--text-body)",
            fontStyle: "italic",
            borderLeft: "3px solid var(--tomato-500)",
            paddingLeft: "clamp(16px, 3vw, 28px)",
          }}
        >
          «&nbsp;{copy.aboutQuote}{" "}
          <strong style={{ color: "var(--ink-900)" }}>c&apos;est la promesse de Forneria.</strong>&nbsp;»
        </blockquote>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 36 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
          <a
            href={BOOKING_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: "none" }}
            onClick={() => posthog.capture("booking_click", { placement: "about", cuisine })}
          >
            <Button variant="outline" size="lg" iconRight={<CalendarCheck size={18} />}>
              Prendre rendez-vous (15 min)
            </Button>
          </a>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            style={{ textDecoration: "none" }}
            onClick={() => posthog.capture("contact_email_click", { placement: "about", cuisine })}
          >
            <Button variant="outline" size="lg" iconRight={<Mail size={18} />}>
              M&apos;écrire un mail
            </Button>
          </a>
        </div>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-subtle)" }}>
          Un créneau au calme, au téléphone ou en visio — tu choisis l&apos;horaire. Ou écris-moi
          directement à {CONTACT_EMAIL}, je réponds moi-même.
        </span>
      </div>
    </Section>
  );
}

function PricingCard({ plan }: { plan: Plan }) {
  const { signupHref } = useLanding();
  return (
    <Card
      padding="lg"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        border: plan.highlight ? "1.5px solid var(--tomato-500)" : "1px solid var(--border-hair)",
        boxShadow: plan.highlight ? "var(--shadow-lg)" : "var(--shadow-sm)",
      }}
    >
      {plan.highlight && (
        <Badge
          tone="tomato"
          solid
          style={{ position: "absolute", top: -11, left: 32 }}
        >
          Tout compris
        </Badge>
      )}
      <h3
        style={{
          margin: 0,
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          textTransform: "uppercase",
          fontSize: 24,
          color: "var(--ink-900)",
        }}
      >
        {plan.name}
      </h3>
      <p
        style={{
          margin: "6px 0 0",
          fontFamily: "var(--font-text)",
          fontSize: 15,
          color: "var(--text-muted)",
          minHeight: 44,
        }}
      >
        {plan.tagline}
      </p>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4, margin: "18px 0 4px" }}>
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: 52,
            lineHeight: 1,
            color: "var(--ink-900)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {plan.price}
          <span style={{ fontSize: 26 }}>&nbsp;€</span>
        </span>
        <span style={{ fontFamily: "var(--font-text)", fontSize: 15, color: "var(--text-muted)" }}>
          HT / mois
        </span>
      </div>
      <p style={{ margin: "0 0 22px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-subtle)" }}>
        14 jours d&apos;essai · sans engagement
      </p>
      <Link href={signupHref} style={{ textDecoration: "none", display: "block" }}>
        <Button variant={plan.highlight ? "primary" : "outline"} size="lg" fullWidth>
          {plan.cta}
        </Button>
      </Link>
      <ul style={{ listStyle: "none", margin: "26px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {plan.features.map((f) => (
          <li
            key={f.label}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              fontFamily: "var(--font-text)",
              fontSize: 14.5,
              lineHeight: 1.45,
              color: f.included ? "var(--text-body)" : "var(--text-subtle)",
            }}
          >
            {f.included ? (
              <Check size={18} style={{ color: "var(--basil-500)", flex: "none", marginTop: 1 }} />
            ) : (
              <XIcon size={18} style={{ color: "var(--stone-300)", flex: "none", marginTop: 1 }} />
            )}
            <span style={{ textDecoration: f.included ? "none" : "line-through" }}>{f.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Pricing() {
  const { copy } = useLanding();
  return (
    <Section
      id="tarifs"
      eyebrow="Tarifs"
      title="Un seul tarif, zéro surprise"
      intro="79 € par mois, tout compris. Sans engagement, sans commission Forneria — les 14 premiers jours sont offerts, et le simulateur au-dessus te dit ce que ça peut te rapporter."
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
          gap: 24,
          maxWidth: 460,
          margin: "0 auto",
          alignItems: "start",
        }}
      >
        {plansFor(copy).map((p) => (
          <PricingCard key={p.name} plan={p} />
        ))}
      </div>
      <p
        style={{
          margin: "26px auto 0",
          maxWidth: 760,
          fontFamily: "var(--font-text)",
          fontSize: 13.5,
          lineHeight: 1.55,
          color: "var(--text-subtle)",
          textAlign: "center",
        }}
      >
        Paiement en ligne : Forneria ne prélève rien sur tes ventes. Seuls les frais bancaires de Stancer
        s&apos;appliquent — {STANCER_FEE_LABEL} par transaction (tarif Stancer en vigueur), parmi les moins chers du
        marché, sans abonnement ni frais fixes.
      </p>
    </Section>
  );
}

function FaqItem({ q, a, open, onToggle }: { q: string; a: string; open: boolean; onToggle: () => void }) {
  return (
    <div style={{ borderBottom: "1px solid var(--border-hair)" }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          padding: "20px 4px",
          background: "transparent",
          border: "none",
          cursor: "pointer",
          textAlign: "left",
          fontFamily: "var(--font-display)",
          fontWeight: 600,
          fontSize: 18,
          color: "var(--ink-900)",
        }}
      >
        {q}
        <ChevronDown
          size={20}
          style={{
            flex: "none",
            color: "var(--tomato-500)",
            transition: "transform var(--dur-base) var(--ease-out)",
            transform: open ? "rotate(180deg)" : "none",
          }}
        />
      </button>
      {open && (
        <p
          style={{
            margin: "0 4px 20px",
            fontFamily: "var(--font-text)",
            fontSize: 15.5,
            lineHeight: 1.65,
            color: "var(--text-body)",
            maxWidth: 720,
          }}
        >
          {a}
        </p>
      )}
    </div>
  );
}

function Faq() {
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <Section id="faq" eyebrow="FAQ" title="Les questions qu'on nous pose" bg="var(--surface-sunken)">
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        {FAQ.map((f, i) => (
          <FaqItem key={f.q} q={f.q} a={f.a} open={open === i} onToggle={() => setOpen(open === i ? null : i)} />
        ))}
      </div>
    </Section>
  );
}

/**
 * Les derniers articles du blog, entre la FAQ et le CTA final. Rien à afficher
 * tant qu'aucun article n'est publié : la section disparaît plutôt que de
 * laisser un trou dans la page de vente.
 */
function BlogTeaser({ posts }: { posts: BlogPostRow[] }) {
  if (!posts.length) return null;
  return (
    <Section
      eyebrow="Le blog"
      title="Ce qu'on apprend sur le terrain"
      intro="Commande en ligne, marketing local, rentabilité : des conseils concrets, sans jargon, écrits pour les indépendants."
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 22 }}>
        {posts.map((post) => (
          <BlogCard key={post.id} post={post} />
        ))}
      </div>
      <div style={{ textAlign: "center", marginTop: 36 }}>
        <Link href="/blog" style={{ textDecoration: "none" }}>
          <Button variant="outline" size="md">
            Tous les articles
          </Button>
        </Link>
      </div>
    </Section>
  );
}

function FinalCta() {
  const { cuisine, copy, signupHref } = useLanding();
  return (
    <section style={{ background: "var(--ink-900)" }}>
      <div
        style={{
          maxWidth: 820,
          margin: "0 auto",
          padding: "clamp(56px,8vw,104px) 24px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontFamily: "var(--font-display)",
            textTransform: "uppercase",
            letterSpacing: "0.18em",
            fontSize: 13,
            color: "var(--amber-400)",
            fontWeight: 500,
          }}
        >
          {copy.finalCtaEyebrow}
        </div>
        <h2
          style={{
            margin: "14px 0 0",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            textTransform: "uppercase",
            fontSize: "clamp(32px,5vw,58px)",
            lineHeight: 1.0,
            color: "var(--cream-50)",
            letterSpacing: "-0.01em",
          }}
        >
          Encaisse ce que le téléphone laisse filer
        </h2>
        <p
          style={{
            margin: "18px auto 0",
            maxWidth: 520,
            fontFamily: "var(--font-text)",
            fontSize: 18,
            lineHeight: 1.6,
            color: "var(--stone-300)",
          }}
        >
          14 jours pour tout essayer, sans carte bancaire ni engagement. Ton site peut être en ligne aujourd&apos;hui —
          déjà fait, déjà rempli.
        </p>
        <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap", marginTop: 30 }}>
          <Link href={signupHref} style={{ textDecoration: "none" }}>
            <Button variant="primary" size="lg" iconRight={<ArrowRight size={18} />}>
              Créer mon site
            </Button>
          </Link>
          <Link href={`/${copy.demoSlug}`} style={{ textDecoration: "none" }}>
            <Button
              size="lg"
              style={{
                background: "transparent",
                color: "var(--cream-50)",
                border: "1.5px solid var(--stone-500)",
              }}
            >
              Voir une démo
            </Button>
          </Link>
        </div>
        <p style={{ margin: "22px 0 0", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--stone-300)" }}>
          Tu préfères en parler d&apos;abord ?{" "}
          <a
            href={BOOKING_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "var(--cream-50)", fontWeight: 600 }}
            onClick={() => posthog.capture("booking_click", { placement: "final_cta", cuisine })}
          >
            Réserve 15 minutes avec Pierre
          </a>
          .
        </p>
      </div>
    </section>
  );
}

/** Maillage interne entre les landings verticales (présent sur les 5 pages). */
const VERTICAL_LINKS = [
  { label: "Pizzeria", href: "/" },
  { label: "Burger", href: "/burger" },
  { label: "Tacos", href: "/tacos" },
  { label: "Asiatique", href: "/asiatique" },
  { label: "Healthy", href: "/healthy" },
];

function Footer() {
  return (
    <footer style={{ background: "var(--ink-800)", color: "var(--stone-300)" }}>
      <div
        style={{
          maxWidth: MAXW,
          margin: "24px auto 0",
          padding: "18px 24px 0",
          display: "flex",
          justifyContent: "center",
          flexWrap: "wrap",
          gap: "8px 18px",
          fontFamily: "var(--font-text)",
          fontSize: 13.5,
          color: "var(--stone-400)",
        }}
      >
        <span>Forneria pour :</span>
        {VERTICAL_LINKS.map((l) => (
          <Link key={l.href} href={l.href} style={{ color: "var(--stone-300)", textDecoration: "none" }}>
            {l.label}
          </Link>
        ))}
      </div>
      <div
        style={{
          maxWidth: MAXW,
          margin: "0 auto",
          padding: "18px 24px 40px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          fontFamily: "var(--font-text)",
          fontSize: 14,
        }}
      >
        <span style={{ color: "var(--cream-50)", display: "inline-flex" }}>
          <ForneriaLogo height={19} />
        </span>
        <nav style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
          {[
            { label: "Fonctionnalités", href: "#fonctionnalites" },
            { label: "Simulateur", href: "#simulateur" },
            { label: "Tarifs", href: "#tarifs" },
            { label: "FAQ", href: "#faq" },
            { label: "Contact", href: "#contact" },
            { label: "Blog", href: "/blog" },
            { label: "Forum", href: "/forum" },
            { label: "Emploi pizzaiolo", href: "/forum/emploi" },
            { label: "Connexion", href: "/login" },
            { label: "Mentions légales", href: "/mentions-legales" },
          ].map((l) =>
            l.href.startsWith("#") ? (
              <a key={l.href} href={l.href} style={{ color: "var(--stone-300)", textDecoration: "none" }}>
                {l.label}
              </a>
            ) : (
              <Link key={l.href} href={l.href} style={{ color: "var(--stone-300)", textDecoration: "none" }}>
                {l.label}
              </Link>
            )
          )}
        </nav>
        <span style={{ color: "var(--stone-400)" }}>
          © {new Date().getFullYear()} Forneria · Comme à la maison, mais en mieux.
        </span>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ page */

export function Landing({
  cuisine = "pizzeria",
  testimonials = [],
  posts = [],
}: {
  cuisine?: Cuisine;
  testimonials?: PublicTestimonial[];
  posts?: BlogPostRow[];
}) {
  const ctx = React.useMemo<LandingCtxValue>(
    () => ({
      cuisine,
      copy: LANDING_COPY[cuisine],
      v: vocab(cuisine),
      // La verticale pré-sélectionne sa cuisine à l'inscription.
      signupHref: cuisine === "pizzeria" ? "/signup" : `/signup?cuisine=${cuisine}`,
    }),
    [cuisine],
  );
  return (
    <LandingCtx.Provider value={ctx}>
      <LandingBody testimonials={testimonials} posts={posts} />
    </LandingCtx.Provider>
  );
}

function LandingBody({ testimonials, posts }: { testimonials: PublicTestimonial[]; posts: BlogPostRow[] }) {
  const { copy } = useLanding();
  return (
    <main style={{ background: "var(--cream-100)" }}>
      <style>{`
        .fr-navlink:hover{color:var(--tomato-600)!important}
        .fr-nav-desktop{display:flex}
        .fr-nav-burger{display:none}
        .fr-nav-panel{display:flex}
        @media (max-width:879px){
          .fr-nav-desktop{display:none}
          .fr-nav-burger{display:flex}
        }
        @media (min-width:880px){
          .fr-nav-panel{display:none}
        }
        @media (max-width:1000px){
          .fr-nav-desktop{gap:18px}
        }
        .fr-spot{display:grid;grid-template-columns:1fr;gap:clamp(32px,5vw,64px);align-items:center}
        @media (min-width:900px){
          .fr-spot{grid-template-columns:1fr 1fr}
          .fr-spot-flip .fr-spot-text{order:2}
          .fr-spot-flip .fr-spot-mock{order:1}
        }
      `}</style>
      <Header />
      <Hero />
      <Compare />
      <Section
        id="simulateur"
        eyebrow="Simulateur"
        title="Combien ça te rapporte ?"
        intro="Tes chiffres, pas les nôtres : bouge les curseurs et vois ce que la commande en ligne change pour toi."
        bg="var(--surface-sunken)"
      >
        <RoiSimulator defaultAvgTicket={copy.simulator.avgTicket} labels={copy.simulator} />
      </Section>
      <Testimonials testimonials={testimonials} />
      <Spotlights />
      <Features />
      <Steps />
      <About />
      <Pricing />
      <Faq />
      <BlogTeaser posts={posts} />
      <FinalCta />
      <Footer />
    </main>
  );
}
