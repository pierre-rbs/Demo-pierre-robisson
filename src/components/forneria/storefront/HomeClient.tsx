"use client";
import * as React from "react";
import { ArrowDown, Clock, MapPin } from "lucide-react";
import posthog from "posthog-js";
import { Button, Rating, Tag } from "../ui";
import { PizzaCard } from "../PizzaCard";
import { TopBar } from "./TopBar";
import { CartDrawer } from "./CartDrawer";
import { ItemOptionsModal } from "./ItemOptionsModal";
import { MenuList, type MenuListRow } from "./MenuList";
import { SpecialHero } from "./SpecialHero";
import { ConsumerInfoBlock } from "./ConsumerInfoBlock";
import { cartKey, useCart, type CartItem } from "../cart";
import { LEGACY_HERO_NOTE } from "@/lib/forneria/defaults";
import { defaultPages, menuTypes, typeLabel } from "@/lib/forneria/cuisines";
import { openingPastille } from "@/lib/forneria/availability";
import { specialLabel,specialStatus, specialUntilLabel, storefrontVisibleItems } from "@/lib/forneria/menu-special";
import { allergensLine, priceNotice } from "@/lib/forneria/allergens";
import { applicableSupplements } from "@/lib/forneria/supplements";
import { view3dReady } from "@/lib/forneria/view-3d";
import { cheapestSize, crossSellItems } from "@/lib/forneria/upsell";
import { heroColors } from "@/lib/forneria/theme";
import { sectionVariant } from "@/lib/forneria/site-theme";
import { getPage } from "@/lib/forneria/format";
import type { PublicReviewComment } from "@/lib/forneria/queries";
import type { MenuItem, MenuSize, PizzeriaConfig } from "@/lib/forneria/types";

