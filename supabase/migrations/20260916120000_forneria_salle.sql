-- Forneria — la salle : le plan de l'établissement, et les tickets qui y vivent.
--
-- Jusqu'ici « sur place » n'était qu'un mot : un mode de consommation sur la
-- commande, une capacité en couverts dans les réglages, et un numéro de table
-- tapé à la main dans le nom du client. Cette migration donne à la salle une
-- existence : des zones, des tables nommées et posées dans l'espace, du décor,
-- et surtout un TICKET OUVERT — ce qui manquait structurellement.
--
-- CE QUI MANQUAIT. La caisse sait sceller un ticket soldé d'un coup
-- (caisse/sale.ts refuse si les règlements ne soldent pas le total). Un service
-- en salle, lui, ouvre une table, ajoute des articles pendant une heure, envoie
-- en cuisine en plusieurs fois, encaisse en trois parts. C'est cette couche
-- intermédiaire que l'on pose ici. Le registre inaltérable, lui, ne bouge pas
-- d'une ligne : il reçoit UNE écriture par ticket, au moment où le solde tombe
-- à zéro, avec tous les règlements dans son champ `payments`.
--
-- L'UNITÉ DU PLAN EST LE DÉCIMÈTRE ENTIER (1 unité = 10 cm). Jamais de pixels :
-- un plan dessiné sur iPad doit se retrouver identique sur un mobile, la vue
-- s'adapte par mise à l'échelle, jamais par recalcul des positions. Jamais de
-- flottant non plus — la grille est aimantée, les entiers suffisent.
--
-- LE PRIX EST FIGÉ À LA SAISIE. room_ticket_line mémorise le libellé, le prix
-- unitaire en centimes et la catégorie fiscale au moment où le serveur tape la
-- tuile. Modifier la carte pendant le service ne change plus jamais un ticket
-- ouvert — sans quoi la clôture de la journée serait fausse.

-- ----------------------------------------------------------------------------
-- 1. Le plan : zones, tables, décor
-- ----------------------------------------------------------------------------

