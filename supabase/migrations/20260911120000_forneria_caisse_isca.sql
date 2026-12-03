-- Forneria — le socle fiscal de la caisse : un registre INALTÉRABLE.
--
-- Forneria enregistre déjà des règlements (pizza_order.payment_status /
-- paid_at). Or la loi appelle « système de caisse » tout système informatisé
-- qui mémorise et enregistre extra-comptablement des règlements reçus en
-- contrepartie de ventes (art. 286-I-3° bis du CGI). Le jour où l'on encaisse
-- au comptoir, il n'y a plus de doute possible. Cette migration pose donc ce
-- que la loi exige — les quatre conditions dites ISCA :
--
--   Inaltérabilité : une écriture ne se modifie ni ne s'efface, jamais. Une
--     correction est une NOUVELLE écriture qui annule la précédente et la
--     désigne. Des triggers refusent tout UPDATE et tout DELETE, y compris au
--     service role : c'est justement ce qui rend la promesse crédible.
--   Sécurisation : chaque écriture est chaînée à la précédente par un SHA-256
--     (hash_prev → hash). Retirer, réécrire ou intercaler une ligne casse la
--     chaîne, et la rupture se voit à la vérification.
--   Conservation : numérotation continue et sans trou, allouée sous verrou
--     dans cash_register, plus des clôtures périodiques (jour, mois, année).
--   Archivage : cash_archive scelle une période par l'empreinte du fichier
--     déposé, avec sa plage d'écritures et sa date.
--
-- Le partage du travail entre l'applicatif et la base mérite d'être dit, car
-- il n'est pas arbitraire. La représentation canonique du CONTENU métier est
-- produite en TypeScript (caisse/chain.ts, couvert par des tests) ; les
-- valeurs que seule la base peut allouer sans course — le rang dans la chaîne,
-- le numéro de ticket, le grand total perpétuel, l'instant — sont préfixées
-- ici, sous verrou de ligne, et le hash couvre l'ensemble. La chaîne
-- canonique complète est stockée telle quelle (payload_canon) : un contrôle
-- fiscal peut rejouer le hash sans dépendre de la version du code de l'époque.
--
-- Les montants sont en CENTIMES ENTIERS (bigint), jamais en numeric flottant —
-- une caisse ne s'autorise pas un demi-centime d'écart. Les taux de TVA sont
-- en points de base (1000 = 10 %, 550 = 5,5 %, 2000 = 20 %), entiers eux aussi.
--
-- Enfin les clés étrangères sont en `on delete restrict`, à rebours du reste du
-- schéma : supprimer une pizzeria n'a pas à emporter six ans de registre. La
-- suppression doit d'abord passer par l'archivage — et de toute façon le
-- trigger d'inaltérabilité refuserait la cascade.

/* ------------------------------------------- 1. cash_register : les compteurs */

