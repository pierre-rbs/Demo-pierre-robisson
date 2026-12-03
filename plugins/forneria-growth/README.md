# forneria-growth

Le plugin Claude du travail de contenu de Forneria. Ces skills remplacent des tâches que je faisais à la main en réexpliquant chaque fois le même contexte.

| Skill | Ce qu'elle fait |
|---|---|
| `post-social` | Un ou plusieurs posts Instagram/Facebook à la doctrine du compte : un lot d'angles proposé, arbitré, puis les posts posés en base. Le visuel et la programmation restent au dashboard. |
| `blog-post` | Un article du blog Forneria, à la voix plateforme, qui passe les sept critères SEO de l'éditeur. |

Les skills de prospection (repérage des comptes, séquence de messages, réponses aux prospects) tournent sur le même principe. Elles restent privées parce qu'elles portent des données de prospects.

**Le plugin ne réimplémente rien.** Tout ce qu'il pilote existe déjà dans Forneria : la doctrine éditoriale, la publication Meta, l'éditeur de blog. Il orchestre ces briques par le serveur MCP de la plateforme (`/api/mcp`, voir [`docs/mcp-forneria.md`](../../docs/mcp-forneria.md)).

## Le jeton MCP

Le serveur MCP est gardé par un jeton statique unique (`MCP_TOKEN` côté serveur). Ce jeton n'est jamais écrit dans un fichier versionné. Côté client, il vient de l'environnement (`FORNERIA_MCP_TOKEN`), lu par le `.mcp.json` à la racine du dépôt.

Pour vérifier que le serveur répond :

```bash
curl -s -X POST https://forneria.fr/api/mcp \
  -H "Authorization: Bearer $FORNERIA_MCP_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Sans l'en-tête, la même requête doit renvoyer `401`.

## Structure

```
plugins/forneria-growth/
├── .claude-plugin/plugin.json
├── references/   ← le corpus partagé : voix, design, argumentaire, blog, types de posts, outils MCP
├── gabarits/     ← les planches visuelles, hors ligne : une référence, pas un outil
└── skills/
    ├── post-social/SKILL.md
    └── blog-post/SKILL.md
```
