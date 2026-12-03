"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Check, Menu, X, ShoppingBag, Clock3, Monitor, Plus, Minus, ChevronDown, Globe, Users, CalendarCheck, Printer, Sparkles, Mail } from "lucide-react";
import posthog from "posthog-js";
import ForneriaLogo from "../ForneriaLogo";
import { BOOKING_URL, CONTACT_EMAIL } from "@/lib/forneria/marketing";
import { SALES_FAQ } from "@/lib/forneria/sales-page";
import type { PublicTestimonial } from "@/lib/forneria/testimonials";
import type { BlogPostRow } from "@/lib/forneria/blog";
import { BlogCard } from "./BlogCard";
import { RoiSimulator } from "./RoiSimulator";
import styles from "./PizzeriaLanding.module.css";

const track = (event: string, placement: string) => posthog.capture(event, { placement, cuisine: "pizzeria", landing_version: "free_trial_v2" });
const euro = (value: number) => value.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

function TrialLink({ placement, children = "Essayer gratuitement", className = "" }: { placement: string; children?: React.ReactNode; className?: string }) {
  return <Link href="/signup" className={`${styles.cta} ${className}`} onClick={() => track("landing_signup_click", placement)}>{children}<ArrowRight size={18} aria-hidden="true" /></Link>;
}

function Header() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); document.getElementById("sales-menu-toggle")?.focus(); } };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return <header className={styles.header}>
    <div className={`${styles.container} ${styles.headerRow}`}>
      <Link href="/" aria-label="Forneria — accueil" className={styles.logo}><ForneriaLogo height={25} /></Link>
      <nav aria-label="Navigation principale" className={styles.desktopNav}>
        <a href="#fonctionnement">Comment ça marche</a><a href="#simulateur">Simulateur</a><a href="#tarifs">Tarif</a><a href="#faq">Questions fréquentes</a>
      </nav>
      <Link href="/login" className={styles.login}>Connexion</Link>
      <TrialLink placement="header" className={styles.headerCta} />
      <button id="sales-menu-toggle" type="button" className={styles.menuToggle} aria-label={open ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={open} aria-controls="sales-mobile-nav" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
    </div>
    {open && <nav id="sales-mobile-nav" aria-label="Navigation mobile" className={styles.mobileNav} onClick={() => setOpen(false)}><a href="#fonctionnement">Comment ça marche</a><a href="#simulateur">Simulateur</a><a href="#tarifs">Tarif</a><a href="#faq">Questions fréquentes</a><Link href="/login">Connexion</Link><TrialLink placement="mobile_menu" /></nav>}
  </header>;
}

function HeroPreview() {
  const [dessert, setDessert] = React.useState(false);
  return <figure className={styles.heroPreview}>
    <div className={styles.browserBar}><span className={styles.browserDots} aria-hidden="true">● ● ●</span><span>Ta pizzeria · Ton site de commande</span><Globe size={15} aria-hidden="true" /></div>
    <div>
      <div className={styles.storeTitle}><span>BELLA NAPOLI</span><span>À emporter</span></div>
      <div className={styles.pizzaPhoto}><Image src="/landing/pizza-photo.webp" alt="Pizza à la burrata, à la mortadelle et aux pistaches" fill priority sizes="(max-width: 760px) 90vw, 520px" /><span>La carte qui donne faim.</span></div>
      <div className={styles.orderBody}>
        <div className={styles.orderLine}><div><strong>Une soirée pizza ?</strong><span>2 × Regina · Retrait à 19:30</span></div><b>25,00 €</b></div>
        <button type="button" aria-pressed={dessert} className={styles.upsell} onClick={() => { setDessert(!dessert); track("landing_demo_interaction", "hero_dessert"); }}><span><strong>Et un tiramisu à partager ?</strong><span>Le petit plaisir en plus · 4,50 €</span></span><span className={styles.addIcon}>{dessert ? <Minus size={18} /> : <Plus size={18} />}</span></button>
        <div className={styles.orderTotal}><span>Total de la commande</span><strong aria-live="polite" aria-atomic="true">{euro(dessert ? 29.5 : 25)}</strong></div>
      </div>
    </div>
    <figcaption className={styles.previewCaption}><span><ShoppingBag size={17} aria-hidden="true" /> {dessert ? "+4,50 € sur cette commande." : "Et si le panier grandissait ?"}</span><span>Aperçu illustratif · Essaie le +</span></figcaption>
  </figure>;
}

