import "server-only";
/**
 * Forneria — les outils MCP de l'espace « Contenu ».
 *
 * PRINCIPE : le MCP ne pense pas. Il donne le contexte et il enregistre.
 * Aucun appel LLM ici — le cerveau, c'est Claude Desktop. C'est ce qui garde
 * ce serveur gratuit à faire tourner (rien à journaliser dans platform_cost)
 * et prévisible : un outil lit ou écrit, il n'improvise pas.
 *
 * Toutes les écritures passent par content-store.ts, le même noyau que les
 * server actions du dashboard : les invariants (published_at ⟺ status, dates
 * jamais écrasées, cadences lues en base) sont tenus à un seul endroit, et
 * revalidatePath garde /dashboard/contenu à jour dans la foulée.
 *
 * Les sorties sont du TEXTE, pas du JSON : c'est un modèle qui les lit, et un
 * planning en prose se comprend mieux qu'un tableau d'objets. Les identifiants
 * restent bruts pour pouvoir être renvoyés en argument.
 *
 * Les arguments sont décrits en JSON Schema littéral, comme ASSISTANT_SCHEMA
 * ailleurs dans le projet — fromJsonSchema du SDK fait le pont. Pas de zod :
 * l'ajouter à la racine met la résolution npm en conflit avec le peer zod@3
 * d'openai, et le projet n'en veut de toute façon pas.
 *
 * Les `default` du schéma sont DÉCLARATIFS : rien ne les applique côté SDK,
 * c'est chaque handler qui pose sa valeur de repli.
 */
import { fromJsonSchema, type McpServer } from "@modelcontextprotocol/server";

import { getPost, listGuidelines, listPostTypes, listPosts } from "../content";
import * as store from "../content-store";
import { buildTemplateBrief, htmlToBullets, MOCKUP_RULES, showsProduct } from "../content-brief";
import {
  addDaysIso,
  latePostCount,
  monthLabel,
  planningRunway,
  publishingSlots,
  todayIso,
} from "../content-schedule";
import { buildMediaPayload, DEFAULT_PUBLISH_TIME, facebookSkipReason, parisInstant, publishGuard, resolveFormat } from "../content-publish";
import {
  CAPTION_MAX,
  CONTENT_STATUSES,
  GUIDELINE_SECTIONS,
  POST_MEDIA_FORMATS,
  publishStateLabel,
  sectionLabel,
  statusLabel,
} from "../content-types";
import type {
  ContentGuidelineRow,
  ContentPostRow,
  ContentPostTypeRow,
  ContentSlide,
  ContentStatus,
  ContentStoryboardShot,
  PostMediaFormat,
} from "../content-types";

type JsonSchema = Parameters<typeof fromJsonSchema>[0];
/** Un schéma d'arguments, typé côté handler. */
const args = <T>(schema: JsonSchema) => fromJsonSchema<T>(schema);

const STATUS_ENUM = CONTENT_STATUSES.map((s) => s.value);
const FORMAT_ENUM = POST_MEDIA_FORMATS.map((f) => f.value);

const SLIDE_ITEM: JsonSchema = {
  type: "object",
  properties: {
    n: { type: "number" },
    label: { type: "string" },
    note: { type: "string" },
  },
  required: ["n", "label"],
};

const SHOT_ITEM: JsonSchema = {
  type: "object",
  properties: {
    n: { type: "number" },
    plan: { type: "string", description: "Ce qu'on voit : le plan, le mouvement, le fond." },
    duree: { type: "string", description: "Une durée lisible, « 2 s »." },
    texte_ecran: { type: "string", description: "Le texte incrusté à l'écran." },
    son: { type: "string", description: "Le son ou la musique, s'il compte." },
  },
  required: ["n", "plan"],
};

/* ------------------------------------------------------------- Rendus */

const text = (body: string) => ({ content: [{ type: "text" as const, text: body }] });

/** Un échec d'outil doit se voir comme un échec, pas comme un résultat vide. */
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

const result = (r: store.ContentActionResult, done: string) =>
  r.ok ? text(`${done}${r.id ? ` (id ${r.id})` : ""}`) : fail(r.error);