function Hero({ config, now }: { config: PizzeriaConfig; now: Date }) {
  const hero = heroColors(config);
  // « plein-ecran » : bannière pleine hauteur, bloc centré, indicateur de
  // défilement. Le reste du contenu et des données est identique.
  const plein = sectionVariant(config.siteTheme, "hero") === "plein-ecran";
  const P = getPage(config, "accueil") as { heroCta?: string; heroNote?: string };
  // Note réelle issue des avis clients (agrégat maintenu par triggers).
  const ratingVal = config.rating ?? 0;
  const reviews = config.ratingCount || 0;
  // Pastille : texte personnalisé du pizzaiolo s'il en a saisi un, sinon l'état
  // d'ouverture réel — prochain créneau et lieu du jour pour les food trucks.
  // L'ancien texte stock enregistré tel quel vaut « non personnalisé ».
  const rawNote = (P.heroNote ?? "").trim();
  const heroNote = rawNote === LEGACY_HERO_NOTE ? "" : rawNote;
  const pastille = heroNote ? null : openingPastille(config, now);
  const photo = config.photos?.hero;
  // Les 3 arrêts partent en variables : --hero-shape (globals.css) les
  // consomme, et un thème sur-mesure peut redéfinir la forme entière.
  const heroBg = photo ? `center/cover no-repeat url(${photo})` : "var(--hero-shape)";
  return (
    <section
      style={
        {
          position: "relative",
          minHeight: plein ? "min(100svh, 900px)" : "var(--hero-min-h)",
          display: "flex",
          alignItems: plein ? "center" : "var(--hero-align)",
          "--hero-from": hero.from,
          "--hero-mid": hero.mid,
          "--hero-to": hero.to,
          background: heroBg,
          overflow: "hidden",
        } as React.CSSProperties
      }
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          // Sur photo, un voile plus soutenu sur toute la hauteur est nécessaire pour garder le texte lisible.
          background: photo ? "var(--hero-veil-photo)" : "var(--hero-veil-flat)",
        }}
      />
      <div
        style={{
          position: "relative",
          maxWidth: "var(--page-max)",
          margin: "0 auto",
          width: "100%",
          padding: plein ? "var(--hero-pad-b) var(--page-pad-x)" : "0 var(--page-pad-x) var(--hero-pad-b)",
          textAlign: plein ? "center" : undefined,
        }}
      >
        <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "var(--eyebrow-tracking)", fontSize: "var(--eyebrow-size)", color: "var(--hero-eyebrow-color)", fontWeight: 500 }}>
          {config.tagline}
        </div>
        {config.showLogo && config.logoLight ? (
          // Le logo remplace visuellement le nom mais reste dans un <h1> (alt = nom) pour le SEO.
          <h1 style={{ margin: "8px 0 0" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={config.logoLight} alt={config.name} style={{ display: "block", height: "clamp(64px,10vw,120px)", maxWidth: "min(480px,78vw)", objectFit: "contain", objectPosition: plein ? "center" : "left center", margin: plein ? "0 auto" : undefined }} />
          </h1>
        ) : (
          <h1 style={{ margin: "8px 0 0", fontFamily: "var(--font-display)", fontWeight: "var(--hero-title-weight)" as React.CSSProperties["fontWeight"], textTransform: "var(--hero-title-case)" as React.CSSProperties["textTransform"], fontSize: "var(--hero-title-size)", lineHeight: 0.96, color: "var(--hero-title-color)", letterSpacing: "-0.01em" }}>
            {config.name}
          </h1>
        )}
        <p style={{ margin: plein ? "18px auto 24px" : "14px 0 20px", fontFamily: "var(--font-text)", fontSize: "clamp(16px,2vw,19px)", color: "var(--hero-text-color)", maxWidth: 540, lineHeight: 1.5 }}>
          {config.intro}
        </p>
        <div style={{ display: "flex", alignItems: "center", justifyContent: plein ? "center" : undefined, gap: "clamp(12px,2vw,20px)", flexWrap: "wrap" }}>
          <a href="#carte" style={{ textDecoration: "none" }}>
            <Button variant="primary" size="lg" iconRight={<ArrowDown size={18} />}>
              {P.heroCta || "Voir la carte"}
            </Button>
          </a>
          {reviews > 0 && ratingVal > 0 && (
            <Rating value={ratingVal} count={reviews} showValue size={18} style={{ color: "#fff" }} />
          )}
          {heroNote && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, color: "rgba(255,255,255,0.9)", fontSize: 14.5, fontWeight: 600 }}>
              <Clock size={16} /> {heroNote}
            </span>
          )}
          {pastille && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, color: "rgba(255,255,255,0.9)", fontSize: 14.5, fontWeight: 600 }}>
              {pastille.open && <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--basil-500)", flex: "none" }} />}
              <Clock size={16} /> {pastille.text}
            </span>
          )}
          {pastille?.address && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, color: "rgba(255,255,255,0.9)", fontSize: 14.5, fontWeight: 600 }}>
              <MapPin size={16} /> {pastille.address}
            </span>
          )}
        </div>
      </div>
      {plein && (
        <a
          href="#carte"
          aria-label="Descendre à la carte"
          style={{ position: "absolute", left: "50%", bottom: 24, transform: "translateX(-50%)", color: "var(--hero-text-color)", opacity: 0.75 }}
        >
          <ArrowDown size={22} />
        </a>
      )}
    </section>
  );
}

