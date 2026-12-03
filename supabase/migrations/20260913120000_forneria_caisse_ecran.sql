-- Forneria — ce qu'il manquait pour qu'un ticket de caisse soit un document.
--
-- Trois choses, toutes commandées par le lot 3 (l'écran de caisse) :
--
-- 1. LES MENTIONS LÉGALES. Un ticket remis au client porte la dénomination du
--    commerçant, son adresse et son SIRET. La table pizzeria connaissait le nom
--    d'enseigne et l'adresse, pas la raison sociale ni le SIRET — on ne peut pas
--    les deviner. `legal_name` vide = on retombe sur l'enseigne, qui est le cas
--    de figure d'un artisan en nom propre.
--
-- 2. LE TICKET CLIENT DANS LA FILE D'IMPRESSION. La chaîne CloudPRNT existe
--    déjà et fonctionne ; elle ne connaissait que le ticket CUISINE. Le ticket
--    client est un autre document — il ventile la TVA, il dit comment on a
--    payé — mais il emprunte la même file, le même auto-rattrapage, la même
--    confirmation d'impression. D'où un type de plus sur order_event plutôt
--    qu'une seconde mécanique à maintenir en parallèle.
--
-- 3. LE LIEN VERS LE REGISTRE. Un événement d'impression de ticket client
--    désigne l'écriture de caisse qu'il imprime : c'est ce qui permet de
--    réimprimer un duplicata sans rien recalculer, et de retrouver le document
--    à partir du registre lors d'un contrôle.

/* ------------------------------------------- 1. Les mentions légales du ticket */

alter table public.pizzeria
  -- Raison sociale, quand elle diffère de l'enseigne. Vide = on imprime `name`.
  add column if not exists legal_name text not null default '',
  add column if not exists siret text not null default '',
  -- TVA intracommunautaire : facultative sur un ticket de caisse, attendue dès
  -- qu'on édite une facture.
  add column if not exists vat_number text not null default '';

/* --------------------------------------- 2. Le ticket client dans la file */

alter table public.order_event drop constraint if exists order_event_type_check;
alter table public.order_event add constraint order_event_type_check
  check (type in ('order.created', 'order.status_changed', 'ticket.client'));

/* ------------------------------------------ 3. Le lien vers le registre */

-- Nullable : les deux types historiques n'en ont pas. `on delete restrict`
-- comme partout autour du registre — un ticket imprimé ne perd pas sa source.
alter table public.order_event
  add column if not exists cash_entry_id uuid references public.cash_entry(id) on delete restrict;

create index if not exists order_event_cash_entry_idx on public.order_event (cash_entry_id);