-- Une zone est un onglet du plan : « Salle », « Terrasse », « Étage ». Ses
-- dimensions sont celles du sol, en décimètres.
create table if not exists public.room_zone (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  name text not null default 'Salle',
  position smallint not null default 0,
  width_dm smallint not null default 100 check (width_dm between 20 and 2000),
  height_dm smallint not null default 70 check (height_dm between 20 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists room_zone_pizzeria_idx on public.room_zone (pizzeria_id, position);

-- Un groupe de tables : éphémère, le temps d'un service. Il naît quand on
-- glisse une table sur une autre, il meurt à la séparation ou à l'encaissement.
-- Il n'altère jamais le plan enregistré : les tables gardent leur place.
create table if not exists public.room_group (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Une table. `dirty` est l'état « à redresser » qui suit l'encaissement : la
-- table n'est plus occupée mais n'est pas encore libre pour autant.
-- `rot` existe pour ne pas avoir à migrer le jour où l'éditeur saura pivoter ;
-- aucune interface ne l'expose aujourd'hui.
create table if not exists public.room_table (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  zone_id uuid not null references public.room_zone(id) on delete cascade,
  name text not null,
  shape text not null default 'round' check (shape in ('round', 'square', 'rect')),
  seats smallint not null default 2 check (seats between 1 and 40),
  x smallint not null default 0,
  y smallint not null default 0,
  w smallint not null default 10 check (w between 2 and 400),
  h smallint not null default 10 check (h between 2 and 400),
  rot smallint not null default 0,
  group_id uuid references public.room_group(id) on delete set null,
  dirty boolean not null default false,
  created_at timestamptz not null default now()
);

-- Le nom est ce que le serveur crie : il doit désigner sans ambiguïté, y
-- compris entre deux zones (« 3 » en salle et « 3 » en terrasse, non).
create unique index if not exists room_table_name_idx on public.room_table (pizzeria_id, lower(name));
create index if not exists room_table_zone_idx on public.room_table (zone_id);
create index if not exists room_table_group_idx on public.room_table (group_id) where group_id is not null;

-- Le décor : ce qui se dessine mais ne se tape pas. Il donne au serveur ses
-- repères — le bar, la porte, l'escalier — pour reconnaître sa salle d'un coup.
create table if not exists public.room_fixture (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  zone_id uuid not null references public.room_zone(id) on delete cascade,
  type text not null check (type in ('mur', 'porte', 'fenetre', 'bar', 'comptoir', 'escalier', 'plante', 'wc')),
  x smallint not null default 0,
  y smallint not null default 0,
  w smallint not null default 10 check (w between 2 and 2000),
  h smallint not null default 10 check (h between 2 and 2000),
  rot smallint not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists room_fixture_zone_idx on public.room_fixture (zone_id);

-- ----------------------------------------------------------------------------
-- 2. Le ticket de salle
-- ----------------------------------------------------------------------------

-- Un ticket vise UNE table ou UN groupe, jamais rien d'autre : la vente au
-- comptoir a déjà son chemin (caisse/sale.ts) et n'occupe pas le plan.
--
-- `order_id` est le miroir dans la file de commandes : il se crée au premier
-- envoi en cuisine, pas à l'ouverture — une table ouverte sans rien de commandé
-- n'a pas à encombrer l'écran Commandes.
create table if not exists public.room_ticket (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  public_ref text not null,
  table_id uuid references public.room_table(id) on delete set null,
  group_id uuid references public.room_group(id) on delete set null,
  seats smallint not null default 2 check (seats between 1 and 60),
  status text not null default 'saisie' check (status in ('saisie', 'envoye', 'servi', 'addition', 'paye')),
  order_id uuid references public.pizza_order(id) on delete set null,
  discount_cents integer not null default 0 check (discount_cents >= 0),
  discount_reason text not null default '',
  tip_cents integer not null default 0 check (tip_cents >= 0),
  send_count smallint not null default 0,
  opened_by text not null default '',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  constraint room_ticket_ref_unique unique (pizzeria_id, public_ref),
  constraint room_ticket_target check (num_nonnulls(table_id, group_id) = 1)
);

-- Une table (ou un groupe) n'a qu'un ticket ouvert à la fois. C'est cette
-- contrainte qui fait qu'ouvrir deux fois la table 7 depuis deux iPads donne le
-- même ticket, pas deux additions concurrentes.
create unique index if not exists room_ticket_open_table_idx on public.room_ticket (table_id)
  where status <> 'paye' and table_id is not null;
create unique index if not exists room_ticket_open_group_idx on public.room_ticket (group_id)
  where status <> 'paye' and group_id is not null;
create index if not exists room_ticket_open_idx on public.room_ticket (pizzeria_id) where status <> 'paye';
create index if not exists room_ticket_order_idx on public.room_ticket (order_id) where order_id is not null;

-- Une ligne du ticket. `paid_qty` sert au partage par article : une quantité de
-- 3 peut être encaissée 2 ici et 1 là. `status` retrace le cycle de la cuisine ;
-- une ligne annulée reste, barrée, parce qu'un contrôle doit pouvoir la voir.
create table if not exists public.room_ticket_line (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.room_ticket(id) on delete cascade,
  menu_item_id uuid references public.menu_item(id) on delete set null,
  label text not null,
  size text,
  supplements jsonb not null default '[]'::jsonb,
  unit_cents integer not null,
  qty smallint not null default 1 check (qty > 0),
  paid_qty smallint not null default 0 check (paid_qty >= 0),
  vat_category text not null default 'immediat' check (vat_category in ('immediat', 'conditionne', 'alcool', 'autre')),
  seat smallint,
  note text not null default '',
  status text not null default 'saisie' check (status in ('saisie', 'envoyee', 'servie', 'annulee')),
  cancel_reason text not null default '',
  send_no smallint,
  sent_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists room_ticket_line_ticket_idx on public.room_ticket_line (ticket_id, created_at);

-- Les règlements EN ATTENTE de scellement. Ils ne sont pas au registre : le
-- registre reçoit l'agrégat, une seule fois, quand le solde tombe à zéro. Un
-- ticket à moitié payé n'est pas une vente à moitié faite.
create table if not exists public.room_ticket_payment (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.room_ticket(id) on delete cascade,
  method text not null check (method in ('cb', 'especes', 'ticket-resto', 'cheque', 'en-ligne')),
  amount_cents integer not null check (amount_cents > 0),
  part_label text not null default '',
  cash_given_cents integer not null default 0,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists room_ticket_payment_ticket_idx on public.room_ticket_payment (ticket_id, created_at);

-- ----------------------------------------------------------------------------
-- 3. RLS — l'étanchéité en base, comme pour le reste du back-office
-- ----------------------------------------------------------------------------
-- Le plan se LIT de partout où il sert à s'orienter (la salle, les réglages, le
-- carnet de réservations, l'écran Commandes qui propose une table). Il ne
-- s'ÉCRIT que depuis la salle ou les réglages : dessiner l'établissement n'est
-- pas un geste de service, c'est une configuration.
alter table public.room_zone enable row level security;
alter table public.room_group enable row level security;
alter table public.room_table enable row level security;
alter table public.room_fixture enable row level security;
alter table public.room_ticket enable row level security;
alter table public.room_ticket_line enable row level security;
alter table public.room_ticket_payment enable row level security;

drop policy if exists "room_zone_select" on public.room_zone;
create policy "room_zone_select" on public.room_zone for select
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages', 'reservations', 'commandes'));
drop policy if exists "room_zone_write" on public.room_zone;
create policy "room_zone_write" on public.room_zone for all
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'));

drop policy if exists "room_table_select" on public.room_table;
create policy "room_table_select" on public.room_table for select
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages', 'reservations', 'commandes'));
drop policy if exists "room_table_write" on public.room_table;
create policy "room_table_write" on public.room_table for all
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'));

drop policy if exists "room_fixture_select" on public.room_fixture;
create policy "room_fixture_select" on public.room_fixture for select
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages', 'reservations', 'commandes'));
drop policy if exists "room_fixture_write" on public.room_fixture;
create policy "room_fixture_write" on public.room_fixture for all
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'));

-- Le groupement, lui, EST un geste de service : c'est le serveur qui colle deux
-- tables quand huit personnes arrivent.
drop policy if exists "room_group_select" on public.room_group;
create policy "room_group_select" on public.room_group for select
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages', 'reservations', 'commandes'));
drop policy if exists "room_group_write" on public.room_group;
create policy "room_group_write" on public.room_group for all
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'));

drop policy if exists "room_ticket_select" on public.room_ticket;
create policy "room_ticket_select" on public.room_ticket for select
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'commandes', 'stats'));
drop policy if exists "room_ticket_write" on public.room_ticket;
create policy "room_ticket_write" on public.room_ticket for all
  using (public.has_pizzeria_section(pizzeria_id, 'salle'))
  with check (public.has_pizzeria_section(pizzeria_id, 'salle'));

-- Lignes et règlements n'ont pas de pizzeria_id à eux : ils suivent leur ticket.
drop policy if exists "room_ticket_line_select" on public.room_ticket_line;
create policy "room_ticket_line_select" on public.room_ticket_line for select
  using (exists (
    select 1 from public.room_ticket t
     where t.id = ticket_id and public.has_pizzeria_section(t.pizzeria_id, 'salle', 'commandes', 'stats')
  ));
drop policy if exists "room_ticket_line_write" on public.room_ticket_line;
create policy "room_ticket_line_write" on public.room_ticket_line for all
  using (exists (
    select 1 from public.room_ticket t
     where t.id = ticket_id and public.has_pizzeria_section(t.pizzeria_id, 'salle')
  ))
  with check (exists (
    select 1 from public.room_ticket t
     where t.id = ticket_id and public.has_pizzeria_section(t.pizzeria_id, 'salle')
  ));

drop policy if exists "room_ticket_payment_select" on public.room_ticket_payment;
create policy "room_ticket_payment_select" on public.room_ticket_payment for select
  using (exists (
    select 1 from public.room_ticket t
     where t.id = ticket_id and public.has_pizzeria_section(t.pizzeria_id, 'salle', 'commandes', 'stats')
  ));
drop policy if exists "room_ticket_payment_write" on public.room_ticket_payment;
create policy "room_ticket_payment_write" on public.room_ticket_payment for all
  using (exists (
    select 1 from public.room_ticket t
     where t.id = ticket_id and public.has_pizzeria_section(t.pizzeria_id, 'salle')
  ))
  with check (exists (
    select 1 from public.room_ticket t
     where t.id = ticket_id and public.has_pizzeria_section(t.pizzeria_id, 'salle')
  ));