function Hero() {
  return <section className={styles.hero} aria-labelledby="sales-title"><div className={`${styles.container} ${styles.heroGrid}`}>
    <div className={styles.heroCopy}>
      <p className={styles.eyebrow}>LA COMMANDE EN LIGNE POUR TA PIZZERIA</p>
      <h1 id="sales-title">Vends plus.<br /><span>À chaque commande.</span></h1>
      <p className={styles.heroLead}>Développe ton chiffre d’affaires avec un site qui facilite les commandes et propose boissons, desserts et suppléments au bon moment.</p>
      <p className={styles.heroSub}>Forneria réunit ton site, la commande en ligne et les suggestions de produits pour développer tes ventes, sans alourdir ton service.</p>
      <div className={styles.heroActions}><TrialLink placement="hero">Démarrer mes 14 jours gratuits</TrialLink><a href="#simulateur" className={styles.textLink} onClick={() => track("landing_simulator_click", "hero")}>Estimer mon chiffre d’affaires en plus <ArrowRight size={17} aria-hidden="true" /></a></div>
      <p className={styles.reassurance}><Check size={16} aria-hidden="true" /> Sans carte bancaire <span>·</span> Sans engagement</p>
      <p className={styles.afterTrial}>Puis 79 € HT/mois · 0 % de commission Forneria.</p>
    </div>
    <HeroPreview />
  </div></section>;
}

const benefits = [
  { icon: ShoppingBag, number: "01", title: "Plus d’occasions de commander.", text: "Partage ta carte et ton lien de commande sur ta fiche Google et tes réseaux. Tes clients peuvent passer de l’envie à la commande." },
  { icon: Plus, number: "02", title: "Plus à vendre dans chaque panier.", text: "Boissons, desserts et suppléments sont proposés pendant la commande. À ton client de se faire plaisir." },
  { icon: Clock3, number: "03", title: "Plus de temps pour servir.", text: "Des créneaux limités à ta capacité et des commandes lisibles : ton équipe sait quoi préparer, et pour quand." },
];

function Benefits() {
  return <section className={styles.benefits} aria-label="Les bénéfices de Forneria"><div className={`${styles.container} ${styles.benefitGrid}`}>
    {benefits.map(({ icon: Icon, number, title, text }) => <article key={number}><div className={styles.benefitTop}><Icon size={23} aria-hidden="true" /><span>{number}</span></div><h2>{title}</h2><p>{text}</p></article>)}
  </div></section>;
}

const previewTabs = [
  { label: "La commande", icon: ShoppingBag, title: "Tes clients choisissent.\nTu reçois la commande.", text: "Ta carte, tes options, tes créneaux. Le client compose son repas, choisit son retrait ou sa livraison et retrouve le récapitulatif avant de valider.", bullets: ["Suppléments, boissons et desserts proposés", "Paiement en ligne ou sur place, selon tes réglages", "Commande directe depuis ton propre site"] },
  { label: "La cuisine", icon: Monitor, title: "Le bon ordre.\nAu bon moment.", text: "Les commandes arrivent sur l’écran cuisine avec une alerte sonore. Ton équipe les fait avancer, de la réception à la préparation, puis au retrait.", bullets: ["Un statut clair pour chaque commande", "Une capacité réglable pour chaque créneau", "Les créneaux pleins se ferment automatiquement"] },
  { label: "Tes clients", icon: Users, title: "Des habitués.\nPas des inconnus.", text: "Retrouve l’historique de tes clients, leurs commandes et leurs préférences. Tu construis ton propre fichier client au fil des services.", bullets: ["Coordonnées et historique regroupés", "Panier moyen, fréquence et plats préférés", "Export pour tes campagnes, avec les consentements"] },
];