function postLine(p: ContentPostRow, types: ContentPostTypeRow[]): string {
  const type = types.find((t) => t.id === p.typeId);
  const format = type ? resolveFormat(p, type) : (p.format ?? "statique");
  const bits = [
    p.scheduledFor,
    `${p.typeId}${type ? ` · ${type.label}` : ""}`,
    format,
    statusLabel(p.status),
  ];
  if (p.publishState !== "none") bits.push(`envoi : ${publishStateLabel(p.publishState)}`);
  if (!p.visualUrls.length) bits.push("sans visuel");
  if (!p.caption.trim()) bits.push("sans légende");
  return `- [${p.id}] ${bits.join(" · ")}\n  ${p.headline || "(phrase à écrire)"}`;
}

function typeSheet(t: ContentPostTypeRow): string {
  const parts = [
    `## ${t.id} · ${t.label}`,
    `Job : ${t.job}`,
    `Fond : ${t.background} ${t.backgroundHex} · Format de référence : ${t.format} · Cadence : ${t.monthlyTarget}/mois · ${t.boostable ? "boostable" : "NON boostable"}`,
    "",
    "Anatomie du visuel :",
    htmlToBullets(t.structure),
  ];
  if (t.carouselStructure) parts.push("", "Anatomie en carrousel :", htmlToBullets(t.carouselStructure));
  parts.push("", "Règles de copy :", htmlToBullets(t.copyRules));
  if (t.examples.length) {
    parts.push(
      "",
      "Exemples :",
      ...t.examples.map((e) => `- ${e.text}${e.note ? ` — ${e.note}` : ""}`),
    );
  }
  parts.push("", `Légende : ${t.captionGuidance}`);
  if (t.defaultSlides.length) {
    parts.push(
      "",
      "Découpage de départ :",
      ...t.defaultSlides.map((s) => `${s.n}. ${s.label}${s.note ? ` — ${s.note}` : ""}`),
    );
  }
  if (t.templateUrl) parts.push("", `Planche Claude Design : ${t.templateUrl}`);
  return parts.join("\n");
}

function guidelineBlock(section: string, rows: ContentGuidelineRow[]): string {
  const mine = rows.filter((g) => g.section === section);
  if (!mine.length) return "";
  return [
    `## ${sectionLabel(section)}`,
    ...mine.map((g, i) => `${i + 1}. ${g.title}\n${htmlToBullets(g.body)}`),
  ].join("\n\n");
}

/* -------------------------------------------------------------- Outils */

