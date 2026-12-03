-- Forneria — placer les réservations sur le plan de salle.
--
-- Jusqu'ici la réservation raisonnait en COUVERTS : une jauge par créneau
-- (pizzeria.reservation.seats) et rien d'autre. Or une salle ne se remplit pas
-- au couvert près : trois tables de deux et trois réservations d'une personne,
-- et il ne reste plus une table alors que la jauge annonce encore trois places.
-- Cette migration donne à la réservation ce qu'il lui manquait : des TABLES.
--
--  · Une zone ou une table peut être retirée de la réservation en ligne sans
--    quitter le plan (la terrasse en hiver, la table du bar).
--  · Les tables qu'on peut coller se déclarent en LISTES ORDONNÉES
--    (room_combo) : une grande tablée occupe une suite CONTIGUË de la liste —
--    2+3 ou 3+4, jamais 2+4 sans la 3 — et l'ordre des listes dit laquelle on
--    essaie d'abord.
--  · L'affectation (reservation_table) porte une contrainte d'EXCLUSION : deux
--    réservations qui se chevauchent ne peuvent pas tenir la même table, même
--    quand deux clients réservent la dernière au même instant. C'est la base
--    qui tranche, pas une relecture optimiste.
--
-- Le placement lui-même (quelle table pour qui, quand déplacer une réservation
-- pour en caser une plus grande, quand figer le plan avant le service) vit en
-- TypeScript, dans salle/seating.ts : c'est le même code qui dessine la grille
-- de créneaux dans le navigateur et qui tranche sur le serveur.

create extension if not exists btree_gist with schema extensions;

-- ----------------------------------------------------------------------------
-- 1. Ce qui s'ouvre et se ferme à la réservation
-- ----------------------------------------------------------------------------

-- Une zone fermée reste dessinée et servie ; elle n'est plus PROPOSÉE.
alter table public.room_zone add column if not exists bookable boolean not null default true;

-- ----------------------------------------------------------------------------
-- 2. Les tables groupables
-- ----------------------------------------------------------------------------

-- Une liste ordonnée de tables qu'on peut coller, dans une zone. `position`
-- est la préférence entre listes : la première est essayée d'abord. Rien à
-- voir avec room_group, qui est le collage ÉPHÉMÈRE d'un service.
create table if not exists public.room_combo (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  zone_id uuid not null references public.room_zone(id) on delete cascade,
  name text not null default '',
  position smallint not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists room_combo_pizzeria_idx on public.room_combo (pizzeria_id, position);

-- Une table appartient à au plus une liste ; `combo_pos` est son rang dedans.
-- `bookable` à faux la garde au plan sans jamais la proposer en ligne.
alter table public.room_table
  add column if not exists bookable boolean not null default true,
  add column if not exists combo_id uuid references public.room_combo(id) on delete set null,
  add column if not exists combo_pos smallint not null default 0;

create index if not exists room_table_combo_idx on public.room_table (combo_id, combo_pos) where combo_id is not null;

-- ----------------------------------------------------------------------------
-- 3. La réservation : l'espace souhaité, le placement à la main
-- ----------------------------------------------------------------------------

-- `zone_id` est le souhait du client (null = peu importe). `pinned` dit que le
-- pizzaiolo a placé lui-même : le système ne déplace plus cette réservation.
alter table public.reservation
  add column if not exists zone_id uuid references public.room_zone(id) on delete set null,
  add column if not exists pinned boolean not null default false;

-- ----------------------------------------------------------------------------
-- 4. L'affectation
-- ----------------------------------------------------------------------------

-- date, mins et dur sont RECOPIÉS de la réservation par apply_seating, jamais
-- fournis par un client : ils ne servent qu'à la contrainte d'exclusion, qui
-- dit en base ce que le code dit ailleurs — deux réservations se gênent quand
-- |a − b| < durée, soit deux intervalles [mins, mins + dur) qui se chevauchent.
-- Changer la durée dans les réglages ne réécrit pas les lignes existantes :
-- le solveur, lui, lit toujours la durée courante ; le filet en base garde
-- l'ancienne jusqu'au prochain placement. Assumé, et sans conséquence visible.
create table if not exists public.reservation_table (
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  table_id uuid not null references public.room_table(id) on delete cascade,
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  date text not null,
  mins integer not null,
  dur integer not null check (dur > 0),
  primary key (reservation_id, table_id),
  constraint reservation_table_no_overlap
    exclude using gist (table_id with =, date with =, int4range(mins, mins + dur) with &&)
);

create index if not exists reservation_table_day_idx on public.reservation_table (pizzeria_id, date);
create index if not exists reservation_table_table_idx on public.reservation_table (table_id);

-- ----------------------------------------------------------------------------
-- 5. RLS
-- ----------------------------------------------------------------------------

alter table public.room_combo enable row level security;
alter table public.reservation_table enable row level security;

drop policy if exists "room_combo_select" on public.room_combo;
create policy "room_combo_select" on public.room_combo for select
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages', 'reservations', 'commandes'));
drop policy if exists "room_combo_write" on public.room_combo;
create policy "room_combo_write" on public.room_combo for all
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'salle', 'reglages'));