function ProductPreview() {
  const [active, setActive] = React.useState(0);
  const selected = previewTabs[active];
  const selectTab = (index: number) => { setActive(index); track("landing_product_tab", previewTabs[index].label); };
  return <section id="apercu" className={styles.section} aria-labelledby="preview-title"><div className={styles.container}>
    <div className={styles.sectionHeading}><p className={styles.eyebrow}>DE LA PREMIÈRE ENVIE AU DERNIER CARTON</p><h2 id="preview-title">Donner envie. Vendre plus.<br />Bien servir.</h2></div>
    <div role="tablist" aria-label="Découvrir les outils Forneria" className={styles.tabs}>{previewTabs.map(({ label, icon: Icon }, index) => <button key={label} id={`preview-tab-${index}`} role="tab" type="button" aria-selected={active === index} aria-controls="preview-panel" tabIndex={active === index ? 0 : -1} onClick={() => selectTab(index)} onKeyDown={(event) => { let next = index; if (event.key === "ArrowRight") next = (index + 1) % 3; else if (event.key === "ArrowLeft") next = (index + 2) % 3; else if (event.key === "Home") next = 0; else if (event.key === "End") next = 2; else return; event.preventDefault(); selectTab(next); document.getElementById(`preview-tab-${next}`)?.focus(); }}><Icon size={18} aria-hidden="true" />{label}</button>)}</div>
    <div id="preview-panel" role="tabpanel" aria-labelledby={`preview-tab-${active}`} tabIndex={0} className={styles.productPanel}>
      <div className={styles.productCopy}><h3>{selected.title}</h3><p>{selected.text}</p><ul className={styles.checkList}>{selected.bullets.map(text => <li key={text}><Check size={18} aria-hidden="true" />{text}</li>)}</ul><TrialLink placement={`product_${active}`}>Essayer avec ma pizzeria</TrialLink></div>
      <div className={styles.productVisual}>
        <div className={styles.toolBar}><ForneriaLogo height={17} /><span>Bella Napoli · Données d’exemple</span></div>
        {active === 0 ? <div className={styles.checkoutPreview}><div className={styles.toolHeading}><ShoppingBag size={23} /><strong>Récapitulatif de commande</strong></div><div className={styles.receiptLine}><span>2 × Regina</span><b>25,00 €</b></div><div className={styles.receiptLine}><span>1 × Tiramisu</span><b>4,50 €</b></div><div className={styles.receiptLine}><span>Total</span><strong>29,50 €</strong></div><div className={styles.pickup}><Clock3 size={24} /><div><strong>À emporter · 19:30</strong><span>Un créneau choisi avant de commander.</span></div></div><p className={styles.previewNote}>Ton client sait ce qu’il commande.<br />Ta cuisine sait ce qu’elle prépare.</p></div>
        : active === 1 ? <div className={styles.kitchenPreview}><div className={styles.toolHeading}><Monitor size={23} /><strong>Le service de ce soir</strong></div><div className={styles.kitchenColumns}>{[{ label: "Reçue", id: "#214", name: "Léa", detail: "2 Regina · 1 tiramisu", time: "19:30" }, { label: "En préparation", id: "#213", name: "Marco", detail: "1 Diavola · 1 Margherita", time: "19:15" }, { label: "Prête", id: "#212", name: "Sofia", detail: "1 Quatre fromages", time: "19:00" }].map(order => <div key={order.id}><span className={styles.statusLabel}>{order.label}</span><div className={styles.kitchenTicket}><strong>{order.id}</strong><b>{order.name}</b><span>{order.detail}</span><time>{order.time}</time></div></div>)}</div><div className={styles.capacity}><span>Créneau de 19:30</span><strong>8 / 8 pizzas</strong><div><span /></div><small>Complet · fermé à la commande en ligne</small></div></div>
        : <div className={styles.customerPreview}><div className={styles.toolHeading}><Users size={23} /><strong>Ton carnet clients</strong></div>{[{ initials: "LM", name: "Léa M.", favorite: "Regina", visits: "12 commandes" }, { initials: "MD", name: "Marco D.", favorite: "Diavola", visits: "8 commandes" }, { initials: "SL", name: "Sofia L.", favorite: "Quatre fromages", visits: "5 commandes" }].map(client => <div className={styles.customerRow} key={client.name}><span className={styles.initials}>{client.initials}</span><div><strong>{client.name}</strong><span>Sa préférée : {client.favorite}</span></div><b>{client.visits}</b></div>)}<p className={styles.previewNote}>L’historique se construit au fil des commandes.</p></div>}
      </div>
    </div>
    <p className={styles.demoLink}>Envie de voir le côté client en grand ? <Link href="/bella-napoli" onClick={() => track("landing_demo_click", "product")}>Ouvrir la pizzeria de démonstration <ArrowRight size={16} aria-hidden="true" /></Link></p>
  </div></section>;
}