export function registerContentTools(server: McpServer): void {
  /* ------------------------------------------------------------ Lecture */

  server.registerTool(
    "contenu_doctrine",
    {
      title: "Doctrine de contenu Forneria",
      description:
        "La référence éditoriale complète du compte Instagram de Forneria : les six types de posts (job, fond, cadence, anatomie, règles de copy, exemples, guidance de légende) et les règles de cadrage, invariants et règles rouges. À lire AVANT d'écrire ou de proposer quoi que ce soit.",
      inputSchema: args<{ type_id?: string }>({
        type: "object",
        properties: { type_id: { type: "string", description: "Limiter à une fiche type (P1…P6). Omis = tout." } },
      }),
    },
    async ({ type_id }) => {
      const [types, guidelines] = await Promise.all([listPostTypes(), listGuidelines()]);
      const kept = type_id ? types.filter((t) => t.id === type_id.toUpperCase()) : types;
      if (type_id && !kept.length) return fail(`Type ${type_id} introuvable.`);

      const parts = ["# Types de posts", ...kept.map(typeSheet)];
      if (!type_id) {
        parts.push(
          "# Règles",
          ...GUIDELINE_SECTIONS.map((s) => guidelineBlock(s.value, guidelines)).filter(Boolean),
          "# Contraintes de production",
          `- Légende : ${CAPTION_MAX} signes au maximum.`,
          "- Le planning se pose sur les lundis, mercredis et vendredis.",
          `- Formats possibles pour un post : ${POST_MEDIA_FORMATS.map((f) => f.value).join(", ")}. Une animation demande un storyboard.`,
        );
      }
      return text(parts.join("\n\n"));
    },
  );

  server.registerTool(
    "contenu_planning",
    {
      title: "Planning éditorial",
      description:
        "Les posts du planning sur une fenêtre de dates, avec l'état d'ensemble : posts en retard, autonomie du planning, prochain post. Sans argument, montre les 60 prochains jours.",
      inputSchema: args<{ du?: string; au?: string; statut?: ContentStatus }>({
        type: "object",
        properties: {
          du: { type: "string", description: "Date de début, 'AAAA-MM-JJ'. Défaut : aujourd'hui." },
          au: { type: "string", description: "Date de fin, 'AAAA-MM-JJ'. Défaut : dans 60 jours." },
          statut: { type: "string", enum: STATUS_ENUM, description: "Ne garder qu'un statut." },
        },
      }),
    },
    async ({ du, au, statut }) => {
      const today = todayIso(new Date());
      const from = du || today;
      const to = au || addDaysIso(today, 60);
      const [posts, types] = await Promise.all([listPosts(), listPostTypes()]);

      const window = posts.filter(
        (p) => p.scheduledFor >= from && p.scheduledFor <= to && (!statut || p.status === statut),
      );
      const runway = planningRunway(
        posts.map((p) => p.scheduledFor),
        today,
      );
      const late = latePostCount(posts, today);
      const next = posts.find((p) => p.scheduledFor >= today && p.status !== "abandonne");

      const head = [
        `Aujourd'hui : ${today}`,
        `Planning tenu jusqu'au ${runway.last ?? "—"} (${runway.days} jour(s) d'avance)`,
        `Posts en retard : ${late}`,
        next ? `Prochain post : ${next.scheduledFor} — ${next.headline || "(phrase à écrire)"} [${statusLabel(next.status)}]` : "Prochain post : aucun",
        "",
        `${window.length} post(s) entre le ${from} et le ${to}${statut ? ` (statut ${statusLabel(statut)})` : ""} :`,
      ];
      const body = window.length ? window.map((p) => postLine(p, types)) : ["(aucun)"];
      return text([...head, ...body].join("\n"));
    },
  );

  server.registerTool(
    "contenu_post",
    {
      title: "Un post en détail",
      description: "Tout ce que porte un post : phrase, légende, découpage, visuels, storyboard, état d'envoi.",
      inputSchema: args<{ id: string }>({
        type: "object",
        properties: { id: { type: "string", description: "L'identifiant du post." } },
        required: ["id"],
      }),
    },
    async ({ id }) => {
      const post = await getPost(id);
      if (!post) return fail("Post introuvable.");
      const types = await listPostTypes();
      const type = types.find((t) => t.id === post.typeId);

      const parts = [
        `# ${post.scheduledFor} · ${post.typeId}${type ? ` · ${type.label}` : ""}`,
        `Statut : ${statusLabel(post.status)} · Format : ${type ? resolveFormat(post, type) : (post.format ?? "?")}${post.format ? " (déclaré)" : " (hérité)"}`,
        "",
        `PHRASE DU VISUEL : ${post.headline || "(à écrire)"}`,
        post.visualNote ? `Consigne de mise en page : ${post.visualNote}` : "",
        "",
        `LÉGENDE (${post.caption.length}/${CAPTION_MAX}) :`,
        post.caption || "(vide)",
      ];
      if (post.slides?.length) {
        parts.push(
          "",
          "SLIDES :",
          ...post.slides.map((s) => `${s.n}. ${s.label}${s.note ? ` — ${s.note}` : ""}`),
        );
      }
      if (post.storyboard?.length) {
        parts.push(
          "",
          "STORYBOARD :",
          ...post.storyboard.map(
            (s) =>
              `${s.n}. ${s.plan}${s.duree ? ` [${s.duree}]` : ""}${s.texte_ecran ? ` — à l'écran : ${s.texte_ecran}` : ""}${s.son ? ` — son : ${s.son}` : ""}`,
          ),
        );
      }
      parts.push(
        "",
        `VISUELS (${post.visualUrls.length}) :`,
        ...(post.visualUrls.length ? post.visualUrls.map((u, i) => `${i + 1}. ${u}`) : ["(aucun)"]),
        "",
        `Envoi : ${publishStateLabel(post.publishState)}${post.publishAt ? ` — prévu le ${post.publishAt}` : ""}`,
        post.publishError ? `Dernière erreur : ${post.publishError}` : "",
        post.permalink ? `Permalien : ${post.permalink}` : "",
        post.notes ? `Notes : ${post.notes}` : "",
      );
      return text(parts.filter((l) => l !== "").join("\n"));
    },
  );

  server.registerTool(
    "contenu_creneaux_libres",
    {
      title: "Créneaux libres d'un mois",
      description:
        "Les lundis, mercredis et vendredis d'un mois qui ne portent encore aucun post. À consulter avant de proposer des dates : le planning ne double jamais une date déjà prise.",
      inputSchema: args<{ mois: string }>({
        type: "object",
        properties: { mois: { type: "string", description: "Le mois visé, 'AAAA-MM' (ex. '2026-10')." } },
        required: ["mois"],
      }),
    },
    async ({ mois }) => {
      const m = /^(\d{4})-(\d{2})$/.exec(mois.trim());
      if (!m) return fail("Le mois s'écrit 'AAAA-MM', par exemple '2026-10'.");
      const year = Number(m[1]);
      const month = Number(m[2]);
      if (month < 1 || month > 12) return fail("Mois invalide.");

      const posts = await listPosts();
      const taken = new Set(posts.map((p) => p.scheduledFor));
      const slots = publishingSlots(year, month);
      const free = slots.filter((s) => !taken.has(s));
      const used = slots.filter((s) => taken.has(s));

      return text(
        [
          `${monthLabel(year, month)} — ${slots.length} créneaux, ${free.length} libre(s).`,
          "",
          "LIBRES :",
          ...(free.length ? free.map((s) => `- ${s}`) : ["(aucun)"]),
          "",
          "DÉJÀ PRIS :",
          ...(used.length ? used.map((s) => `- ${s}`) : ["(aucun)"]),
        ].join("\n"),
      );
    },
  );

  /* ----------------------------------------------------------- Écriture */

  server.registerTool(
    "contenu_enregistrer_post",
    {
      title: "Créer ou modifier un post",
      description:
        "Écrit un post du planning. Sans `id`, crée ; avec `id`, remplace le contenu du post. TOUS les champs fournis sont écrits tels quels — pour ne toucher qu'un champ, relire d'abord le post avec contenu_post et renvoyer le reste à l'identique.",
      inputSchema: args<{
        id?: string;
        jour: string;
        type_id: string;
        statut?: ContentStatus;
        phrase: string;
        note_visuel?: string;
        legende?: string;
        format?: PostMediaFormat;
        slides?: ContentSlide[];
        storyboard?: ContentStoryboardShot[];
        permalien?: string;
        notes?: string;
      }>({
        type: "object",
        properties: {
          id: { type: "string", description: "Post existant à modifier. Omis = création." },
          jour: { type: "string", description: "Date de publication prévue, 'AAAA-MM-JJ'." },
          type_id: { type: "string", description: "Le type de post (P1…P6)." },
          statut: { type: "string", enum: STATUS_ENUM, default: "a_faire" },
          phrase: { type: "string", description: "La phrase qui va sur le visuel. En carrousel, c'est la slide 1." },
          note_visuel: { type: "string", description: "Surtitre, taille de corps, consigne de mise en page." },
          legende: { type: "string", description: `La légende Instagram, ${CAPTION_MAX} signes au maximum.` },
          format: {
            type: "string",
            enum: FORMAT_ENUM,
            description: "Format réel. Omis = hérité (des slides → carrousel, sinon le format du type).",
          },
          slides: {
            type: "array",
            items: SLIDE_ITEM,
            description: "Le découpage d'un carrousel. La slide 1 porte la phrase ci-dessus.",
          },
          storyboard: {
            type: "array",
            items: SHOT_ITEM,
            description: "Le découpage d'une animation. Uniquement avec format = animation.",
          },
          permalien: { type: "string", description: "L'URL du post une fois en ligne." },
          notes: { type: "string", description: "Ce qu'on observe après coup." },
        },
        required: ["jour", "type_id", "phrase"],
      }),
    },
    async (a) => {
      // Les `default` d'un JSON Schema sont déclaratifs : le SDK ne les
      // applique pas, c'est ici que les replis se posent.
      const caption = a.legende ?? "";
      if (caption.length > CAPTION_MAX) return fail(`La légende dépasse ${CAPTION_MAX} signes.`);
      const existing = a.id ? await getPost(a.id) : null;
      if (a.id && !existing) return fail("Post introuvable.");

      return result(
        await store.upsertPost({
          id: a.id,
          scheduledFor: a.jour,
          typeId: a.type_id.toUpperCase(),
          status: a.statut ?? "a_faire",
          headline: a.phrase,
          visualNote: a.note_visuel ?? "",
          caption,
          slides: a.slides?.length ? a.slides : null,
          format: a.format ?? null,
          storyboard: a.storyboard?.length ? a.storyboard : null,
          permalink: a.permalien ?? "",
          notes: a.notes ?? "",
          // Les visuels ne se pilotent pas depuis ici : ils s'ajoutent avec
          // contenu_attacher_visuels, et un enregistrement ne doit jamais les
          // effacer par omission.
          visualUrls: existing?.visualUrls ?? [],
        }),
        a.id ? "Post enregistré." : "Post créé.",
      );
    },
  );

  server.registerTool(
    "contenu_statut_post",
    {
      title: "Changer le statut d'un post",
      description:
        "Le geste courant du planning. Passer à « publie » horodate la publication ; en sortir efface cet horodatage.",
      inputSchema: args<{ id: string; statut: ContentStatus }>({
        type: "object",
        properties: { id: { type: "string" }, statut: { type: "string", enum: STATUS_ENUM } },
        required: ["id", "statut"],
      }),
    },
    async ({ id, statut }) => result(await store.setPostStatus(id, statut), `Statut : ${statusLabel(statut)}.`),
  );

  server.registerTool(
    "contenu_supprimer_post",
    {
      title: "Supprimer un post",
      description: "Retire définitivement un post du planning. Préférer le statut « abandonne » pour garder la trace.",
      inputSchema: args<{ id: string }>({
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      }),
    },
    async ({ id }) => result(await store.deletePost(id), "Post supprimé."),
  );

  server.registerTool(
    "contenu_dupliquer_post",
    {
      title: "Dupliquer un post",
      description:
        "Repart d'un post qui a bien marché : même contenu, nouvelle date, statut « à faire », sans son permalien ni ses observations.",
      inputSchema: args<{ id: string; jour: string }>({
        type: "object",
        properties: { id: { type: "string" }, jour: { type: "string", description: "La nouvelle date, 'AAAA-MM-JJ'." } },
        required: ["id", "jour"],
      }),
    },
    async ({ id, jour }) => result(await store.duplicatePost(id, jour), "Post dupliqué."),
  );

  server.registerTool(
    "contenu_generer_mois",
    {
      title: "Générer le mois suivant",
      description:
        "Crée les lignes vides du mois qui suit le dernier post planifié, aux cadences lues en base, sur les lundis / mercredis / vendredis. N'écrase jamais une date occupée.",
      inputSchema: args<Record<string, never>>({ type: "object", properties: {} }),
    },
    async () => {
      const r = await store.generateNextMonth();
      if (!r.ok) return fail(r.error);
      return text(`${r.created} post(s) créé(s) pour ${r.month}.`);
    },
  );

  server.registerTool(
    "contenu_attacher_visuels",
    {
      title: "Attacher des visuels à un post",
      description:
        "Ajoute des visuels EN FIN de liste (l'ordre fait foi : le premier visuel est la slide 1). Les URLs doivent être publiquement accessibles — en pratique, celles du stockage Forneria. Les vidéos (.mp4, .mov) sont acceptées : seule dans un post elle en fait une animation, mêlée à des images elle devient un élément du carrousel.",
      inputSchema: args<{ id: string; urls: string[] }>({
        type: "object",
        properties: {
          id: { type: "string" },
          urls: {
            type: "array",
            items: { type: "string" },
            description: "Les URLs publiques des visuels, dans l'ordre de publication.",
          },
        },
        required: ["id", "urls"],
      }),
    },
    async ({ id, urls }) => result(await store.appendVisuals(id, urls), `${urls.length} visuel(s) attaché(s).`),
  );

  /* ------------------------------------------------------ Claude Design */

  server.registerTool(
    "contenu_brief_planche",
    {
      title: "Le brief de la planche d'un post",
      description:
        "Tout ce qu'il faut pour produire le visuel du post dans Claude Design : la consigne d'édition, l'anatomie de la planche du type, le texte exact, et les invariants de design (format, typographie, palette, signature). Un canvas Claude Design n'est pas appelable par une API : c'est à toi de composer la planche à partir de ce brief, puis de rattacher l'export avec contenu_attacher_visuels.",
      inputSchema: args<{ id: string }>({
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      }),
    },
    async ({ id }) => {
      const post = await getPost(id);
      if (!post) return fail("Post introuvable.");
      const [types, guidelines] = await Promise.all([listPostTypes(), listGuidelines()]);
      const type = types.find((t) => t.id === post.typeId);
      if (!type) return fail("Type de post introuvable.");

      const format = resolveFormat(post, type);
      const parts: string[] = [];

      if (format === "animation") {
        // Une animation n'a pas de planche à éditer : la doctrine des six types
        // décrit des visuels fixes. On donne le cadre, pas une anatomie fausse.
        parts.push(
          `Compose l'animation du post ${type.id} · ${type.label}.`,
          "",
          `Fond : ${type.background} ${type.backgroundHex}`,
          "Format : animation verticale 1080 × 1920, montée à partir du storyboard ci-dessous.",
          post.visualNote ? `Consigne : ${post.visualNote}` : "",
          "",
          "TEXTE D'OUVERTURE",
          post.headline || "(à écrire)",
        );
        if (post.storyboard?.length) {
          parts.push(
            "",
            "STORYBOARD",
            ...post.storyboard.map(
              (s) =>
                `${s.n}. ${s.plan}${s.duree ? ` [${s.duree}]` : ""}${s.texte_ecran ? ` — à l'écran : ${s.texte_ecran}` : ""}${s.son ? ` — son : ${s.son}` : ""}`,
            ),
          );
        }
        // Les animations du P2 sont justement des mockups qui bougent.
        if (showsProduct(type.structure + type.carouselStructure)) parts.push("", MOCKUP_RULES);
        if (post.caption) {
          parts.push("", "LÉGENDE — POUR CONTEXTE SEULEMENT, ELLE NE VA PAS SUR LE VISUEL", post.caption);
        }
      } else {
        parts.push(
          buildTemplateBrief(type, {
            headline: post.headline,
            visualNote: post.visualNote,
            caption: post.caption,
            slides: post.slides,
          }),
        );
      }

      const invariants = guidelineBlock("invariant", guidelines);
      if (invariants) parts.push("", "---", "", "INVARIANTS DE DESIGN (ils ne se négocient pas)", "", invariants);
      const red = guidelineBlock("regle_rouge", guidelines);
      if (red) parts.push("", "---", "", "RÈGLES ROUGES", "", red);
      if (type.templateUrl) parts.push("", "---", "", `Planche de référence : ${type.templateUrl}`);

      return text(parts.filter((l) => l !== "").join("\n"));
    },
  );

  /* -------------------------------------------------------- Publication */

  server.registerTool(
    "contenu_programmer_publication",
    {
      title: "Programmer la publication Instagram",
      description:
        "Met le post dans la file d'envoi pour le jour et l'heure donnés (heure de Paris). Il partira sur LES DEUX réseaux de Forneria : la Page Facebook et le compte Instagram — sauf un carrousel qui porte une vidéo, que la Page ne sait pas monter : celui-là part sur Instagram seul, et la réponse le dit. Le post doit être « Prêt », avoir sa légende et ses visuels — sinon la programmation est refusée en disant ce qui manque. Instagram ne programme pas nativement : c'est Forneria qui tient l'horloge, à cinq minutes près.",
      inputSchema: args<{ id: string; jour?: string; heure?: string }>({
        type: "object",
        properties: {
          id: { type: "string" },
          jour: { type: "string", description: "'AAAA-MM-JJ'. Omis = la date prévue du post." },
          heure: { type: "string", default: DEFAULT_PUBLISH_TIME, description: "Heure de Paris, '14:30' ou '14h30'." },
        },
        required: ["id"],
      }),
    },
    async ({ id, jour, heure }) => {
      const post = await getPost(id);
      if (!post) return fail("Post introuvable.");
      const day = jour || post.scheduledFor;
      const time = heure || DEFAULT_PUBLISH_TIME;
      const when = parisInstant(day, time);
      if (!when) return fail("Heure illisible — attendu '14:30' ou '14h30'.");
      const scheduled = await store.schedulePublish(id, when);
      if (!scheduled.ok) return fail(scheduled.error);
      // Dire tout de suite si la Page sera sautée : le découvrir dans l'état
      // d'envoi du lendemain, ce serait le découvrir trop tard pour changer
      // les visuels.
      const type = (await listPostTypes()).find((t) => t.id === post.typeId);
      const skip = type ? facebookSkipReason(buildMediaPayload(post, type)) : null;
      return result(scheduled, `Publication programmée le ${day} à ${time} (Paris).${skip ? ` ${skip}` : ""}`);
    },
  );

  server.registerTool(
    "contenu_annuler_publication",
    {
      title: "Annuler une publication programmée",
      description: "Retire le post de la file. Un envoi déjà parti ne se rattrape pas.",
      inputSchema: args<{ id: string }>({
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      }),
    },
    async ({ id }) => result(await store.cancelPublish(id), "Publication annulée."),
  );

  server.registerTool(
    "contenu_etat_publication",
    {
      title: "État des publications",
      description:
        "Ce qui est en file, ce qui est parti sur chaque réseau, ce qui a échoué et pourquoi. Sans `id`, montre toute la file.",
      inputSchema: args<{ id?: string }>({ type: "object", properties: { id: { type: "string" } } }),
    },
    async ({ id }) => {
      const [posts, types] = await Promise.all([listPosts(), listPostTypes()]);
      const scope = id ? posts.filter((p) => p.id === id) : posts.filter((p) => p.publishState !== "none");
      if (id && !scope.length) return fail("Post introuvable.");
      if (!scope.length) return text("Aucune publication programmée.");

      return text(
        scope
          .map((p) => {
            const type = types.find((t) => t.id === p.typeId);
            const lines = [
              `- [${p.id}] ${p.scheduledFor} · ${p.typeId} · ${publishStateLabel(p.publishState)}`,
              `  ${p.headline || "(phrase à écrire)"}`,
            ];
            if (p.publishAt) lines.push(`  Prévu : ${p.publishAt}`);
            if (p.publishError) lines.push(`  Erreur : ${p.publishError}`);
            // « Pas encore parti » serait faux sur un album vidéo : la Page ne
            // le portera jamais, et ce n'est pas un envoi en retard.
            const fbSkip = type ? facebookSkipReason(buildMediaPayload(p, type)) : null;
            const fbState = p.fbPostId ? "publié" : fbSkip ? "non concerné (vidéo dans l'album)" : "pas encore parti";
            lines.push(`  Facebook : ${p.fbPermalink || fbState}`);
            lines.push(`  Instagram : ${p.igMediaId ? p.permalink || "publié" : "pas encore parti"}`);
            if (p.publishState === "none" && type) {
              const problem = publishGuard(p, type);
              if (problem) lines.push(`  Bloquant : ${problem}`);
            }
            return lines.join("\n");
          })
          .join("\n"),
      );
    },
  );
}

/** Les statuts, exposés pour la doc du serveur. */
export const MCP_STATUSES = CONTENT_STATUSES.map((s) => s.value);
