import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerBlogTools } from "@/lib/forneria/mcp/blog-tools";
import { registerContentTools } from "@/lib/forneria/mcp/content-tools";
import { registerProspectionTools } from "@/lib/forneria/mcp/prospection-tools";
import { registerSiteTools } from "@/lib/forneria/mcp/site-tools";
import { verifyMcpToken } from "@/lib/forneria/mcp/auth";

/**
 * Forneria — le serveur MCP de l'admin plateforme.
 *
 * Quatre espaces y sont ouverts, et c'est la même porte :
 *
 * — « Contenu » : Claude Desktop lit la doctrine, voit les trous du planning,
 *   écrit les posts, compose les briefs de planche et met les publications en
 *   file.
 * — « Prospection » : le vivier de 6 000 pizzeries (chercher, poser les liens,
 *   passer au pipeline, écarter), le passage social qui précède un DM, et le
 *   kanban avec son journal.
 * — « Blog » : les articles de forneria.fr/blog, le canal SEO d'acquisition.
 *   Le corps s'écrit dans le sous-ensemble de HTML que l'éditeur du dashboard
 *   sait relire, et les images sont réhébergées dans le stockage Forneria —
 *   une image venue d'ailleurs casserait le rendu de la couverture.
 * — « Sites » : créer le site démo d'une carte prospect, puis en régler tout —
 *   réglages, textes des pages, photos, thème sur-mesure, carte, équipe. Un
 *   site client ne s'écrit qu'avec une confirmation explicite.
 *
 * Les écritures passent par les mêmes noyaux que le dashboard —
 * content-store.ts, prospection-store.ts, blog-store.ts et site-store.ts : une seule
 * implémentation des invariants, deux portes d'entrée.
 *
 * Auth : un jeton statique en en-tête (MCP_TOKEN), vérifié en temps constant.
 * Côté Claude Desktop, le bridge `mcp-remote` porte cet en-tête ; l'UI des
 * connecteurs ne sait pas encore le faire elle-même.
 *
 * Les tables content_*, prospect, prospect_contact, prospect_lead, blog_post,
 * blog_post_attachment et blog_guideline n'ont AUCUNE policy RLS : sans ce
 * gate, la route écrirait sans filet. Ne jamais la laisser en
 * `required: false`.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = createMcpHandler(
  (server) => {
    registerContentTools(server);
    registerProspectionTools(server);
    registerBlogTools(server);
    registerSiteTools(server);
  },
  {
    serverInfo: { name: "forneria", version: "1.7.0" },
    instructions:
      "Forneria — l'atelier de l'admin plateforme. Quatre espaces, quatre familles d'outils.\n\n" +
      "CONTENU (contenu_*) : le planning éditorial Instagram du compte @forneria. " +
      "Commence toujours par contenu_doctrine : les six types de posts et les règles rouges " +
      "y sont la référence, et rien ne doit être écrit contre elles. Le planning se pose sur " +
      "les lundis, mercredis et vendredis ; contenu_creneaux_libres dit lesquels sont encore " +
      "libres. Les visuels se produisent dans Claude Design à partir de contenu_brief_planche, " +
      "puis se rattachent avec contenu_attacher_visuels.\n\n" +
      "PROSPECTION (prospection_*) : démarcher des pizzerias partenaires. La Base est le vivier " +
      "de ~6 000 fiches extraites ; le kanban est la liste de travail, quelques dizaines de cartes. " +
      "Une session commence par prospection_taches (ce qui est en retard) puis prospection_facettes " +
      "(où reste-t-il du travail dans le vivier). L'ordre du démarchage est : repérer les liens " +
      "(prospection_liens_lead) → passage social, s'abonner et aimer la dernière publication " +
      "(prospection_social_a_faire puis prospection_social_fait) → la séquence de DM Instagram " +
      "(prospection_dm_a_faire dit ce qui est dû aujourd'hui : relances, premiers DM, maisons à " +
      "commenter ; chaque message se rédige avec prospection_dm_brouillon, part du navigateur, puis " +
      "se marque avec prospection_dm_fait ; une réponse se consigne avec prospection_dm_reponse) → " +
      "le second message, écrit par la tâche des réponses (skill forneria-dm-reponses, toutes les " +
      "heures : prospection_dm_brouillon de type « reponse », dont le seul but est qu'ils acceptent " +
      "de recevoir leur site, annoncé avec son jour — ou la main passée à Pierre avec a_pierre) → " +
      "puis Pierre : le lien de leur site, au jour annoncé, et l'installation. " +
      "Après chaque échange, consigner avec prospection_journal ET poser la tâche suivante : une " +
      "carte sans tâche en cours est une carte qu'on oublie.\n\n" +
      "BLOG (blog_*) : les articles de forneria.fr/blog, le canal SEO qui amène des pizzaiolos. " +
      "Commence par blog_doctrine : à qui l'on parle, la forme d'un article, les sept critères SEO " +
      "et — surtout — le vocabulaire HTML autorisé y sont la référence. Le corps s'écrit dans un " +
      "sous-ensemble strict de HTML, celui que l'éditeur du dashboard sait relire ; ce qui en sort " +
      "est REFUSÉ, parce qu'un tableau y serait aplati et une image en data-URL purement effacée, " +
      "en silence, à la première réouverture. Les images ne viennent jamais d'ailleurs : " +
      "blog_importer_image télécharge, vérifie et réhéberge, puis rend l'URL à poser en couverture " +
      "ou dans le corps. Pour enrichir : un TABLEAU d'abord quand ce sont des chiffres (c'est du " +
      "texte, Google l'indexe), blog_graphique quand c'est la forme qui parle — une progression, un " +
      "écart, une répartition — et blog_schema pour tout le reste, un flux ou un comparatif que tu " +
      "dessines toi-même en SVG. L'ordre de travail : blog_doctrine → blog_articles (voir ce qui existe et " +
      "à quoi se lier) → blog_enregistrer_article (il crée en brouillon) → blog_importer_image pour " +
      "la couverture → blog_article pour relire l'analyse SEO → blog_statut_article pour publier ou " +
      "programmer. Le maillage compte : au moins deux articles liés, et un article publié que " +
      "personne ne cite mérite qu'on retourne l'ajouter ailleurs.\n\n" +
      "SITES (site_*) : les vitrines des pizzerias. site_creer monte le site démo d'une carte " +
      "prospect (le bouton « Créer le site démo ») ; il naît avec la carte et l'équipe de démo, " +
      "à remplacer. L'ordre de travail : site_lire (tout ce qui se règle, sous les noms attendus) " +
      "→ site_modifier (identité, horaires, commandes, couleurs, logo, photos, textes des pages — " +
      "fusionnés avec l'existant) → site_carte_remplacer puis site_article_enregistrer pour les " +
      "retouches → site_equipe → site_theme pour le sur-mesure (tokens, sections, police, CSS). " +
      "Rien d'inventé : une carte, un horaire, un membre d'équipe ou un avis se RELÈVENT sur les " +
      "sources du pizzaiolo (son site, sa carte, sa fiche Google, son Instagram) ; ce qu'on ne " +
      "trouve pas reste au défaut, et une photo ne s'attribue qu'au plat qu'elle montre à coup sûr. " +
      "Le sur-mesure HABILLE les données du site sans jamais les remplacer : rien d'écrit en dur " +
      "dans le thème (photo, texte, couleur, police) que le pizzaiolo règle dans son dashboard — " +
      "tout réglage de Mes pages doit continuer d'agir sur la vitrine. " +
      "Les images sont réhébergées d'office. Un site CLIENT (pas une démo) ne s'écrit qu'avec " +
      "confirmer_site_client : ses clients le voient tel quel.\n\n" +
      "Trois choses ne passent PAS par ce serveur, à dire plutôt qu'à contourner : la recherche " +
      "assistée de liens (elle appelle un modèle et se paie — cherche toi-même, puis pose le lien), " +
      "tout ce qui supprime ou envoie un courrier, qui se fait à la main dans le dashboard, et la " +
      "suppression d'un article de blog — dépublie-le avec blog_statut_article, ça suffit presque " +
      "toujours, et un article indexé qui disparaît laisse un 404 derrière lui.\n\n" +
      "Un seul outil de tout ce serveur se paie : blog_generer_couverture. Tous les autres sont " +
      "gratuits — ils lisent et ils enregistrent, ils n'appellent aucun modèle.\n\n" +
      "Ton : jamais de mépris pour le métier ou la clientèle d'un pizzaiolo. On valorise ce qu'il " +
      "fait déjà, Forneria vient en plus, pas en remplacement.",
  },
);

const authed = withMcpAuth(handler, verifyMcpToken, { required: true });

export { authed as GET, authed as POST, authed as DELETE };