function Steps() {
  return <section id="fonctionnement" className={`${styles.section} ${styles.stepsSection}`} aria-labelledby="steps-title"><div className={styles.container}>
    <div className={styles.sectionHeading}><p className={styles.eyebrow}>PAS BESOIN D’AVOIR TOUT PRÉPARÉ</p><h2 id="steps-title">Commence aujourd’hui.<br />Fais-le à ta sauce.</h2><p>Pas de rendez-vous obligatoire. Pas de carte bancaire.<br />Tu crées ton compte et tu prends la main.</p></div>
    <ol className={styles.steps}>{[{ title: "Crée ton compte", text: "Ton email, un mot de passe, puis le nom de ta pizzeria. C’est le point de départ." }, { title: "Découvre avec une carte prête", text: "Commence avec le menu d’exemple ou importe ta carte depuis une photo ou un PDF. Vérifie et ajuste les articles." }, { title: "Personnalise et partage", text: "Ajoute ton logo, règle tes horaires et tes créneaux. Partage ton site quand il est prêt à recevoir tes clients." }].map((step, index) => <li key={step.title}><span className={styles.stepNumber}>0{index + 1}</span><h3>{step.title}</h3><p>{step.text}</p></li>)}</ol>
    <div className={styles.centerCta}><TrialLink placement="steps">Démarrer mes 14 jours gratuits</TrialLink><p>Tu peux commencer avec le menu d’exemple.</p></div>
  </div></section>;
}

const includedFeatures = [
  { icon: Globe, title: "Ton site à ton image", text: "Carte, pages, logo, couleurs et connexion de ton domaine." },
  { icon: ShoppingBag, title: "Commande & paiement", text: "À emporter, en livraison ou sur place. Paiement en ligne avec Stancer." },
  { icon: Monitor, title: "Une cuisine organisée", text: "Écran cuisine, suivi des commandes et capacité par créneau." },
  { icon: CalendarCheck, title: "Réservation de table", text: "Disponibilités et capacité, pour les établissements qui accueillent sur place." },
  { icon: Users, title: "Clients & statistiques", text: "Historique, préférences, chiffre d’affaires et panier moyen." },
  { icon: Printer, title: "Impression des tickets", text: "Impression automatique avec une imprimante Star CloudPRNT compatible." },
];

function Features() {
  return <section id="fonctionnalites" className={styles.section} aria-labelledby="features-title"><div className={styles.container}>
    <div className={styles.featureHeading}><div><p className={styles.eyebrow}>TOUT EST AU MÊME ENDROIT</p><h2 id="features-title">Ton savoir-faire.<br />Les outils pour le faire vivre.</h2></div><p>Active ce qui est utile à ta pizzeria.<br />Gère le tout depuis ton tableau de bord.</p></div>
    <div className={styles.featuresGrid}>{includedFeatures.map(({ icon: Icon, title, text }) => <article key={title}><Icon size={24} aria-hidden="true" /><h3>{title}</h3><p>{text}</p></article>)}</div>
    <div className={styles.photoFeature}><div className={styles.photoPair}><figure><Image src="/landing/pizza-photo.webp" alt="Photo originale de pizza à la burrata et à la mortadelle" width={400} height={300} sizes="(max-width: 760px) 43vw, 260px" /><figcaption>Ta photo</figcaption></figure><figure><Image src="/landing/pizza-ia.webp" alt="Exemple de présentation de pizza retravaillée avec l’IA" width={400} height={300} sizes="(max-width: 760px) 43vw, 260px" /><figcaption>Version IA</figcaption></figure></div><div><p className={styles.eyebrow}><Sparkles size={16} aria-hidden="true" /> AUSSI DANS FORNERIA</p><h3>Une carte qui donne envie.</h3><p>Importe ta carte et travaille tes photos avec l’IA. Tu gardes la main sur les textes, les prix et les visuels avant de les utiliser.</p></div></div>
  </div></section>;
}

