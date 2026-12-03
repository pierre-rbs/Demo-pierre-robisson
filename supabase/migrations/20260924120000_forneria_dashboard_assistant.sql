-- Forneria — l'assistant du tableau de bord.
--
-- Le pizzaiolo lui parle comme à quelqu'un qui connaît l'outil : il explique
-- où cliquer, et surtout il le fait à sa place. Mais rien ne change sans son
-- accord : chaque modification est d'abord PRÉPARÉE (une ligne assistant_action
-- « pending », affichée en carte Valider / Annuler), puis exécutée seulement au
-- clic, par les server actions existantes — les mêmes gardes, le même RLS.
--
-- Trois tables, écrites uniquement par le service role (la route de chat et les
-- server actions de validation) ; le pizzaiolo lit ses propres lignes, l'admin
-- plateforme lit tout (suivi des conversations, coûts, avis négatifs).

-- ---------------------------------------------------------------------------
-- 1. La conversation : un fil par compte et par pizzeria
-- ---------------------------------------------------------------------------
create table if not exists public.assistant_conversation (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  model text not null,
  -- Le bloc « pizzeria » du prompt (nom, rôle, sections…), figé à la création :
  -- rejoué à l'identique à chaque tour, il garde le cache du modèle.
  tenant_block text not null,
  created_at timestamptz not null default now(),
  last_turn_at timestamptz not null default now()
);

create index if not exists assistant_conversation_user_idx
  on public.assistant_conversation (user_id, pizzeria_id, last_turn_at desc);
create index if not exists assistant_conversation_pizzeria_idx
  on public.assistant_conversation (pizzeria_id, last_turn_at desc);

-- ---------------------------------------------------------------------------
-- 2. Le tour : un message du pizzaiolo et tout ce qu'il a déclenché
-- ---------------------------------------------------------------------------
create table if not exists public.assistant_turn (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.assistant_conversation(id) on delete cascade,
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Numéro du tour dans la conversation. L'unicité sert de verrou : deux onglets
  -- qui envoient en même temps ne peuvent pas entrelacer leurs échanges.
  seq integer not null,
  status text not null default 'streaming'
    check (status in ('streaming', 'done', 'interrupted', 'refused', 'error')),
  user_text text not null default '',
  page text not null default '',
  photos jsonb not null default '[]'::jsonb,     -- [{ n, url }] : « Photo n » dans la conversation
  -- Les messages API ajoutés pendant ce tour, dans l'ordre (le message du
  -- pizzaiolo avec son <contexte>, les réponses du modèle, les résultats
  -- d'outils). Rejoués tels quels aux tours suivants, jamais réécrits.
  messages jsonb not null default '[]'::jsonb,
  -- Ce que le panneau affiche de la réponse : [{ type: 'text', text }
  -- | { type: 'card', actionId } | { type: 'nav', href, label }].
  display jsonb not null default '[]'::jsonb,
  usage jsonb,
  cost_eur numeric(8,4),
  feedback smallint check (feedback in (-1, 1)),
  -- Tour d'un admin plateforme : hors budget de la pizzeria.
  by_admin boolean not null default false,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (conversation_id, seq)
);

create index if not exists assistant_turn_pizzeria_idx
  on public.assistant_turn (pizzeria_id, created_at desc);
create index if not exists assistant_turn_feedback_idx
  on public.assistant_turn (created_at desc) where feedback = -1;

-- ---------------------------------------------------------------------------
-- 3. L'action préparée : ce qu'une carte Valider / Annuler fera
-- ---------------------------------------------------------------------------
create table if not exists public.assistant_action (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.assistant_conversation(id) on delete cascade,
  turn_id uuid not null references public.assistant_turn(id) on delete cascade,
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tool_use_id text not null,
  kind text not null,
  -- Ce que l'action touche (« menu:<id> », « config:schedule »…) : une nouvelle
  -- proposition sur la même cible remplace l'ancienne encore en attente.
  target_key text not null,
  payload jsonb not null,
  -- L'état relu à la préparation : comparé à l'état du moment au clic, pour
  -- refuser d'écraser ce qui a changé entre-temps.
  before jsonb,
  preview jsonb not null,
  status text not null default 'pending'
    check (status in ('pending', 'executing', 'done', 'failed', 'cancelled', 'expired', 'superseded')),
  result jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  decided_at timestamptz
);

create unique index if not exists assistant_action_pending_target_idx
  on public.assistant_action (conversation_id, target_key) where status = 'pending';
create index if not exists assistant_action_turn_idx on public.assistant_action (turn_id);
create index if not exists assistant_action_pizzeria_idx on public.assistant_action (pizzeria_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Accès : chacun lit ses propres lignes, l'admin plateforme lit tout.
--    is_pizzeria_member seul exclurait les propriétaires (absents de
--    pizzeria_member) : les deux prédicats, comme partout ailleurs.
-- ---------------------------------------------------------------------------
alter table public.assistant_conversation enable row level security;
alter table public.assistant_turn enable row level security;
alter table public.assistant_action enable row level security;

drop policy if exists "assistant_conversation_select" on public.assistant_conversation;
create policy "assistant_conversation_select" on public.assistant_conversation for select
  using (
    (user_id = auth.uid() and (public.is_pizzeria_owner(pizzeria_id) or public.is_pizzeria_member(pizzeria_id)))
    or (select public.is_platform_admin())
  );

drop policy if exists "assistant_turn_select" on public.assistant_turn;
create policy "assistant_turn_select" on public.assistant_turn for select
  using (
    (user_id = auth.uid() and (public.is_pizzeria_owner(pizzeria_id) or public.is_pizzeria_member(pizzeria_id)))
    or (select public.is_platform_admin())
  );

drop policy if exists "assistant_action_select" on public.assistant_action;
create policy "assistant_action_select" on public.assistant_action for select
  using (
    (user_id = auth.uid() and (public.is_pizzeria_owner(pizzeria_id) or public.is_pizzeria_member(pizzeria_id)))
    or (select public.is_platform_admin())
  );

grant select on public.assistant_conversation, public.assistant_turn, public.assistant_action to authenticated;
grant all on public.assistant_conversation, public.assistant_turn, public.assistant_action to service_role;

-- ---------------------------------------------------------------------------
-- 5. Journal des coûts : les tours de l'assistant
-- ---------------------------------------------------------------------------
alter table public.platform_cost drop constraint if exists platform_cost_kind_check;
alter table public.platform_cost add constraint platform_cost_kind_check
  check (kind in (
    'letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
    'menu-import', 'google-photos', 'content-assist', 'lead-enrich', 'blog-cover',
    'menu-item-3d', 'phone-call', 'phone-number', 'sms',
    'forum-embedding', 'forum-summary', 'forum-answer', 'forum-moderation',
    'dashboard-assistant'
  ));
