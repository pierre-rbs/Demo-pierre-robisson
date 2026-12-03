-- Forneria — journal des coûts d'acquisition de la plateforme.
-- Chaque appel externe payant (courrier Merci Facteur, image OpenAI, import de
-- carte gpt-5-mini, photos Google SerpAPI) écrit UNE ligne append-only au
-- moment de l'appel : les tables métier (menu_item_ai_image…) sont des upserts
-- écrasés à chaque régénération et ne permettent pas de compter a posteriori.
-- prospect_id est dénormalisé à l'écriture (résolu depuis pizzeria_id) pour que
-- l'historique survive à la suppression d'une démo (FK set null). Montants en
-- EUR, convertis depuis l'USD à taux fixe (api-pricing.ts). Les lignes sans
-- prospect NI pizzeria sont les frais plateforme mutualisés (bibliothèques
-- boissons/suppléments). Resend est hors périmètre (coût quasi nul).
-- Source unique d'agrégation : ne JAMAIS sommer prospect_letter.send_price_*
-- (copie d'affichage) sous peine de double compte.

create table public.platform_cost (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  provider text not null check (provider in ('merci-facteur', 'openai-image', 'openai-text', 'serpapi')),
  kind text not null check (kind in ('letter', 'menu-item-image', 'platform-drink', 'platform-supplement', 'menu-import', 'google-photos')),
  pizzeria_id uuid references public.pizzeria(id) on delete set null,
  prospect_id uuid references public.prospect(id) on delete set null,
  -- numeric(8,4) : les coûts token se comptent en fractions de centime.
  amount_eur numeric(8,4) not null,
  -- Trace brute : usage tokens, réf d'envoi, ht/ttc, nb de recherches, sandbox, backfill…
  detail jsonb
);

create index platform_cost_prospect_idx on public.platform_cost (prospect_id);
create index platform_cost_pizzeria_idx on public.platform_cost (pizzeria_id);

-- Comme les autres tables CRM : RLS activé sans policy — service role
-- uniquement, derrière le gate isPlatformAdmin.
alter table public.platform_cost enable row level security;

-- Prix facturé par Merci Facteur (réponse sendCourrier) — copie d'AFFICHAGE
-- pour la section Courriers du drawer ; l'agrégation lit platform_cost.
alter table public.prospect_letter
  add column send_price_ht numeric(6,2),
  add column send_price_ttc numeric(6,2);
