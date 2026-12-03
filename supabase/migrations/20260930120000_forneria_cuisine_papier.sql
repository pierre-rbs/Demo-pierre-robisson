-- ============================================================================
-- FORNERIA — La cuisine au ticket papier (retour de Pizzeria Pilote, 30/09)
--
-- Une pizzeria qui ne veut ni écran en cuisine ni souris pour faire avancer
-- les commandes travaille au bon imprimé. Trois ajouts :
--
-- 1. pizzeria.kitchen_paper_mode : le bon imprimé vaut acceptation — la
--    commande entre directement en préparation, puis sort seule de l'écran
--    passé son heure de retrait. L'écran ne sert plus qu'à encaisser.
-- 2. De nouveaux documents dans la file d'impression : la réimpression d'un
--    bon cuisine (order.reprint), le ticket de test (print.test) et le Z de
--    caisse imprimé (ticket.z).
-- 3. order_event.order_id devient facultatif : un ticket de test ou un Z
--    n'appartiennent à aucune commande.
-- ============================================================================

alter table public.pizzeria
  add column if not exists kitchen_paper_mode boolean not null default false;

alter table public.order_event drop constraint if exists order_event_type_check;
alter table public.order_event add constraint order_event_type_check
  check (type in ('order.created', 'order.status_changed', 'ticket.client', 'order.reprint', 'print.test', 'ticket.z'));

alter table public.order_event alter column order_id drop not null;
