-- Forneria — le standard téléphonique IA, et l'horizon de commande.
--
-- Un pizzaiolo au four ne décroche pas ; la nuit et les jours de fermeture,
-- personne ne répond. Le standard répond à sa place, EN PLUS de son téléphone
-- (renvoi d'appel total ou seulement sur occupation / non-réponse) : il connaît
-- les horaires, les créneaux du four, la carte et les ruptures, prend une
-- commande ou une réservation, renseigne, ou prend un message.
--
-- Architecture : la voix (téléphonie, reconnaissance, tour de parole, synthèse)
-- est déléguée à ElevenLabs Agents, avec UN agent partagé par environnement.
-- Chaque pizzeria reçoit un numéro français Twilio importé dans ElevenLabs et
-- rattaché à cet agent. À chaque appel, ElevenLabs interroge Forneria qui rend
-- le prompt bâti sur la config DU MOMENT (rien n'est synchronisé à l'avance),
-- puis appelle nos outils (créneaux, commande, réservation, message) en
-- webhooks. Forneria reste la seule source de vérité.
--
-- phone_call est le PARENT de ses issues : une commande ou une réservation
-- prise pendant l'appel est pointée par phone_call.order_id / reservation_id
-- (même sens que room_ticket.order_id). La purge RGPD des appels ne touche
-- donc jamais une commande, et pizza_order ne connaît le standard que par sa
-- nouvelle source 'standard'.
--
-- L'horizon de commande (order_horizon_days) n'est pas propre au standard :
-- la vitrine, l'ajout au comptoir et le standard proposent les mêmes jours,
-- et le serveur refuse un créneau au-delà. 3 = « aujourd'hui + 3 jours », le
-- comportement historique codé en dur dans availability.ts.
--
-- RGPD : aucun audio n'est stocké par Forneria ; la transcription vit ici le
-- temps de la rétention (cron de purge), le numéro appelant n'est qu'indicatif
-- (en renvoi d'appel il peut être celui de la pizzeria elle-même).

-- ---------------------------------------------------------------------------
-- 1. Réglages sur pizzeria : horizon + standard
-- ---------------------------------------------------------------------------
alter table public.pizzeria
  add column if not exists order_horizon_days integer not null default 3
    check (order_horizon_days between 0 and 30),
  add column if not exists standard_enabled boolean not null default false,
  add column if not exists standard_number text,                 -- E.164 (+33…), le numéro Forneria appelé
  add column if not exists standard_provider_number_id text,     -- phone_number_id ElevenLabs
  add column if not exists standard_twilio_sid text,             -- PN… Twilio, nécessaire pour libérer
  add column if not exists standard_voice text not null default 'claire',   -- clé Forneria (voices.ts), pas l'id fournisseur
  add column if not exists standard_instructions text not null default '',
  add column if not exists standard_order_validation boolean not null default false,
  add column if not exists standard_sms_recap boolean not null default true,
  add column if not exists standard_requested_at timestamptz,
  add column if not exists standard_activated_at timestamptz,
  add column if not exists standard_disabled_at timestamptz;

comment on column public.pizzeria.order_horizon_days is
  'Jusqu''à quel jour on accepte une commande : 0 = aujourd''hui seulement, 3 = J+3 (défaut historique).';
comment on column public.pizzeria.standard_number is
  'Numéro (E.164) attribué par Forneria ; le pizzaiolo renvoie sa ligne dessus. Unique.';

create unique index if not exists pizzeria_standard_number_idx
  on public.pizzeria (standard_number) where standard_number is not null;
create unique index if not exists pizzeria_standard_provider_number_idx
  on public.pizzeria (standard_provider_number_id) where standard_provider_number_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Commandes : la source 'standard', et la validation par le pizzaiolo
-- ---------------------------------------------------------------------------
alter table public.pizza_order drop constraint if exists pizza_order_source_check;
alter table public.pizza_order add constraint pizza_order_source_check
  check (source in ('ligne', 'tel', 'salle', 'comptoir', 'standard'));

-- « Je confirme moi-même » : la commande arrive à confirmer ; l'acceptation
-- (nouvelle → en-cours) lève le drapeau et prévient le client par SMS.
alter table public.pizza_order add column if not exists to_confirm boolean not null default false;
create index if not exists pizza_order_to_confirm_idx on public.pizza_order (pizzeria_id) where to_confirm;

-- ---------------------------------------------------------------------------
-- 3. Le journal des appels
-- ---------------------------------------------------------------------------
create table if not exists public.phone_call (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  provider text not null default 'elevenlabs' check (provider in ('elevenlabs')),
  provider_call_id text not null,                 -- conversation_id ElevenLabs
  provider_call_sid text,                         -- CallSid Twilio
  direction text not null default 'entrant' check (direction in ('entrant', 'sortant')),
  caller_number text,                             -- indicatif seulement : jamais fiable en renvoi d'appel
  called_number text,
  status text not null default 'en_cours' check (status in ('en_cours', 'terminee', 'echec')),
  outcome text check (outcome in ('commande', 'reservation', 'renseignement', 'message', 'abandon', 'echec')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_s integer,
  ended_reason text,
  summary text,
  transcript jsonb,                               -- [{ role: 'agent'|'user', text, t }]
  events jsonb not null default '[]'::jsonb,      -- outils appelés pendant l'appel : { name, ok, code?, at }
  cost_credits integer,
  cost_eur numeric(8,4),
  order_id uuid references public.pizza_order(id) on delete set null,
  reservation_id uuid references public.reservation(id) on delete set null,
  callback_requested boolean not null default false,
  callback_note text not null default '',
  callback_done_at timestamptz,
  customer_name text not null default '',
  customer_phone text not null default '',        -- le numéro dicté et répété pendant l'appel
  seen_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists phone_call_provider_idx on public.phone_call (provider, provider_call_id);
create index if not exists phone_call_pizzeria_idx on public.phone_call (pizzeria_id, started_at desc);
create index if not exists phone_call_unseen_idx on public.phone_call (pizzeria_id) where seen_at is null;
create index if not exists phone_call_order_idx on public.phone_call (order_id) where order_id is not null;
create index if not exists phone_call_reservation_idx on public.phone_call (reservation_id) where reservation_id is not null;

alter table public.phone_call enable row level security;

-- Lecture et « vu » / « rappel fait » pour qui tient la section standard ;
-- insertion et suppression réservées au service role (webhooks, purge).
drop policy if exists "phone_call_select" on public.phone_call;
create policy "phone_call_select" on public.phone_call for select
  using (public.has_pizzeria_section(pizzeria_id, 'standard'));
drop policy if exists "phone_call_update" on public.phone_call;
create policy "phone_call_update" on public.phone_call for update
  using (public.has_pizzeria_section(pizzeria_id, 'standard'))
  with check (public.has_pizzeria_section(pizzeria_id, 'standard'));

-- ---------------------------------------------------------------------------
-- 4. La section « standard » écrit ses réglages (consignes, voix, validation)
--    sur pizzeria et coupe des articles en rupture : les deux policies de
--    20260915120000_forneria_collaborateurs.sql sont recréées avec elle.
-- ---------------------------------------------------------------------------
drop policy if exists "pizzeria_update" on public.pizzeria;
create policy "pizzeria_update" on public.pizzeria for update
  using (
    owner_id = auth.uid() or (select public.is_platform_admin())
    or public.has_pizzeria_section(id, 'reglages', 'pages', 'commandes', 'standard')
  )
  with check (
    owner_id = auth.uid() or (select public.is_platform_admin())
    or public.has_pizzeria_section(id, 'reglages', 'pages', 'commandes', 'standard')
  );

drop policy if exists "menu_write" on public.menu_item;
create policy "menu_write" on public.menu_item for all
  using (public.has_pizzeria_section(pizzeria_id, 'menu', 'standard'))
  with check (public.has_pizzeria_section(pizzeria_id, 'menu', 'standard'));

-- ---------------------------------------------------------------------------
-- 5. Journal des coûts : minutes d'appel, location du numéro, SMS
-- ---------------------------------------------------------------------------
alter table public.platform_cost drop constraint if exists platform_cost_provider_check;
alter table public.platform_cost add constraint platform_cost_provider_check
  check (provider in ('merci-facteur', 'openai-image', 'openai-text', 'serpapi', 'anthropic', 'elevenlabs', 'twilio'));

alter table public.platform_cost drop constraint if exists platform_cost_kind_check;
alter table public.platform_cost add constraint platform_cost_kind_check
  check (kind in (
    'letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
    'menu-import', 'google-photos', 'content-assist', 'lead-enrich', 'blog-cover',
    'menu-item-3d', 'phone-call', 'phone-number', 'sms'
  ));
