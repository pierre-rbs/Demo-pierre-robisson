-- Forneria — l'assistant de rédaction des posts et le visuel finalisé.
-- Préparer un post demandait d'écrire la phrase et la légende dans deux champs
-- nus, alors que la doctrine qui les gouverne (copy_rules du type, exemples,
-- guidance, invariants, règles rouges) vit déjà en base à un onglet de
-- distance : l'assistant la relit à la place de l'auteur, au moment d'écrire.

-- La planche a déménagé du premier artifact vers le canvas de design courant.
update public.content_post_type
   set template_url = 'https://claude.ai/design/p/2e795f58-a966-45fc-ad33-87a93170b521?file=Instagram+Templates.dc.html';

-- Le visuel finalisé, tel qu'il partira sur Instagram. URL publique du bucket
-- pizzeria-media : l'upload part du navigateur (policy media_auth_insert),
-- comme partout ailleurs dans le dashboard.
alter table public.content_post add column visual_url text;

-- L'assistant est un appel externe payant de plus : il entre dans le journal
-- des coûts comme les autres. Anthropic devient un SECOND fournisseur d'IA à
-- côté d'OpenAI — les deux check constraints s'élargissent, en miroir exact
-- des unions TypeScript de platform-cost.ts.
alter table public.platform_cost
  drop constraint platform_cost_provider_check,
  add constraint platform_cost_provider_check
    check (provider in ('merci-facteur', 'openai-image', 'openai-text', 'serpapi', 'anthropic'));

alter table public.platform_cost
  drop constraint platform_cost_kind_check,
  add constraint platform_cost_kind_check
    check (kind in ('letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
                    'menu-import', 'google-photos', 'content-assist'));