-- L'état courant de la caisse d'une pizzeria — la seule table mutable du lot.
-- Elle porte les compteurs et le dernier maillon de chaque chaîne ; c'est la
-- ligne que l'on verrouille pour sérialiser les écritures concurrentes.
create table public.cash_register (
  pizzeria_id uuid primary key references public.pizzeria(id) on delete restrict,
  -- Une chaîne par registre : les écritures, le journal, les clôtures.
  entry_seq bigint not null default 0,
  entry_last_hash text,
  event_seq bigint not null default 0,
  event_last_hash text,
  closure_seq bigint not null default 0,
  closure_last_hash text,
  -- Numérotation des documents remis au client, distincte du rang de chaîne :
  -- toute écriture n'imprime pas un ticket (un mouvement de fond de caisse,
  -- demain, n'en est pas un).
  ticket_seq bigint not null default 0,
  -- Grand total perpétuel : cumul signé des écritures, une annulation le réduit.
  grand_total_cents bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger cash_register_updated_at before update on public.cash_register
  for each row execute function update_updated_at_column();

/* ------------------------------------------------ 2. cash_entry : le registre */

create table public.cash_entry (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete restrict,
  -- Rang dans la chaîne : continu, sans trou, unique par pizzeria.
  seq bigint not null,
  -- Numéro du document client. Null si l'écriture n'imprime pas de ticket.
  ticket_number bigint,
  type text not null check (type in ('vente', 'annulation', 'remboursement')),
  -- Une correction DÉSIGNE ce qu'elle corrige, elle ne l'écrase pas.
  cancels_entry_id uuid references public.cash_entry(id) on delete restrict,
  order_id uuid references public.pizza_order(id) on delete restrict,
  -- Le mode de consommation pilote le taux de TVA : il est figé ici.
  mode text check (mode in ('emporter', 'livraison', 'salle')),
  -- TTC signé : négatif pour une annulation ou un remboursement.
  total_cents bigint not null,
  -- Ventilation par taux : [{ rate_bp, base_cents, vat_cents }].
  vat_lines jsonb not null default '[]'::jsonb,
  -- Règlements : [{ method, amount_cents }] — plusieurs par ticket.
  payments jsonb not null default '[]'::jsonb,
  -- Le détail vendu, figé au moment de l'encaissement : la carte peut changer
  -- ensuite, le ticket, lui, ne bouge plus.
  items jsonb not null default '[]'::jsonb,
  operator text not null default '',
  software_version text not null,
  -- Grand total perpétuel APRÈS cette écriture.
  grand_total_cents bigint not null,
  -- La chaîne canonique effectivement hachée, rejouable telle quelle.
  payload_canon text not null,
  hash_prev text,
  hash text not null,
  created_at timestamptz not null default now(),
  constraint cash_entry_seq_unique unique (pizzeria_id, seq),
  constraint cash_entry_ticket_unique unique (pizzeria_id, ticket_number)
);

create index cash_entry_pizzeria_created_idx on public.cash_entry (pizzeria_id, created_at);
create index cash_entry_order_idx on public.cash_entry (order_id);

/* ------------------------------------------- 3. cash_event : le journal */

-- Le journal des événements : tout ce qui touche à la caisse sans être une
-- vente. C'est lui que l'administration lit pour savoir si des prix ont bougé,
-- des lignes disparu, des duplicatas circulé.
create table public.cash_event (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete restrict,
  seq bigint not null,
  type text not null check (type in (
    'caisse.ouverture', 'caisse.fermeture',
    'operateur.connexion', 'operateur.deconnexion',
    'prix.modification', 'tva.modification',
    'ligne.annulation', 'ticket.annulation', 'remise.accordee',
    'duplicata.impression', 'tiroir.ouverture',
    'logiciel.version', 'cloture.generation', 'archive.creation'
  )),
  detail jsonb not null default '{}'::jsonb,
  operator text not null default '',
  software_version text not null,
  payload_canon text not null,
  hash_prev text,
  hash text not null,
  created_at timestamptz not null default now(),
  constraint cash_event_seq_unique unique (pizzeria_id, seq)
);

create index cash_event_pizzeria_created_idx on public.cash_event (pizzeria_id, created_at);

/* ---------------------------------------------- 4. cash_closure : les clôtures */

-- La clôture journalière est obligatoire ; le mois et l'année s'y empilent.
-- `label` porte la période sous forme lisible et sert de garde-fou : une
-- journée ne se clôture qu'une fois.
create table public.cash_closure (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete restrict,
  seq bigint not null,
  kind text not null check (kind in ('jour', 'mois', 'annee')),
  label text not null,                              -- '2026-09-08' · '2026-09' · '2026'
  period_start timestamptz not null,
  period_end timestamptz not null,
  entry_seq_from bigint,
  entry_seq_to bigint,
  ticket_count integer not null default 0,
  total_cents bigint not null default 0,
  vat_lines jsonb not null default '[]'::jsonb,     -- [{ rate_bp, base_cents, vat_cents }]
  payment_lines jsonb not null default '[]'::jsonb, -- [{ method, amount_cents }]
  grand_total_cents bigint not null,
  payload_canon text not null,
  hash_prev text,
  hash text not null,
  created_at timestamptz not null default now(),
  constraint cash_closure_seq_unique unique (pizzeria_id, seq),
  constraint cash_closure_period_unique unique (pizzeria_id, kind, label)
);

/* ----------------------------------------------- 5. cash_archive : les archives */

-- L'archive ne se chaîne pas : elle est scellée par l'empreinte du fichier
-- qu'elle décrit, et ce fichier contient déjà les hash de la période.
create table public.cash_archive (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete restrict,
  label text not null,                              -- exercice, ex. '2026'
  period_start timestamptz not null,
  period_end timestamptz not null,
  entry_seq_from bigint,
  entry_seq_to bigint,
  storage_path text not null,                       -- Supabase Storage
  content_sha256 text not null,
  byte_size bigint not null,
  software_version text not null,
  created_at timestamptz not null default now(),
  constraint cash_archive_label_unique unique (pizzeria_id, label)
);

/* --------------------------------------------- 6. L'inaltérabilité, en dur */

-- Aucune exception : ni l'application, ni le service role, ni une console
-- d'administration ne modifient une écriture passée. La seule façon de revenir
-- sur un encaissement est d'en écrire l'annulation.
create or replace function public.cash_immutable()
returns trigger language plpgsql as $$
begin
  raise exception
    'Registre de caisse inaltérable : % refusé sur %. Une correction s''écrit, elle ne s''efface pas.',
    tg_op, tg_table_name
    using errcode = 'restrict_violation';
  return null;
end;
$$;

create trigger cash_entry_immutable before update or delete on public.cash_entry
  for each row execute function public.cash_immutable();
create trigger cash_event_immutable before update or delete on public.cash_event
  for each row execute function public.cash_immutable();
create trigger cash_closure_immutable before update or delete on public.cash_closure
  for each row execute function public.cash_immutable();
create trigger cash_archive_immutable before update or delete on public.cash_archive
  for each row execute function public.cash_immutable();

/* ------------------------------------------------------------- 7. RLS */

alter table public.cash_register enable row level security;
alter table public.cash_entry enable row level security;
alter table public.cash_event enable row level security;
alter table public.cash_closure enable row level security;
alter table public.cash_archive enable row level security;

-- Le propriétaire LIT son registre (son journal de caisse, ses Z, ses archives).
-- Personne ne l'écrit depuis le client : les écritures passent par les fonctions
-- d'ajout appelées par le serveur avec le service role.
create policy "cash_register_select_owner" on public.cash_register for select
  using (owns_pizzeria(pizzeria_id));
create policy "cash_entry_select_owner" on public.cash_entry for select
  using (owns_pizzeria(pizzeria_id));
create policy "cash_event_select_owner" on public.cash_event for select
  using (owns_pizzeria(pizzeria_id));
create policy "cash_closure_select_owner" on public.cash_closure for select
  using (owns_pizzeria(pizzeria_id));
create policy "cash_archive_select_owner" on public.cash_archive for select
  using (owns_pizzeria(pizzeria_id));

/* -------------------------------------- 8. Les fonctions d'ajout (sous verrou) */

-- Une écriture s'ajoute par ici, et seulement par ici. La fonction verrouille la
-- ligne cash_register de la pizzeria, alloue le rang et le numéro de ticket,
-- reporte le grand total, préfixe la canonique reçue par ces valeurs — que
-- l'applicatif ne peut pas connaître d'avance sans course — puis chaîne le tout.
create or replace function public.cash_append_entry(
  p_pizzeria uuid,
  p_type text,
  p_total_cents bigint,
  p_canon text,
  p_software_version text,
  p_order uuid default null,
  p_cancels uuid default null,
  p_mode text default null,
  p_vat_lines jsonb default '[]'::jsonb,
  p_payments jsonb default '[]'::jsonb,
  p_items jsonb default '[]'::jsonb,
  p_operator text default '',
  p_ticket boolean default true
)
returns public.cash_entry
language plpgsql
as $$
declare
  r public.cash_register;
  v_now timestamptz := now();
  v_seq bigint;
  v_ticket bigint;
  v_gt bigint;
  v_canon text;
  v_hash text;
  out_row public.cash_entry;
begin
  insert into public.cash_register (pizzeria_id) values (p_pizzeria)
    on conflict (pizzeria_id) do nothing;
  select * into r from public.cash_register where pizzeria_id = p_pizzeria for update;

  v_seq := r.entry_seq + 1;
  v_ticket := case when p_ticket then r.ticket_seq + 1 else null end;
  v_gt := r.grand_total_cents + p_total_cents;

  -- Rang · ticket · grand total · instant · contenu métier. L'ordre et les
  -- séparateurs sont figés : c'est le contrat que rejoue la vérification.
  v_canon := v_seq::text || '|' || coalesce(v_ticket::text, '') || '|' || v_gt::text
          || '|' || to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          || '|' || p_canon;
  v_hash := encode(sha256(convert_to(coalesce(r.entry_last_hash, '') || v_canon, 'UTF8')), 'hex');

  insert into public.cash_entry (
    pizzeria_id, seq, ticket_number, type, cancels_entry_id, order_id, mode,
    total_cents, vat_lines, payments, items, operator, software_version,
    grand_total_cents, payload_canon, hash_prev, hash, created_at
  ) values (
    p_pizzeria, v_seq, v_ticket, p_type, p_cancels, p_order, p_mode,
    p_total_cents, p_vat_lines, p_payments, p_items, p_operator, p_software_version,
    v_gt, v_canon, r.entry_last_hash, v_hash, v_now
  ) returning * into out_row;

  update public.cash_register set
    entry_seq = v_seq,
    entry_last_hash = v_hash,
    ticket_seq = coalesce(v_ticket, r.ticket_seq),
    grand_total_cents = v_gt
  where pizzeria_id = p_pizzeria;

  return out_row;
end;
$$;

-- Le journal suit la même mécanique, sans ticket ni montant.
create or replace function public.cash_append_event(
  p_pizzeria uuid,
  p_type text,
  p_canon text,
  p_software_version text,
  p_detail jsonb default '{}'::jsonb,
  p_operator text default ''
)
returns public.cash_event
language plpgsql
as $$
declare
  r public.cash_register;
  v_now timestamptz := now();
  v_seq bigint;
  v_canon text;
  v_hash text;
  out_row public.cash_event;
begin
  insert into public.cash_register (pizzeria_id) values (p_pizzeria)
    on conflict (pizzeria_id) do nothing;
  select * into r from public.cash_register where pizzeria_id = p_pizzeria for update;

  v_seq := r.event_seq + 1;
  v_canon := v_seq::text
          || '|' || to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          || '|' || p_canon;
  v_hash := encode(sha256(convert_to(coalesce(r.event_last_hash, '') || v_canon, 'UTF8')), 'hex');

  insert into public.cash_event (
    pizzeria_id, seq, type, detail, operator, software_version,
    payload_canon, hash_prev, hash, created_at
  ) values (
    p_pizzeria, v_seq, p_type, p_detail, p_operator, p_software_version,
    v_canon, r.event_last_hash, v_hash, v_now
  ) returning * into out_row;

  update public.cash_register set event_seq = v_seq, event_last_hash = v_hash
  where pizzeria_id = p_pizzeria;

  return out_row;
end;
$$;

-- La clôture fige une période. Elle lit le grand total du moment sans le
-- modifier : un Z ne vend rien.
create or replace function public.cash_append_closure(
  p_pizzeria uuid,
  p_kind text,
  p_label text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_canon text,
  p_software_version text,
  p_entry_seq_from bigint default null,
  p_entry_seq_to bigint default null,
  p_ticket_count integer default 0,
  p_total_cents bigint default 0,
  p_vat_lines jsonb default '[]'::jsonb,
  p_payment_lines jsonb default '[]'::jsonb
)
returns public.cash_closure
language plpgsql
as $$
declare
  r public.cash_register;
  v_now timestamptz := now();
  v_seq bigint;
  v_canon text;
  v_hash text;
  out_row public.cash_closure;
begin
  insert into public.cash_register (pizzeria_id) values (p_pizzeria)
    on conflict (pizzeria_id) do nothing;
  select * into r from public.cash_register where pizzeria_id = p_pizzeria for update;

  v_seq := r.closure_seq + 1;
  v_canon := v_seq::text || '|' || r.grand_total_cents::text
          || '|' || to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          || '|' || p_canon;
  v_hash := encode(sha256(convert_to(coalesce(r.closure_last_hash, '') || v_canon, 'UTF8')), 'hex');

  insert into public.cash_closure (
    pizzeria_id, seq, kind, label, period_start, period_end,
    entry_seq_from, entry_seq_to, ticket_count, total_cents,
    vat_lines, payment_lines, grand_total_cents,
    payload_canon, hash_prev, hash, created_at
  ) values (
    p_pizzeria, v_seq, p_kind, p_label, p_period_start, p_period_end,
    p_entry_seq_from, p_entry_seq_to, p_ticket_count, p_total_cents,
    p_vat_lines, p_payment_lines, r.grand_total_cents,
    v_canon, r.closure_last_hash, v_hash, v_now
  ) returning * into out_row;

  update public.cash_register set closure_seq = v_seq, closure_last_hash = v_hash
  where pizzeria_id = p_pizzeria;

  return out_row;
end;
$$;

-- Le registre ne s'écrit que depuis le serveur. La RLS le dirait déjà (aucune
-- policy d'insertion) ; on l'écrit noir sur blanc.
revoke execute on function public.cash_append_entry(uuid, text, bigint, text, text, uuid, uuid, text, jsonb, jsonb, jsonb, text, boolean) from anon, authenticated;
revoke execute on function public.cash_append_event(uuid, text, text, text, jsonb, text) from anon, authenticated;
revoke execute on function public.cash_append_closure(uuid, text, text, timestamptz, timestamptz, text, text, bigint, bigint, integer, bigint, jsonb, jsonb) from anon, authenticated;
