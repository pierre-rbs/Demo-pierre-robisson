import "server-only";
/**
 * Forneria — les outils MCP des vitrines : créer le site démo d'une carte
 * prospect, puis en régler TOUT — identité, horaires, commandes, apparence,
 * photos, textes des pages, thème sur-mesure, carte, équipe.
 *
 * Même principe que les autres espaces : le MCP ne pense pas, il vérifie et il
 * enregistre. Les écritures passent par site-store.ts, qui partage ses
 * invariants avec le dashboard (config-row.ts, menu-conventions.ts,
 * site-theme.ts, create-pizzeria.ts). Les entrées sont vérifiées par
 * site-input.ts, plus strictement que les écrans : c'est un modèle qui écrit.
 *
 * Deux garde-fous :
 * — un site CLIENT (pas une démo) ne s'écrit qu'avec confirmer_site_client ;
 * — aucune image ne reste chez un tiers : toute URL est réhébergée.
 *
 * Ce que ces outils N'EXPOSENT PAS : la suppression d'un site, le transfert au
 * client, le domaine perso, les paiements en ligne et le standard — des gestes
 * irréversibles ou qui engagent de l'argent, faits à la main dans le dashboard.
 */
import { fromJsonSchema, type McpServer } from "@modelcontextprotocol/server";

import * as store from "../site-store";
import { parseMenuItem, parseSiteSettings, parseTeamMember, MERGED_BLOCKS, type MenuItemFields } from "../site-input";
import { PHOTO_SLOTS } from "../photo-slots";
import { FONTS, ROUNDNESS } from "../theme";
import { DOW, MENU_TYPE_VALUES } from "../defaults";
import { adminMenuTypes, defaultPages } from "../cuisines";
import { fmtPrice } from "../format";
import { SECTION_VARIANTS, type SiteTheme } from "../site-theme";
import type { MenuItem } from "../types";
import { view3dDish } from "../view-3d";

type JsonSchema = Parameters<typeof fromJsonSchema>[0];
const args = <T>(schema: JsonSchema) => fromJsonSchema<T>(schema);

const text = (body: string) => ({ content: [{ type: "text" as const, text: body }] });
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

const SITE_ARG = { type: "string", description: "Le site : son slug (« loulou-pizz ») ou son id — site_liste les donne." } as const;
const CONFIRM_ARG = {
  type: "boolean",
  description: "Obligatoire pour écrire sur le site d'un CLIENT (pas une démo) : ses clients le voient tel quel.",
} as const;

const DAY_ORDER = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].filter((d) => DOW.includes(d));
const DAY_LABEL: Record<string, string> = { lun: "Lundi", mar: "Mardi", mer: "Mercredi", jeu: "Jeudi", ven: "Vendredi", sam: "Samedi", dim: "Dimanche" };

/** Le site visé, et le refus motivé s'il n'est pas écrivable. */
async function writableSite(ref: string, confirmed?: boolean): Promise<store.SiteRef | { error: string }> {
  const site = await store.findSite(ref);
  if (!site) return { error: `Site « ${ref} » introuvable — site_liste donne les slugs.` };
  const refused = store.guardWrite(site, confirmed);
  return refused ? { error: refused } : site;
}

const siteLabel = (s: store.SiteRef) => `${s.name} (/${s.slug}, ${s.isDemo ? "démo" : "CLIENT"}${s.published ? "" : ", fermé"})`;

/* ------------------------------------------------------------- Rendus */

function menuItemLine(m: MenuItem, cuisine: string): string {
  const price = m.sizes?.length ? m.sizes.map((s) => `${s.label} ${fmtPrice(s.price)}`).join(" / ") : fmtPrice(m.price);
  const bits = [price];
  if (m.was) bits.push(`au lieu de ${fmtPrice(m.was)}`);
  if (!m.dispo) bits.push("ÉPUISÉ");
  if (m.badges?.length) bits.push(`badges : ${m.badges.map((b) => `${b.label}${b.tone ? ` (${b.tone})` : ""}`).join(", ")}`);
  if (m.image_url) bits.push(`photo ${m.image_url}`);
  if (view3dDish(m, cuisine)) bits.push(m.view3d_enabled ? "vue 3D" : "sans vue 3D");
  if (m.special_from) bits.push(`du moment ${m.special_from} → ${m.special_until}`);
  if (m.type === "supplement" && m.applies_to) bits.push(`proposé sur : ${[...m.applies_to.types, ...m.applies_to.item_ids].join(", ") || "rien"}`);
  if (m.vat_category && m.vat_category !== "immediat") bits.push(`TVA ${m.vat_category}`);
  return `- [${m.id}] ${m.name} · ${bits.join(" · ")}${m.ingredients ? `\n  ${m.ingredients}` : ""}`;
}

