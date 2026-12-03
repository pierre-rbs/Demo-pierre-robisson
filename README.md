# Pierre Robisson — Senior Product Manager freelance, plateforme Medusa

> Comme demandé dans l'annonce, ce README remplace le CV et la lettre de motivation. Il présente **Forneria**, le SaaS que je construis et que j'exploite en production, puis mon parcours et la façon dont j'aborderais la mission.
>
> Le dépôt contient le code de Forneria tel qu'il tourne en production sans l'historique Git.

**En bref**

- Depuis 2023, je suis CPTO avec une triple casquette : tech, produit et business. J'ai construit plusieurs SaaS de A à Z.
- J'ai aussi été CTO de **Humasana**, une marketplace parisienne de produits de parapharmacie, en Python/Django.
- Je pense le produit et j'écris les specs. Les agents IA écrivent le code, puis je vérifie le résultat par l'usage et par la donnée.
- Je suis basé à Magalas (Hérault), disponible de janvier à juin 2027. Présence à Wasquehal : **une à deux fois par mois**.
- Contact : **p.robisson@studio-pr.fr** · **0669274226** · **[LinkedIn](https://www.linkedin.com/in/pierre-robisson)** · **[studio-pr.fr](https://studio-pr.fr)**

## Pourquoi cette mission me parle

Votre objectif est qu'une migration de site se réduise à un thème et un plan de redirections. Forneria repose sur ce principe, à plus petite échelle : un seul backend pour tous les sites, et chaque site se résume à une configuration et un thème. Le travail qui vous attend sur 20 marques B2B, je l'ai déjà mené pour des restaurants indépendants, avec les mêmes contraintes : un socle commun, des identités propres à chaque site et le SEO de chacun. Et l'e-commerce, je l'ai pratiqué de l'intérieur comme CTO de Humasana.

## Humasana : CTO d'une marketplace e-commerce

Humasana est une startup parisienne qui opère une marketplace de produits de parapharmacie. J'en ai été le CTO de juillet 2024 à août 2025, sur une stack Python/Django.

Ce qui recoupe directement votre mission :

- **Le catalogue venait de plusieurs mains.** Les fiches produits étaient saisies dans un back-office, soit par nos équipes, soit par les vendeurs eux-mêmes. C'est le rôle que tiendra votre PIM : une seule source pour les fiches, alimentée par plusieurs acteurs.
- **Les commandes partaient chez les marques.** Humasana n'avait pas de stock. Chaque vendeur tenait le sien à jour dans l'espace que nous lui avions construit, et les marques expédiaient directement. Le parcours d'une commande traversait donc plusieurs acteurs, ce que votre OMS aura à orchestrer.
- **Plusieurs pays.** Le site se construisait en français, allemand, espagnol et italien.
- **Le volume.** Environ 30 000 € de commandes par mois passaient par la plateforme, Humasana se rémunérant à la commission.

## Forneria, ce que j'ai construit

[forneria.fr](https://forneria.fr) donne à chaque restaurant indépendant son site : carte, commande et paiement en ligne, réservation de table, pages éditoriales. Le restaurateur pilote tout depuis son back-office. J'ai tout porté seul : produit, design, code écrit par des agents, mise en production, vente.

### Un socle commun, une identité par site

| Ce que demande la mission | Ce qui existe dans Forneria |
| --- | --- |
| Une plateforme unique pour tous les sites | Vitrine multi-tenant : un backend commun, chaque site servi par son slug ou son domaine personnalisé, isolation des données par RLS Postgres |
| Un design system et un thème par marque | 5 univers (pizzeria, burger, tacos, asiatique, cuisine saine) qui changent couleurs, typographie, vocabulaire et contenus par défaut. Au-dessus, un **thème sur-mesure** en JSON à trois leviers : tokens CSS, variantes de sections tirées d'un registre fermé, CSS limité au site |
| Ne rien casser en migrant | Invariant de conception : un thème vide rend la vitrine identique à l'octet près. Un thème habille les données du site sans jamais les remplacer, donc le restaurateur garde la main sur ses textes, photos et couleurs |
| Un CMS utilisable sans développeur | Le restaurateur modifie seul ses pages, sa carte, ses photos et ses horaires |
| SEO | `sitemap.xml` et `robots.txt` générés pour chaque site, blog d'acquisition SEO |
| Paiement (PSP) | Stancer en mode plateforme (onboarding de chaque restaurant), SumUp au comptoir, facturation des abonnements |
| Tracking et données | PostHog (événements produit, plus un entrepôt qui synchronise les tables Supabase), statistiques dans le back-office |
| Intégrations | Imprimantes de cuisine (Epson, CloudPRNT), SumUp, Twilio, ElevenLabs, Meta |

### L'IA dans le produit, et comment je la vérifie

- **Un standard téléphonique IA** prend commandes et réservations 24h/24. La voix vient d'ElevenLabs et les numéros de Twilio. Forneria reste la source de vérité : l'agent passe par des outils exposés en webhooks, qui appliquent les mêmes règles de commande que le site.
- **Un assistant dans le back-office** dispose d'une trentaine d'outils et agit directement sur le compte du restaurateur : modifier la carte, les horaires, les pages.
- **L'import de carte** fonctionne à partir d'une simple photo ou d'un PDF.

### Les agents au quotidien : MCP et skills

- Forneria expose son propre **serveur MCP** avec trois espaces : le planning de contenus Instagram, la prospection (un vivier d'environ 6 000 pizzerias et son kanban) et le blog SEO. Le serveur fournit le contexte et enregistre les résultats, Claude fait le travail. Un seul outil appelle un modèle payant, et sa description le dit. Les données de prospection et les skills associées ne sont pas dans ce dépôt.
- Un **plugin Claude** fait tourner l'acquisition : articles de blog SEO et posts sociaux, présents dans ce dépôt, plus des skills de prospection que je garde privées parce qu'elles portent des données de prospects.
- Une skill **« thème sur-mesure »** étudie l'identité graphique d'un restaurant (fiche Google, Instagram, site existant). Elle monte son thème sur une copie locale, je valide sur pièces, puis le thème passe en production. C'est, en petit, le circuit « un thème par marque » de votre plateforme.

### Qualité et rigueur

- Plus de 1 600 tests automatisés (Vitest), plus TypeScript, ESLint et des hooks Git avant chaque commit.
- 130 migrations de schéma versionnées.
- Les décisions sont écrites dans le dépôt. Chaque commit explique le *pourquoi*, et la documentation est versionnée avec le code qu'elle décrit. Par exemple, le dossier de conformité de la caisse rattache l'attestation à une version précise du logiciel.
- Stack : Next.js 15, TypeScript, Supabase (Postgres), Vercel, BullMQ/Redis, PostHog, Claude et OpenAI, ElevenLabs, Twilio, Stancer.

### Où regarder dans le code

| Sujet | Où |
| --- | --- |
| Thème par site et ses trois leviers | [`src/lib/forneria/site-theme.ts`](src/lib/forneria/site-theme.ts) |
| Les cinq univers sur un socle commun | [`src/lib/forneria/cuisines.ts`](src/lib/forneria/cuisines.ts) |
| Vitrine multi-tenant, SEO par site | [`src/app/(storefront)/[slug]/`](src/app/%28storefront%29/%5Bslug%5D/), [`src/lib/forneria/domain-resolve.ts`](src/lib/forneria/domain-resolve.ts) |
| Règles de commande communes à la vitrine et au téléphone | [`src/lib/forneria/intake/`](src/lib/forneria/intake/) |
| Standard téléphonique IA | [`src/lib/forneria/standard/`](src/lib/forneria/standard/), [`docs/standard-telephonique.md`](docs/standard-telephonique.md) |
| Assistant du back-office et ses outils | [`src/lib/forneria/assistant/`](src/lib/forneria/assistant/) |
| Coût de chaque appel à un modèle | [`src/lib/forneria/api-pricing.ts`](src/lib/forneria/api-pricing.ts) |
| Serveur MCP | [`src/app/api/mcp/`](src/app/api/mcp/), [`docs/mcp-forneria.md`](docs/mcp-forneria.md) |
| Skills Claude | [`plugins/forneria-growth/`](plugins/forneria-growth/), [`.claude/skills/theme-sur-mesure/`](.claude/skills/theme-sur-mesure/) |
| Caisse et conformité, documentées avec le code | [`src/lib/forneria/caisse/`](src/lib/forneria/caisse/), [`docs/conformite-caisse/`](docs/conformite-caisse/) |
| Schéma et RLS | [`supabase/migrations/`](supabase/migrations/) |

### Lancer le projet en local

```bash
npm install
npm run db:start      # Supabase local (ports décalés 54331+)
npm run db:reset      # applique les migrations et les vitrines de démo
npm run dev           # http://localhost:3100
npm test              # Vitest
```

La vitrine de démo est sur http://localhost:3100/bella-napoli. Les variables d'environnement sont décrites dans [`.env.example`](.env.example).

## Mes autres produits

- **[Qworo](https://www.qworo.fr)**, mon produit le plus utilisé en production, dont je suis co-fondateur et CTO : jobboard, ATS et sourcing IA pour le recrutement juridique. L'IA transforme un CV ou un profil LinkedIn en profil structuré, la recherche de candidats se filtre par barreau et par domaine de droit, et les rappels de disponibilité partent automatiquement. Autour, un ATS complet (offres, candidatures, kanban de recrutement), un module RH pour les cabinets, un CRM avec séquences d'e-mails, la facturation Stripe, une extension Chrome de matching LinkedIn et un serveur MCP avec OAuth.
- **[Limmo](https://www.limmo-gestion.fr)**, la gestion locative pour les propriétaires bailleurs, de 1 à 10 biens : baux et signature électronique, états des lieux sur téléphone, loyers et rapprochement bancaire, révision automatique de l'IRL. L'IA y est intégrée partout : elle analyse les photos des états des lieux, importe les baux, rédige les annonces et répond aux questions de droit et de fiscalité à partir des seules sources officielles. Chaque action de l'IA passe par un registre journalisé et annulable, accessible depuis le chat et en MCP. Chaque bailleur peut aussi publier son site, sur un sous-domaine ou sur son propre domaine.
- **[Pour qui voter en 2027](https://pour-qui-voter-2027.fr)**, un comparateur des candidats à l'élection présidentielle, pour aider chacun à prendre sa décision. Il est conçu pour être le plus neutre possible et s'en tient aux faits. Aucune donnée n'est stockée.

## Ma façon de travailler

- **Le résultat d'abord.** Je priorise chaque fonctionnalité selon ce qu'elle rapporte, et je sais dire non.
- **Des specs que l'agent peut exécuter**, avec leurs critères d'acceptation. Je ne relis pas le code ligne à ligne : je vérifie ce qu'il fait, dans l'interface et dans la base.
- **La donnée pour trancher.** Je suis à l'aise en SQL et avec les tableaux de bord, et je compare avant et après sur des cas réels.
- **Des décisions écrites et versionnées**, pour qu'un autre puisse reprendre le travail sans moi.

## Parcours

- **Qworo**, co-fondateur et CTO depuis août 2025 : plateforme de recrutement pour cabinets d'avocats, avec parsing de CV, enrichissement IA et prospection LinkedIn automatisée. En production. <https://www.qworo.fr>
- **Missions freelance** : pour Neurotopia, une plateforme complète de formation en ligne, avec cours en vidéo, questionnaires, suivi de la progression et espace communautaire. Pour un industriel de la construction bois, des tableaux de bord branchés sur sa GPAO, puis un serveur MCP et des skills métier pour analyser une affaire, auditer le portefeuille de devis et relancer les impayés.
- **Humasana**, CTO de juillet 2024 à août 2025 : marketplace de parapharmacie, détaillée plus haut.
- **Nutravalia**, directeur des opérations de novembre 2020 à mai 2023 (compléments alimentaires et shampoings) : responsable des ventes B2B aux pharmacies, par téléphone, et management de trois équipes : commerciale (10 personnes), back-office et SAV (4 à 5 personnes) et tech.
- **Airbus Defence and Space**, software engineer de mars 2018 à novembre 2020, dont Product Owner d'une équipe de 7 personnes en Scrum de janvier à août 2019.

## Comment j'aborderais les premières semaines

Ce sont des hypothèses de départ, à confronter au terrain.

1. **Inventorier les 20+ sites dans Snowflake** : trafic, chiffre d'affaires, URLs indexées. On en tire l'ordre de migration, de la plus forte valeur au plus faible risque.
2. **Écrire la définition d'un site migré** : un thème, un plan de redirections et une checklist vérifiable. Elle couvre les 301 testées sur l'export Search Console, la parité catalogue et prix réconciliée dans Snowflake, les Core Web Vitals et le WCAG 2.2 AA. C'est ce contrat qui fait d'une migration autre chose qu'un projet.
3. **Fixer d'abord les contrats d'API du PIM et de l'OMS**, parce qu'ils bloquent tout le reste. Choisir le CMS headless sur une note build-vs-buy courte.
4. **Tenir un journal de décisions dès le premier jour.** Le point hebdomadaire porte sur ce qui a bougé dans les métriques, pas sur le nombre de tickets.
5. **Partir de votre serveur MCP du PIM** pour outiller l'équipe avec des skills partagées, comme je le fais sur Forneria.

## Contrat : via l'ESN Astute

Je candidate en direct, comme le demande l'annonce. La mission serait contractualisée via l'ESN [Astute](https://astute.fr). Mon contact chez eux est Ronan Eudier : ronan.eudier@astute.fr, 06 95 65 33 94.