function Testimonials({ items }: { items: PublicTestimonial[] }) {
  if (!items.length) return null;
  return <section className={`${styles.section} ${styles.testimonials}`} aria-labelledby="testimonials-title"><div className={styles.container}><p className={styles.eyebrow}>ILS UTILISENT FORNERIA</p><h2 id="testimonials-title">La parole aux restaurateurs.</h2><div className={styles.testimonialGrid}>{items.map((item, index) => <figure key={`${item.pizzeria}-${index}`}><blockquote>« {item.quote} »</blockquote><figcaption><strong>{item.author ? `${item.author} · ` : ""}{item.pizzeria}</strong>{item.city && <span>{item.city}</span>}{item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">Voir le site <ArrowRight size={15} aria-hidden="true" /></a>}</figcaption></figure>)}</div></div></section>;
}

function SalesSimulator() {
  return (
    <section id="simulateur" className={`${styles.section} ${styles.simulatorSection}`} aria-labelledby="simulator-title">
      <div className={styles.container}>
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>ET POUR TA PIZZERIA ?</p>
          <h2 id="simulator-title">Combien de chiffre<br />d’affaires en plus ?</h2>
          <p>Ton volume de commandes, ton panier moyen, tes jours d’ouverture : ajuste les curseurs et découvre le potentiel de la commande en ligne.</p>
        </div>
        <p className={styles.simulatorAssumption}>Le calcul simule une hausse de 15 % du panier pour les commandes qui passent en ligne. C’est une hypothèse de simulation, pas un résultat garanti.</p>
        <RoiSimulator />
        <p className={styles.demoLink}><Link href="/simulateur">Ouvrir le simulateur en pleine page <ArrowRight size={16} aria-hidden="true" /></Link></p>
      </div>
    </section>
  );
}

function Pricing() {
  return <section id="tarifs" className={`${styles.section} ${styles.pricingSection}`} aria-labelledby="pricing-title"><div className={styles.container}><div className={styles.pricingGrid}>
    <div className={styles.pricingIntro}><p className={styles.eyebrow}>UNE SEULE FORMULE. UN CHOIX SIMPLE.</p><h2 id="pricing-title">Essaie d’abord.<br />Décide ensuite.</h2><p>Prends le temps de découvrir Forneria avec ta pizzeria. L’essai est gratuit pendant 14 jours, sans carte bancaire.</p><div className={styles.zeroCommission}><strong>0 %</strong><div><b>de commission Forneria</b><span>sur tes commandes, quel que soit leur montant.</span></div></div><p className={styles.smallPrint}>Le paiement en ligne entraîne les frais du prestataire de paiement, distincts de l’abonnement. Aucun frais de paiement en ligne pour une commande réglée sur place.</p></div>
    <div className={styles.priceCard}><div className={styles.priceCardTop}><span>FORNERIA</span><b>14 jours gratuits</b></div><p className={styles.price}><strong>79 €</strong><span>HT / mois<br />après l’essai</span></p><p className={styles.planLine}>Sans engagement. Une formule pour ta pizzeria.</p><ul className={styles.checkList}>{["Site personnalisable et connexion de ton domaine", "Commande en ligne et connexion Stancer", "Écran cuisine et gestion des créneaux", "Réservation, fichier clients et statistiques", "Import de carte, photos IA et impression compatible"].map(text => <li key={text}><Check size={18} aria-hidden="true" />{text}</li>)}</ul><TrialLink placement="pricing">Démarrer mes 14 jours gratuits</TrialLink><p className={styles.cardReassurance}>Sans carte bancaire à l’inscription.</p><p className={styles.smallPrint}>Connexion du paiement soumise à validation par Stancer. Imprimante compatible nécessaire pour les tickets ; matériel non fourni.</p></div>
  </div></div></section>;
}

function Faq() {
  return <section id="faq" className={styles.section} aria-labelledby="faq-title"><div className={`${styles.container} ${styles.faqGrid}`}><div><p className={styles.eyebrow}>AVANT DE TE LANCER</p><h2 id="faq-title">Tes questions.<br />Des réponses claires.</h2><p>Encore un doute ?<br /><a className={styles.textLink} href={`mailto:${CONTACT_EMAIL}`} onClick={() => track("contact_email_click", "faq")}>Écris à Pierre <Mail size={16} aria-hidden="true" /></a></p></div><div>{SALES_FAQ.map(({ q, a }, index) => <details key={q} className={styles.faqItem} onToggle={event => { if (event.currentTarget.open) track("landing_faq_open", `faq_${index + 1}`); }}><summary>{q}<Plus size={20} aria-hidden="true" /></summary><p>{a}</p></details>)}</div></div></section>;
}

function Contact() {
  return <section id="contact" className={styles.contactSection} aria-labelledby="contact-title"><div className={`${styles.container} ${styles.contactGrid}`}><Image src="/pierre.jpg" alt="Pierre, fondateur de Forneria" width={112} height={112} /><div><p className={styles.eyebrow}>UN VRAI INTERLOCUTEUR</p><h2 id="contact-title">Toi la pâte. Pierre à tes côtés.</h2><p>Forneria est développé par Pierre. Pour une question ou un coup de main au démarrage, tu peux lui parler directement.</p></div><a className={styles.outlineLink} href={BOOKING_URL} target="_blank" rel="noopener noreferrer" onClick={() => track("booking_click", "contact")}>Parler à Pierre · 15 min <ArrowRight size={17} aria-hidden="true" /></a></div></section>;
}

function FinalCta() {
  return <section className={styles.finalCta} aria-labelledby="final-title"><div className={styles.container}><p className={styles.eyebrow}>TA PROCHAINE ÉTAPE NE COÛTE RIEN</p><h2 id="final-title">Ton prochain dessert vendu ?<br /><span>Ça commence ici.</span></h2><p>Crée ton compte. Découvre les outils. Fais-toi ton idée.</p><TrialLink placement="final">Démarrer mes 14 jours gratuits</TrialLink><p className={styles.finalReassurance}>Sans carte bancaire · Sans engagement · Puis 79 € HT/mois</p></div></section>;
}

function Footer({ posts }: { posts: BlogPostRow[] }) {
  return <footer className={styles.footer}><div className={styles.container}>{posts.length > 0 && <details className={styles.blogDetails}><summary>Conseils pour développer ta pizzeria <ChevronDown size={19} aria-hidden="true" /></summary><div className={styles.blogGrid}>{posts.map(post => <BlogCard key={post.id} post={post} />)}</div></details>}<div className={styles.footerTop}><Link href="/" aria-label="Forneria — accueil"><ForneriaLogo height={24} /></Link><p>Le goût du métier. La simplicité en plus.</p><nav aria-label="Liens utiles"><a href="#fonctionnalites">Fonctionnalités</a><a href="#simulateur">Simulateur</a><Link href="/blog">Blog</Link><Link href="/forum">Forum</Link><Link href="/forum/emploi">Emploi pizzaiolo</Link><Link href="/login">Connexion</Link><a href={`mailto:${CONTACT_EMAIL}`}>Contact</a><Link href="/mentions-legales">Mentions légales</Link></nav></div><div className={styles.footerBottom}><span>© {new Date().getFullYear()} Forneria</span><nav aria-label="Forneria par type de restaurant"><span>Aussi pour :</span><Link href="/burger">Burgers</Link><Link href="/tacos">Tacos</Link><Link href="/asiatique">Asiatique</Link><Link href="/healthy">Healthy</Link></nav></div></div></footer>;
}

function MobileTrialBar() {
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    const hero = document.getElementById("sales-title");
    const final = document.getElementById("final-title");
    if (!hero || !final) return;
    let heroPassed = false;
    let finalVisible = false;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === hero) heroPassed = !entry.isIntersecting && entry.boundingClientRect.bottom < 0;
        if (entry.target === final) finalVisible = entry.isIntersecting || entry.boundingClientRect.top < 0;
      }
      setVisible(heroPassed && !finalVisible);
    });
    observer.observe(hero); observer.observe(final);
    return () => observer.disconnect();
  }, []);
  if (!visible) return null;
  return <aside className={styles.mobileTrial} aria-label="Essai gratuit"><span><strong>14 jours gratuits</strong><small>Sans carte bancaire</small></span><TrialLink placement="mobile_sticky">Essayer gratuitement</TrialLink></aside>;
}

export function PizzeriaLanding({ testimonials = [], posts = [] }: { testimonials?: PublicTestimonial[]; posts?: BlogPostRow[] }) {
  return <div className={styles.page}><a href="#contenu" className={styles.skipLink}>Aller au contenu</a><Header /><main id="contenu"><Hero /><Benefits /><ProductPreview /><SalesSimulator /><Steps /><Testimonials items={testimonials} /><Features /><Pricing /><Faq /><Contact /><FinalCta /></main><Footer posts={posts} /><MobileTrialBar /></div>;
}
