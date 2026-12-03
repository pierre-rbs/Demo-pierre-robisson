-- Forneria — l'envoi comme unité de préparation d'une table.
--
-- Une table ne commande pas en une fois. Les boissons partent, puis les plats,
-- puis les desserts : trois envois, trois moments, un seul ticket. Le rang
-- d'envoi existait déjà (room_ticket.send_count, room_ticket_line.send_no) mais
-- il ne portait aucun état : la cuisine ne pouvait pas dire « l'envoi 1 est
-- prêt » pendant que l'envoi 2 cuisait encore.
--
-- CE QUI MANQUAIT, C'EST L'ÉTAT « PRÊT ». Sans lui, le cycle de la salle
-- (envoyé → servi) et celui de la file de commandes (en cours → prête → remise)
-- ne pouvaient pas se rejoindre : « Marquer servi » en salle repassait la
-- commande en « prête », c'est-à-dire en arrière. On ajoute donc le maillon
-- manquant des deux côtés — sur la ligne, qui est la vraie source, et sur le
-- ticket, dont le statut n'est que la synthèse de ses envois.
--
-- LE STATUT DU TICKET SE DÉDUIT DÉSORMAIS DE SES ENVOIS : l'envoi le moins
-- avancé gagne. Une table dont les boissons sont servies et les plats en
-- cuisine est en cuisine. Seuls « addition » et « paye » restent posés à la
-- main, parce qu'ils ne parlent pas de préparation mais d'argent.

-- ----------------------------------------------------------------------------
-- 1. Le maillon « prêt »
-- ----------------------------------------------------------------------------

alter table public.room_ticket_line drop constraint if exists room_ticket_line_status_check;
alter table public.room_ticket_line add constraint room_ticket_line_status_check
  check (status in ('saisie', 'envoyee', 'prete', 'servie', 'annulee'));

alter table public.room_ticket drop constraint if exists room_ticket_status_check;
alter table public.room_ticket add constraint room_ticket_status_check
  check (status in ('saisie', 'envoye', 'prete', 'servi', 'addition', 'paye'));

-- ----------------------------------------------------------------------------
-- 2. L'écran cuisine lit les envois
-- ----------------------------------------------------------------------------
-- Le KDS affiche une carte par envoi : il lui faut les lignes du ticket, que la
-- commande miroir ne porte qu'aplaties. Or un cuisinier n'a souvent que la
-- section « kds » — sans cette ouverture en lecture, son écran resterait vide
-- là où celui du patron montre les suites. L'écriture, elle, ne bouge pas : la
-- cuisine avance un envoi par une server action, qui passe par le service.

drop policy if exists "room_ticket_select" on public.room_ticket;
create policy "room_ticket_select" on public.room_ticket for select
  using (public.has_pizzeria_section(pizzeria_id, 'salle', 'commandes', 'stats', 'kds'));

drop policy if exists "room_ticket_line_select" on public.room_ticket_line;
create policy "room_ticket_line_select" on public.room_ticket_line for select
  using (exists (
    select 1 from public.room_ticket t
     where t.id = ticket_id and public.has_pizzeria_section(t.pizzeria_id, 'salle', 'commandes', 'stats', 'kds')
  ));