function menuSheet(menu: MenuItem[], cuisine: string): string {
  if (!menu.length) return "Carte vide.";
  const lines: string[] = [];
  for (const t of adminMenuTypes(cuisine)) {
    const items = menu.filter((m) => m.type === t.value);
    if (!items.length) continue;
    lines.push(`## ${t.label} (${t.value}) — ${items.length}`, ...items.map((m) => menuItemLine(m, cuisine)), "");
  }
  return lines.join("\n").trim();
}

function themeSummary(theme: SiteTheme, full: boolean): string {
  if (!Object.keys(theme).length) return "Aucun (rendu standard de la plateforme).";
  const { css, ...rest } = theme;
  const lines = [JSON.stringify(rest, null, 2)];
  if (css) lines.push(full ? `CSS (${css.length} caractères) :\n${css}` : `CSS : ${css.length} caractères (theme_complet: true pour le lire).`);
  return lines.join("\n");
}

function siteSheet(sheet: store.SiteSheet, fullTheme: boolean): string {
  const { site, config: c, theme, menu, team, prospect } = sheet;
  const pages = defaultPages(c.cuisine);
  const effectivePages = Object.fromEntries(
    [...new Set([...Object.keys(pages), ...Object.keys(c.pages ?? {})])].map((k) => [k, { ...(pages[k] ?? {}), ...(c.pages?.[k] ?? {}) }]),
  );
  const schedule = DAY_ORDER.map((d) => {
    const day = c.schedule?.[d];
    if (!day || day.closed) return `${DAY_LABEL[d]} : fermé`;
    return `${DAY_LABEL[d]} : ${day.slots.map((s) => `${s[0]}–${s[1]}`).join(", ")}${day.address ? ` (${day.address})` : ""}`;
  });
  const menuCounts = adminMenuTypes(c.cuisine)
    .map((t) => [t.label, menu.filter((m) => m.type === t.value).length] as const)
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${n} ${label.toLowerCase()}`);
  return [
    `# ${c.name}`,
    `${site.url} · id ${site.id} · ${site.isDemo ? "démo" : "site CLIENT"} · ${c.published ? "en ligne" : "FERMÉ"} · ${c.cuisine}`,
    prospect ? `Carte prospect : ${prospect.name} [${prospect.id}] · étape ${prospect.stage}` : "Aucune carte prospect liée.",
    "",
    "## Identité",
    `nom : ${c.name}`,
    `accroche : ${c.tagline}`,
    `intro : ${c.intro}`,
    `adresse : ${c.address || "—"} · telephone : ${c.phone || "—"} · email : ${c.email || "—"}`,
    `raison_sociale : ${c.legalName || "—"} · siret : ${c.siret || "—"} · tva_intracom : ${c.vatNumber || "—"}`,
    "",
    "## Horaires",
    ...schedule,
    c.closures?.length ? `fermetures : ${c.closures.map((x) => `${x.from} → ${x.until}${x.note ? ` (${x.note})` : ""}`).join(" ; ")}` : "fermetures : aucune",
    `fermeture_exceptionnelle : ${c.forceClosed ? "OUI (commandes coupées)" : "non"}`,
    "",
    "## Commandes",
    `modes : ${JSON.stringify(c.modes)}`,
    `livraison : frais ${fmtPrice(c.deliveryFee)} · minimum ${fmtPrice(c.minOrder)} · rayon ${c.deliveryRadius} km · zones « ${c.deliveryZones || "—"} »`,
    `paiements : ${JSON.stringify(c.payments)} · creneaux : ${JSON.stringify(c.slots)}`,
    `reservation : ${JSON.stringify(c.reservation)}`,
    "",
    "## Apparence",
    `couleurs : principale ${c.brandColor ?? "défaut"} · secondaire ${c.secondaryColor ?? "défaut"} · appoint ${c.accentColor ?? "défaut"} · dégradé ${c.heroFrom ?? "—"} / ${c.heroMid ?? "—"} / ${c.heroTo ?? "—"}`,
    `police : ${c.font ?? "défaut"} · coins : ${c.roundness ?? "défaut"} · afficher_logo : ${c.showLogo}`,
    `logo : ${c.logo ?? "—"}`,
    `logo_clair : ${c.logoLight ?? "—"}`,
    "",
    "## Photos",
    ...PHOTO_SLOTS.map((slot) => `${slot} : ${c.photos?.[slot] ?? "—"}`),
    "",
    "## Pages (texte affiché = défaut de la plateforme + ce qui a été saisi)",
    JSON.stringify(effectivePages, null, 2),
    "",
    "## Thème sur-mesure",
    themeSummary(theme, fullTheme),
    "",
    "## Carte",
    menu.length ? `${menu.length} articles : ${menuCounts.join(", ")} — le détail avec site_carte.` : "Vide.",
    "",
    "## Équipe",
    team.length ? team.map((t) => `- ${t.name}${t.role ? ` — ${t.role}` : ""}`).join("\n") : "Personne.",
  ].join("\n");
}