-- L'affectation se lit partout où l'on regarde la salle ; elle ne s'écrit que
-- depuis le carnet. La vitrine, anonyme, passe par le service role.
drop policy if exists "reservation_table_select" on public.reservation_table;
create policy "reservation_table_select" on public.reservation_table for select
  using (public.has_pizzeria_section(pizzeria_id, 'reservations', 'salle', 'commandes', 'stats'));
drop policy if exists "reservation_table_write" on public.reservation_table;
create policy "reservation_table_write" on public.reservation_table for all
  using (public.has_pizzeria_section(pizzeria_id, 'reservations'))
  with check (public.has_pizzeria_section(pizzeria_id, 'reservations'));

-- Le poste de salle lit le carnet du jour : « la 4 est réservée à 20 h ».
drop policy if exists "resa_select_owner" on public.reservation;
create policy "resa_select_owner" on public.reservation for select
  using (public.has_pizzeria_section(pizzeria_id, 'reservations', 'salle', 'stats', 'clients'));

-- ----------------------------------------------------------------------------
-- 6. Écrire un placement d'un seul tenant
-- ----------------------------------------------------------------------------

-- p_assign = [{"id": "<reservation>", "tables": ["<table>", ...]}, ...]
-- Les réservations listées sont d'abord vidées, puis reposées : un placement
-- qui déplace trois tablées pour en caser une quatrième s'écrit ou ne s'écrit
-- pas — jamais à moitié. Une violation de reservation_table_no_overlap (23P01)
-- annule tout et signifie « quelqu'un vient de prendre cette table ».
-- SECURITY INVOKER : la RLS du compte s'applique ; le service role passe.
create or replace function public.apply_seating(p_pizzeria uuid, p_dur integer, p_assign jsonb)
returns void language plpgsql set search_path = public as $$
begin
  delete from reservation_table rt
   where rt.pizzeria_id = p_pizzeria
     and rt.reservation_id in (select (e->>'id')::uuid from jsonb_array_elements(p_assign) e);
  insert into reservation_table (reservation_id, table_id, pizzeria_id, date, mins, dur)
  select r.id, t.id, r.pizzeria_id, r.date, r.mins, p_dur
    from jsonb_array_elements(p_assign) e
    join reservation r on r.id = (e->>'id')::uuid and r.pizzeria_id = p_pizzeria
    join jsonb_array_elements_text(e->'tables') as tid(v) on true
    join room_table t on t.id = tid.v::uuid and t.pizzeria_id = p_pizzeria;
end;
$$;

revoke execute on function public.apply_seating(uuid, integer, jsonb) from public, anon;
grant execute on function public.apply_seating(uuid, integer, jsonb) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. Temps réel
-- ----------------------------------------------------------------------------

-- Le poste de salle est déjà abonné ; une réservation prise en ligne pendant
-- le service doit s'y voir sans recharger. La RLS de lecture s'applique.
alter publication supabase_realtime add table public.reservation;
alter publication supabase_realtime add table public.reservation_table;