function CommentsSection({ config, comments }: { config: PizzeriaConfig; comments: PublicReviewComment[] }) {
  if (!comments.length) return null;
  return (
    <section style={{ maxWidth: "var(--page-max)", margin: "0 auto", padding: "0 var(--page-pad-x) var(--page-pad-b)" }}>
      <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "var(--eyebrow-tracking)", fontSize: "var(--eyebrow-size)", color: "var(--eyebrow-color)", fontWeight: 500 }}>
        Avis clients
      </div>
      <h2 style={{ margin: "6px 0 22px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase", fontSize: "clamp(28px,3.2vw,40px)", color: "var(--ink-900)", lineHeight: 1 }}>
        Ils en parlent
      </h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,300px),1fr))", gap: 20 }}>
        {comments.map((c) => (
          <figure key={c.id} style={{ margin: 0, background: "var(--card-bg)", border: "var(--card-border)", borderRadius: "var(--card-radius)", boxShadow: "var(--card-shadow)", padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
            {c.rating != null && <Rating value={c.rating} size={15} />}
            <blockquote style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, lineHeight: 1.6, color: "var(--text-body)", fontStyle: "italic" }}>
              « {c.comment} »
            </blockquote>
            <figcaption style={{ fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--text-muted)" }}>
              {c.author} ·{" "}
              {new Date(c.submittedAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function HomeClient({
  config,
  slug,
  menu,
  comments = [],
  nowIso,
}: {
  config: PizzeriaConfig;
  slug: string;
  menu: MenuItem[];
  comments?: PublicReviewComment[];
  /** Instant du rendu serveur — filtrage « pizza du moment » identique SSR/client. */
  nowIso: string;
}) {
  const cart = useCart();
  const [typeFilter, setTypeFilter] = React.useState("toutes");
  const [open, setOpen] = React.useState(false);
  // Popup d'options ouverte : sur un article de la carte (ajout) ou rouverte
  // sur une ligne du panier (`line` — relance suppléments, met à jour la ligne).
  const [options, setOptions] = React.useState<{ item: MenuItem; line?: CartItem } | null>(null);
  const P = getPage(config, "accueil") as { menuEyebrow?: string; menuTitle?: string };

  // Les suppléments ne sont jamais affichés comme produits : ils n'apparaissent
  // que dans la popup d'options des articles qu'ils ciblent. Un article
  // temporaire (« pizza du moment ») hors fenêtre disparaît de la vitrine.
  const now = new Date(nowIso);
  const tz = config.timezone || "Europe/Paris";
  const available = storefrontVisibleItems(menu, now, tz);
  // Les temporaires en cours quittent leur section normale pour la mise en avant
  // en tête de carte : le premier sur l'ardoise, les autres (il ne devrait y en
  // avoir qu'un) en cartes juste dessous.
  const specials = available.filter((m) => specialStatus(m, now, tz) === "active");
  const [featured, ...moreSpecials] = specials;
  const regular = available.filter((m) => specialStatus(m, now, tz) === "none");
  const list = regular.filter((m) => typeFilter === "toutes" || m.type === typeFilter);
  // Libellés des types selon la cuisine (« Burgers », « Tacos »…) — les values restent techniques.
  const types = menuTypes(config.cuisine);
  const typeTabs = [
    { value: "toutes", label: "Toutes" },
    ...types.filter((t) => regular.some((m) => m.type === t.value)),
  ];
  // Une section par type (produit principal, Entrées, Desserts, Boissons) pour la lisibilité.
  const groups = types.map((t) => ({ ...t, items: list.filter((m) => m.type === t.value) })).filter((g) => g.items.length > 0);

  // Cross-sell de la popup : sides puis boissons pour tous les articles (moins
  // la famille de l'article lui-même). Compte aussi dans hasOptions — un
  // article sans taille ni supplément ouvre quand même la popup si la carte a
  // des sides ou des boissons à proposer.
  const crossSellFor = (m: Pick<MenuItem, "type">) => {
    const { sides, drinks } = crossSellItems(m, menu, now, tz);
    return [
      { label: typeLabel("side", config.cuisine), items: sides },
      { label: typeLabel("boisson", config.cuisine), items: drinks },
    ].filter((s) => s.items.length > 0);
  };

  // Popup d'options dès que l'article a des tailles, des suppléments applicables
  // ou du cross-sell ; sinon ajout direct (historique).
  const hasOptionsFor = (m: MenuItem) =>
    (m.sizes?.length ?? 0) > 0 || applicableSupplements(m, menu).length > 0 || crossSellFor(m).length > 0;

  const supplementLines = (sups?: MenuItem[]) =>
    sups?.length ? sups.map((s) => ({ id: s.id, name: s.name, price: s.price })) : undefined;

  // Cross-sell coché dans la popup : chaque extra est une ligne à part
  // entière (format le moins cher pour les multi-formats).
  const addExtras = (extras?: MenuItem[]) => {
    for (const x of extras ?? []) {
      const xSize = cheapestSize(x);
      cart.add({
        id: x.id,
        name: x.name,
        price: xSize?.price ?? x.price,
        size: xSize?.label,
        ingredients: x.ingredients,
        type: x.type,
        image: x.image_url,
      });
      posthog.capture("item_added_to_cart", {
        item_id: x.id,
        item_type: x.type,
        item_size: xSize?.label ?? null,
        unit_price: xSize?.price ?? x.price,
        supplements_count: 0,
        cross_sell: true,
        pizzeria_slug: slug,
      });
    }
  };

  const add = (m: MenuItem, size?: MenuSize, sups?: MenuItem[], extras?: MenuItem[]) => {
    const unitPrice = size?.price ?? m.price;
    cart.add({
      id: m.id,
      name: m.name,
      price: unitPrice,
      size: size?.label,
      supplements: supplementLines(sups),
      ingredients: m.ingredients,
      type: m.type,
      image: m.image_url,
    });
    posthog.capture("item_added_to_cart", {
      item_id: m.id,
      item_type: m.type,
      item_size: size?.label ?? null,
      unit_price: unitPrice,
      supplements_count: sups?.length ?? 0,
      pizzeria_slug: slug,
    });
    addExtras(extras);
    setOptions(null);
    setOpen(true);
  };

  /**
   * Popup rouverte depuis le panier : la ligne est remplacée sur place —
   * quantité et position gardées — au lieu d'en créer une seconde, et le
   * cross-sell coché part en lignes séparées comme à l'ajout.
   */
  const updateLine = (line: CartItem, m: MenuItem, size?: MenuSize, sups?: MenuItem[], extras?: MenuItem[]) => {
    const unitPrice = size?.price ?? m.price;
    cart.replace(cartKey(line), { ...line, price: unitPrice, size: size?.label, supplements: supplementLines(sups) });
    posthog.capture("cart_line_options_updated", {
      item_id: m.id,
      item_type: m.type,
      item_size: size?.label ?? null,
      unit_price: unitPrice,
      supplements_count: sups?.length ?? 0,
      // Négatif si le client en a retiré : c'est le gain net de la relance.
      supplements_added: (sups?.length ?? 0) - (line.supplements?.length ?? 0),
      qty: line.qty,
      pizzeria_slug: slug,
    });
    addExtras(extras);
    setOptions(null);
    setOpen(true);
  };

  // Grille de cartes (tous les tenants) ou liste typographique (sur-mesure) :
  // mêmes articles, mêmes actions — seul le rendu change.
  const menuVariant = sectionVariant(config.siteTheme, "menu");
  const itemsBlock = (items: MenuItem[], special = false) => {
    const rows = items.map((m) => {
      const hasOptions = hasOptionsFor(m);
      const badges = special
        ? [{ label: specialLabel(m.type, config.cuisine), tone: "amber" as const }, ...(m.badges ?? [])]
        : m.badges ?? [];
      return { item: m, badges, allergens: allergensLine(m), hasOptions } satisfies Omit<MenuListRow, "onActivate"> & { hasOptions: boolean };
    });
    if (menuVariant === "liste") {
      return (
        <MenuList
          rows={rows.map(({ item, badges, allergens, hasOptions }) => ({
            item,
            badges,
            allergens,
            onActivate: () => (hasOptions ? setOptions({ item }) : add(item)),
          }))}
        />
      );
    }
    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,var(--menu-col-min)),1fr))", gap: "var(--menu-gap)" }}>
        {rows.map(({ item: m, badges, hasOptions }) => (
          <PizzaCard
            key={m.id}
            name={m.name}
            ingredients={m.ingredients}
            allergens={allergensLine(m)}
            price={m.price}
            was={m.was}
            sizes={m.sizes}
            image={m.image_url}
            focus={{ x: m.image_focus_x ?? 50, y: m.image_focus_y ?? 50 }}
            view3d={view3dReady(m, config.cuisine)}
            badges={badges}
            rating={m.rating}
            ratingCount={m.rating_count}
            onAdd={(size) => add(m, size)}
            onOpenOptions={hasOptions ? () => setOptions({ item: m }) : undefined}
          />
        ))}
      </div>
    );
  };

  return (
    <>
      <TopBar config={config} slug={slug} active="La carte" onCart={() => setOpen(true)} />
      <Hero config={config} now={now} />
      <main id="carte" style={{ maxWidth: "var(--page-max)", margin: "0 auto", padding: "var(--menu-pad-t) var(--page-pad-x) var(--page-pad-b)", scrollMarginTop: 70 }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 16, marginBottom: 24 }}>
          <div>
            <div style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "var(--eyebrow-tracking)", fontSize: "var(--eyebrow-size)", color: "var(--eyebrow-color)", fontWeight: 500 }}>
              {P.menuEyebrow || "Notre carte"}
            </div>
            <h2 style={{ margin: "6px 0 0", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "var(--section-title-case)" as React.CSSProperties["textTransform"], fontSize: "var(--section-title-size)", color: "var(--ink-900)", lineHeight: 1 }}>
              {P.menuTitle || String(defaultPages(config.cuisine).accueil?.menuTitle ?? "")}
            </h2>
            {/* La mention des prix vit près des prix, dès le haut de la carte. */}
            <div style={{ marginTop: 8, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-subtle)" }}>{priceNotice(config)}</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {typeTabs.map((c) => (
              <Tag key={c.value} selected={typeFilter === c.value} onClick={() => setTypeFilter(c.value)}>
                {c.label}
              </Tag>
            ))}
          </div>
        </div>
        {featured && (
          <div style={{ marginBottom: "var(--page-block-gap)" }}>
            <SpecialHero
              item={featured}
              label={specialLabel(featured.type, config.cuisine)}
              untilLabel={specialUntilLabel(featured, now, tz)}
              view3d={view3dReady(featured, config.cuisine)}
              onAdd={() => (hasOptionsFor(featured) ? setOptions({ item: featured }) : add(featured))}
            />
          </div>
        )}
        {moreSpecials.length > 0 && (
          <section style={{ marginBottom: "var(--page-block-gap)" }}>
            <h3 style={{ display: "flex", alignItems: "center", gap: 14, margin: "0 0 18px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "var(--section-title-case)" as React.CSSProperties["textTransform"], letterSpacing: "0.04em", fontSize: "var(--group-title-size)", color: "var(--eyebrow-color)" }}>
              En ce moment
              <span aria-hidden style={{ flex: 1, height: 1, background: "var(--border-hair)" }} />
            </h3>
            {itemsBlock(moreSpecials, true)}
          </section>
        )}
        {groups.map((g, gi) => (
          <section key={g.value} style={{ marginTop: gi > 0 ? "var(--page-block-gap)" : 0 }}>
            {groups.length > 1 && (
              <h3 style={{ display: "flex", alignItems: "center", gap: 14, margin: "0 0 18px", fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "var(--section-title-case)" as React.CSSProperties["textTransform"], letterSpacing: "0.04em", fontSize: "var(--group-title-size)", color: "var(--ink-900)" }}>
                {g.label}
                <span aria-hidden style={{ flex: 1, height: 1, background: "var(--border-hair)" }} />
              </h3>
            )}
            {itemsBlock(g.items)}
          </section>
        ))}
        {/* L'affichage « au lieu de vente » : prix TTC, origine des viandes,
            traces — une fois, sous toute la carte, avec le lien vers la page. */}
        <ConsumerInfoBlock config={config} href={`/${slug}/allergenes`} />
      </main>
      <CommentsSection config={config} comments={comments} />
      {options && (
        <ItemOptionsModal
          item={options.item}
          supplements={applicableSupplements(options.item, menu)}
          crossSell={crossSellFor(options.item)}
          initial={
            options.line && {
              size: options.line.size,
              supplementIds: (options.line.supplements ?? []).map((s) => s.id),
            }
          }
          qty={options.line?.qty ?? 1}
          confirmLabel={options.line ? "Mettre à jour" : "Ajouter"}
          onConfirm={(size, sups, extras) =>
            options.line
              ? updateLine(options.line, options.item, size, sups, extras)
              : add(options.item, size, sups, extras)
          }
          onClose={() => setOptions(null)}
        />
      )}
      <CartDrawer
        slug={slug}
        cuisine={config.cuisine}
        menu={menu}
        open={open}
        onClose={() => setOpen(false)}
        onEditLine={(line, item) => setOptions({ item, line })}
        priceNotice={priceNotice(config)}
      />
    </>
  );
}