/* -------------------------------------------------------------- Schémas */

const ARTICLE_SCHEMA = {
  type: "object",
  description: "Un article de la carte.",
  properties: {
    nom: { type: "string" },
    type: { type: "string", enum: MENU_TYPE_VALUES, description: "pizza, plat, entree, side (accompagnement), dessert, boisson, supplement." },
    ingredients: { type: "string", description: "La liste de la carte, séparée par des virgules. Pour une pizza, la base d'abord (« Base crème, mozza, … ») : la pizza dessinée en tient compte. Un burger se monte tout seul (pain, sauce, crudités, steak, fromage…) ; une salade se pose sur la première salade ou céréale citée." },
    prix: { type: "number" },
    prix_barre: { type: ["number", "null"] },
    tailles: { type: "array", description: "Formats avec leur prix : [{ libelle, prix }]. Le prix affiché devient « dès » le plus bas.", items: { type: "object" } },
    badges: { type: "array", description: "[{ libelle, ton }] — ton : neutral, tomato, basil, amber.", items: { type: "object" } },
    disponible: { type: "boolean" },
    tva: { type: "string", enum: ["immediat", "conditionne", "alcool", "autre"], description: "immediat par défaut ; alcool pour la bière et le vin." },
    supplement_pour: { type: "object", description: "Suppléments seulement : { types: [\"pizza\"], articles: [ids] }." },
    moment_du: { type: ["string", "null"], description: "Pizza du moment : premier jour AAAA-MM-JJ (avec moment_au)." },
    moment_au: { type: ["string", "null"] },
    vue_3d: { type: "boolean", description: "Pizzas, burgers et salades : le plat dessiné d'après ses ingrédients (active par défaut)." },
    image: { type: ["string", "null"], description: "URL https de la photo — réhébergée automatiquement. null la retire." },
    cadrage_x: { type: "number", description: "Point focal de la photo, 0-100 (50 = centre)." },
    cadrage_y: { type: "number" },
  },
} as const;

/* -------------------------------------------------------------- Outils */

export function registerSiteTools(server: McpServer): void {
  server.registerTool(
    "site_liste",
    {
      title: "Lister les vitrines",
      description: "Les vitrines de la plateforme, les plus récentes d'abord : slug, démo ou client, en ligne ou fermée, et la carte prospect liée. 100 au plus.",
      inputSchema: args<{ q?: string; demo?: boolean }>({
        type: "object",
        properties: {
          q: { type: "string", description: "Filtre sur le nom." },
          demo: { type: "boolean", description: "true = les démos seules ; false = les sites clients seuls." },
        },
      }),
    },
    async (a) => {
      const rows = await store.listSites({ q: a.q, demo: a.demo });
      if (!rows.length) return text("Aucune vitrine.");
      return text(
        rows
          .map((s) => `- [${s.id}] ${siteLabel(s)} · ${s.url}${s.prospect ? ` · carte « ${s.prospect.name} » (${s.prospect.stage})` : ""}`)
          .join("\n"),
      );
    },
  );

  server.registerTool(
    "site_lire",
    {
      title: "Lire une vitrine",
      description:
        "TOUT ce qui règle une vitrine, sous les noms que site_modifier attend : identité, horaires, commandes, apparence, photos, textes des pages (défaut + saisi), thème sur-mesure et un résumé de la carte et de l'équipe. À lire avant de modifier.",
      inputSchema: args<{ site: string; theme_complet?: boolean }>({
        type: "object",
        properties: {
          site: SITE_ARG,
          theme_complet: { type: "boolean", description: "Inclure le CSS du thème en entier." },
        },
        required: ["site"],
      }),
    },
    async (a) => {
      const site = await store.findSite(a.site);
      if (!site) return fail(`Site « ${a.site} » introuvable — site_liste donne les slugs.`);
      const sheet = await store.readSite(site);
      if (!sheet) return fail("Lecture impossible.");
      return text(siteSheet(sheet, a.theme_complet === true));
    },
  );

  server.registerTool(
    "site_creer",
    {
      title: "Créer le site démo d'une carte prospect",
      description:
        "Le geste du bouton « Créer le site démo » de la carte prospect : une vitrine en démo, possédée par l'admin (transférable au pizzaiolo par son lien d'invitation), reliée à la carte (son journal le consigne ; la carte reste dans sa colonne). Elle naît avec la carte et l'équipe de démo de la plateforme et les horaires de la carte prospect (ou de la fiche Google si tu donnes le lien — une recherche payante) : remplace ensuite la carte (site_carte_remplacer), l'équipe (site_equipe) et règle le reste (site_modifier, site_theme). Une carte n'a qu'un site.",
      inputSchema: args<{ carte: string; nom?: string; slug?: string; lien_google_maps?: string }>({
        type: "object",
        properties: {
          carte: { type: "string", description: "L'id de la carte prospect (prospection_kanban, prospection_carte)." },
          nom: { type: "string", description: "Le nom affiché ; défaut : celui de la carte." },
          slug: { type: "string", description: "L'adresse (forneria.fr/<slug>) ; défaut : déduite du nom, suffixée si déjà prise." },
          lien_google_maps: { type: "string", description: "Sa fiche Google : on y lit les horaires si la carte n'en a pas." },
        },
        required: ["carte"],
      }),
    },
    async (a) => {
      const r = await store.createSiteForProspect(a.carte, { name: a.nom, slug: a.slug, googleMapsUrl: a.lien_google_maps });
      if (!r.ok) return fail(r.error);
      return text(
        `Site démo créé : ${siteLabel(r.site)} → ${r.site.url}\nid ${r.site.id}\nIl porte la carte et l'équipe de démo : remplace-les (site_carte_remplacer, site_equipe), puis règle le reste avec site_modifier et site_theme.`,
      );
    },
  );

  server.registerTool(
    "site_modifier",
    {
      title: "Régler une vitrine",
      description:
        "Change les réglages fournis, rien d'autre. Photos, pages, horaires et blocs (modes, paiements, creneaux, reservation) se FUSIONNENT avec l'existant : une page ou un jour à la fois suffit ; dans « pages », null retire un champ (il reprend son texte par défaut). Toute image (logo, photos) est téléchargée et réhébergée. Une clé inconnue est refusée en listant les bonnes : lis site_lire d'abord.",
      inputSchema: args<{ site: string; reglages: Record<string, unknown>; confirmer_site_client?: boolean }>({
        type: "object",
        properties: {
          site: SITE_ARG,
          confirmer_site_client: CONFIRM_ARG,
          reglages: {
            type: "object",
            additionalProperties: true,
            properties: {
              nom: { type: "string" },
              accroche: { type: "string", description: "La phrase sous le nom (titre de la bannière d'accueil)." },
              intro: { type: "string", description: "Le paragraphe de la bannière d'accueil." },
              adresse: { type: "string" },
              telephone: { type: "string" },
              email: { type: "string" },
              raison_sociale: { type: "string" },
              siret: { type: "string" },
              tva_intracom: { type: "string" },
              mention_allergenes: { type: "string", description: "Mention traces / contamination croisée sous la carte." },
              origines_viandes: { type: "object", description: "{ \"boeuf\": \"France\", \"porc\": …, \"volaille\": …, \"ovin\": …, \"autres\": … }" },
              couleur_principale: { type: "string", description: "Boutons, prix, liens — hexadécimal, \"\" = défaut." },
              couleur_secondaire: { type: "string", description: "Intitulés, pied de page, icônes." },
              couleur_appoint: { type: "string", description: "États « ouvert », succès." },
              degrade_haut: { type: "string", description: "Dégradé de la bannière et des en-têtes (sans photo)." },
              degrade_milieu: { type: "string" },
              degrade_bas: { type: "string" },
              police: { type: "string", enum: [...Object.keys(FONTS), ""], description: "Paire de polices ; « bistrot », « editoriale », « atelier » sont réservées au sur-mesure." },
              coins: { type: "string", enum: [...Object.keys(ROUNDNESS), ""] },
              logo: { type: ["string", "null"], description: "Logo foncé, pour la barre claire. URL https (réhébergée), \"\" retire." },
              logo_clair: { type: ["string", "null"], description: "Logo affiché dans la bannière d'accueil (clair sur photo sombre, d'habitude)." },
              afficher_logo: { type: "boolean", description: "Le logo à la place du nom." },
              photos: { type: "object", description: `{ emplacement: URL | "" } — emplacements : ${PHOTO_SLOTS.join(", ")}.` },
              horaires: { type: "object", description: "{ \"lun\": { \"closed\": false, \"slots\": [[\"12:00\",\"14:00\"],[\"18:00\",\"21:00\"]] }, … } — jours fournis seulement. Au-delà de minuit, fermer à 23:59." },
              fermetures: { type: "array", description: "Fermetures datées [{ from, until, note }] — la liste REMPLACE l'existante." },
              fermeture_exceptionnelle: { type: "boolean", description: "Coupe les commandes tout de suite, jusqu'à nouvel ordre." },
              emplacement_du_jour: { type: ["object", "null"], description: "{ date, address, note } — food trucks." },
              modes: { type: "object", description: "{ emporter, place, livraison } — booléens." },
              frais_livraison: { type: "number" },
              minimum_commande: { type: "number" },
              rayon_livraison: { type: "number", description: "En km." },
              zones_livraison: { type: "string" },
              paiements: { type: "object", description: "{ cb, applepay, especes, tickets } — booléens." },
              creneaux: { type: "object", description: "{ interval (min), capacity (commandes par créneau), lead (délai min) }." },
              horizon_commande_jours: { type: "number", description: "Jusqu'à combien de jours à l'avance on commande (0 = le jour même)." },
              reservation: { type: "object", description: `Champs : ${Object.keys(MERGED_BLOCKS.reservation.fields).join(", ")}.` },
              pages: { type: "object", description: "{ page: { champ: valeur } } — pages et champs dans site_lire (accueil, concept, equipe, actualites, infos, global…). « enabled »: false masque une page." },
              publie: { type: "boolean", description: "false ferme la vitrine au public." },
              demo: { type: "boolean", description: "Drapeau démo (noindex, transférable)." },
              type_resto: { type: "string" },
            },
          },
        },
        required: ["site", "reglages"],
      }),
    },
    async (a) => {
      const site = await writableSite(a.site, a.confirmer_site_client);
      if ("error" in site) return fail(site.error);
      const parsed = parseSiteSettings(a.reglages ?? {});
      if (!parsed.ok) return fail(parsed.error);
      const r = await store.updateSiteSettings(site, parsed);
      if (!r.ok) return fail(r.error);
      return text(r.changed.length ? `Enregistré sur ${siteLabel(site)} : ${r.changed.join(", ")}.\n${site.url}` : "Rien à changer.");
    },
  );

  server.registerTool(
    "site_theme",
    {
      title: "Poser le thème sur-mesure",
      description:
        "Le thème sur-mesure (site_theme) : `tokens` (variables CSS de la vitrine — le levier principal), `sections` (variantes de mise en page), `font` (clé de police) et `css` (CSS libre, confiné à la vitrine ; les styles de la vitrine sont inline, donc ce qui les remplace porte !important). « remplacer » écrit le thème tel quel ({} le retire) ; « fusionner » ajoute ou remplace les tokens et sections fournis, et remplace font et css s'ils sont donnés. RÈGLE ABSOLUE : le thème HABILLE les données du site, il ne les remplace jamais — tout ce que le pizzaiolo règle dans son dashboard doit continuer d'agir sur la vitrine. Donc aucune photo, aucun texte, aucune couleur du site en dur : la photo d'accueil reste le fond que pose le composant sur sa section : pour la montrer dans un cadre, masquer ce fond (background-size: 0 0 !important, sans toucher background-image) et la reprendre dans un pseudo-élément avec background-image: inherit et background-size: cover — jamais une taille forcée sur les deux axes, la photo se déformerait ; les couleurs de Mes pages passent par var(--tomato-500) (principale) et var(--amber-400)/var(--amber-500) (secondaire) ; la police se règle avec site_modifier (police), pas avec `font`, qui écrase son choix. Seul le décor absent du dashboard (motif, texture) s'écrit en dur, ses images réhébergées (site_importer_image). Et ne jamais casser l'interface : aucun contexte d'empilement (isolation, transform, z-index, filter) autour de la carte (#carte) — la visionneuse 3D, ouverte depuis un article, passerait sous la barre du site avec sa croix de fermeture. Rend le thème normalisé, tel que la vitrine le lira.",
      inputSchema: args<{ site: string; theme: Record<string, unknown> | string; mode?: "remplacer" | "fusionner"; confirmer_site_client?: boolean }>({
        type: "object",
        properties: {
          site: SITE_ARG,
          confirmer_site_client: CONFIRM_ARG,
          mode: { type: "string", enum: ["remplacer", "fusionner"], default: "remplacer" },
          theme: {
            type: ["object", "string"],
            description: `{ "font": "${Object.keys(FONTS).join("|")}", "sections": { ${Object.entries(SECTION_VARIANTS).map(([k, v]) => `"${k}": "${v.join("|")}"`).join(", ")} }, "tokens": { "--cream-100": "#fbf6ea", … }, "css": "…" } — objet, ou sa chaîne JSON.`,
          },
        },
        required: ["site", "theme"],
      }),
    },
    async (a) => {
      const site = await writableSite(a.site, a.confirmer_site_client);
      if ("error" in site) return fail(site.error);
      let incoming: unknown = a.theme;
      if (typeof incoming === "string") {
        try {
          incoming = JSON.parse(incoming);
        } catch {
          return fail("« theme » n'est pas un JSON valide.");
        }
      }
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return fail("« theme » doit être un objet.");
      let raw = incoming as Record<string, unknown>;
      if (a.mode === "fusionner") {
        const sheet = await store.readSite(site);
        const current = sheet?.theme ?? {};
        raw = {
          ...current,
          ...raw,
          tokens: { ...(current.tokens ?? {}), ...((raw.tokens as Record<string, string>) ?? {}) },
          sections: { ...(current.sections ?? {}), ...((raw.sections as Record<string, string>) ?? {}) },
        };
      }
      const r = await store.writeSiteTheme(site, raw);
      if (!r.ok) return fail(r.error);
      const { css, ...rest } = r.theme;
      // Rappel, pas refus : une image décorative a sa place dans le CSS ; une
      // photo du site non — elle ne serait plus modifiable depuis Mes pages.
      const images = css?.match(/url\(/g)?.length ?? 0;
      const reminder = images
        ? `\n⚠ ${images} image(s) en dur dans le CSS : du décor seulement. Une photo du site (accueil, pages) doit rester celle de Mes pages.`
        : "";
      return text(`Thème posé sur ${siteLabel(site)} — ${site.url}\n${JSON.stringify(rest)}${css ? `\nCSS : ${css.length} caractères.` : ""}${reminder}`);
    },
  );

  server.registerTool(
    "site_importer_image",
    {
      title: "Réhéberger une image pour une vitrine",
      description:
        "Télécharge une image (URL https ou data-URL), la vérifie, la redimensionne et la range dans le stockage Forneria, dossier du site ; rend l'URL publique. Inutile pour le logo, les photos et les articles (site_modifier et les outils de carte réhébergent d'eux-mêmes) : sert aux images DÉCORATIVES du CSS du thème (motif, texture) — jamais à une photo que le pizzaiolo gère dans Mes pages, qui doit rester modifiable. logo: true garde la transparence (PNG).",
      inputSchema: args<{ site: string; source: string; logo?: boolean }>({
        type: "object",
        properties: {
          site: SITE_ARG,
          source: { type: "string", description: "URL https, ou data-URL « data:image/png;base64,… »." },
          logo: { type: "boolean" },
        },
        required: ["site", "source"],
      }),
    },
    async (a) => {
      const site = await store.findSite(a.site);
      if (!site) return fail(`Site « ${a.site} » introuvable.`);
      const r = await store.ensureHostedImage(site, a.source, { keepAlpha: a.logo === true });
      return r.ok ? text(r.url) : fail(r.error);
    },
  );

  server.registerTool(
    "site_carte",
    {
      title: "Lire la carte d'une vitrine",
      description: "La carte par type, dans l'ordre de la vitrine : id, prix (ou tailles), badges, photo, vue 3D, disponibilité, ingrédients. Les ids servent à site_article_enregistrer, site_article_supprimer et site_carte_ordonner.",
      inputSchema: args<{ site: string }>({ type: "object", properties: { site: SITE_ARG }, required: ["site"] }),
    },
    async (a) => {
      const site = await store.findSite(a.site);
      if (!site) return fail(`Site « ${a.site} » introuvable.`);
      const menu = await store.listSiteMenu(site);
      return text(`# Carte de ${siteLabel(site)}\n\n${menuSheet(menu, site.cuisine)}`);
    },
  );

  server.registerTool(
    "site_carte_remplacer",
    {
      title: "Remplacer toute la carte",
      description:
        "Remplace TOUTE la carte par la liste donnée, dans cet ordre (la vitrine regroupe par type). Les nouveaux articles sont écrits avant que les anciens partent : une erreur laisse l'ancienne carte intacte. Les photos sont réhébergées (15 s chacune au plus : au-delà d'une dizaine, ajoute-les ensuite article par article). Les allergènes sont détectés, jamais confirmés — le pizzaiolo les relit. Ne jamais attribuer une photo à un plat qu'elle ne montre pas à coup sûr.",
      inputSchema: args<{ site: string; articles: unknown[]; confirmer_site_client?: boolean }>({
        type: "object",
        properties: {
          site: SITE_ARG,
          confirmer_site_client: CONFIRM_ARG,
          articles: { type: "array", items: ARTICLE_SCHEMA, description: "Chaque article : nom, type, prix (ou tailles) obligatoires." },
        },
        required: ["site", "articles"],
      }),
    },
    async (a) => {
      const site = await writableSite(a.site, a.confirmer_site_client);
      if ("error" in site) return fail(site.error);
      if (!Array.isArray(a.articles) || !a.articles.length) return fail("« articles » est vide : une carte a au moins un article.");
      const items: MenuItemFields[] = [];
      for (const [i, raw] of a.articles.entries()) {
        const parsed = parseMenuItem(raw, { create: true, label: `Article ${i + 1}` });
        if (!parsed.ok) return fail(parsed.error);
        items.push(parsed.fields);
      }
      const r = await store.replaceSiteMenu(site, items);
      if (!r.ok) return fail(r.error);
      return text(`Carte de ${siteLabel(site)} remplacée : ${r.count} articles, ${r.images} photos.\n${site.url}`);
    },
  );

  server.registerTool(
    "site_article_enregistrer",
    {
      title: "Ajouter ou modifier un article",
      description:
        "Sans id : ajoute l'article en fin de son type (nom, type et prix obligatoires). Avec id : ne change QUE les champs fournis ; un nom, des ingrédients ou un type qui changent remettent les allergènes « à vérifier ».",
      inputSchema: args<{ site: string; id?: string; article: unknown; confirmer_site_client?: boolean }>({
        type: "object",
        properties: {
          site: SITE_ARG,
          id: { type: "string", description: "L'id de l'article (site_carte) ; absent = création." },
          confirmer_site_client: CONFIRM_ARG,
          article: ARTICLE_SCHEMA,
        },
        required: ["site", "article"],
      }),
    },
    async (a) => {
      const site = await writableSite(a.site, a.confirmer_site_client);
      if ("error" in site) return fail(site.error);
      const parsed = parseMenuItem(a.article, { create: !a.id });
      if (!parsed.ok) return fail(parsed.error);
      const r = await store.saveSiteMenuItem(site, a.id ?? null, parsed.fields);
      if (!r.ok) return fail(r.error);
      return text(`${r.created ? "Article ajouté" : "Article modifié"} : ${r.id} (${siteLabel(site)}).`);
    },
  );

  server.registerTool(
    "site_article_supprimer",
    {
      title: "Retirer un article",
      description: "Retire un article de la carte. Pour une rupture passagère, préfère disponible: false (site_article_enregistrer) : l'article reste, marqué épuisé.",
      inputSchema: args<{ site: string; id: string; confirmer_site_client?: boolean }>({
        type: "object",
        properties: { site: SITE_ARG, id: { type: "string" }, confirmer_site_client: CONFIRM_ARG },
        required: ["site", "id"],
      }),
    },
    async (a) => {
      const site = await writableSite(a.site, a.confirmer_site_client);
      if ("error" in site) return fail(site.error);
      const r = await store.deleteSiteMenuItem(site, a.id);
      return r.ok ? text("Article retiré.") : fail(r.error);
    },
  );

  server.registerTool(
    "site_carte_ordonner",
    {
      title: "Réordonner la carte",
      description: "Les ids dans l'ordre voulu : leur rang devient leur position. L'ordre ne compte qu'à l'intérieur d'un type (la vitrine regroupe d'abord) ; les ids absents gardent leur place.",
      inputSchema: args<{ site: string; ids: string[]; confirmer_site_client?: boolean }>({
        type: "object",
        properties: { site: SITE_ARG, ids: { type: "array", items: { type: "string" } }, confirmer_site_client: CONFIRM_ARG },
        required: ["site", "ids"],
      }),
    },
    async (a) => {
      const site = await writableSite(a.site, a.confirmer_site_client);
      if ("error" in site) return fail(site.error);
      const r = await store.reorderSiteMenu(site, a.ids ?? []);
      return r.ok ? text(`${a.ids.length} articles réordonnés.`) : fail(r.error);
    },
  );

  server.registerTool(
    "site_equipe",
    {
      title: "Remplacer l'équipe",
      description:
        "Remplace l'équipe par la liste donnée, dans l'ordre ([] la vide). N'invente jamais un membre : sans information réelle, vide-la et masque la page (site_modifier, pages: { equipe: { enabled: false } }).",
      inputSchema: args<{ site: string; membres: unknown[]; confirmer_site_client?: boolean }>({
        type: "object",
        properties: {
          site: SITE_ARG,
          confirmer_site_client: CONFIRM_ARG,
          membres: {
            type: "array",
            items: {
              type: "object",
              properties: { nom: { type: "string" }, role: { type: "string" }, bio: { type: "string" }, photo: { type: "string", description: "URL https, réhébergée." } },
            },
          },
        },
        required: ["site", "membres"],
      }),
    },
    async (a) => {
      const site = await writableSite(a.site, a.confirmer_site_client);
      if ("error" in site) return fail(site.error);
      const members = [];
      for (const [i, raw] of (a.membres ?? []).entries()) {
        const parsed = parseTeamMember(raw, `Membre ${i + 1}`);
        if (!parsed.ok) return fail(parsed.error);
        members.push(parsed.member);
      }
      const r = await store.replaceSiteTeam(site, members);
      return r.ok ? text(`Équipe de ${siteLabel(site)} : ${r.count} membre(s).`) : fail(r.error);
    },
  );
}
