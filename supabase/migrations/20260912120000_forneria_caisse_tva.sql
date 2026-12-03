-- Forneria — la TVA, que le catalogue ignorait complètement.
--
-- menu_item n'avait qu'un `price`. Cela suffisait pour afficher une carte ;
-- cela ne suffit plus pour imprimer un ticket, qui doit ventiler la TVA par
-- taux. Et en restauration le taux ne dépend pas seulement du produit : la
-- MÊME pizza est à 5,5 % emportée et à 10 % consommée sur place. L'alcool, lui,
-- reste à 20 % quoi qu'il arrive.
--
-- D'où deux pièces plutôt qu'une colonne « taux » sur l'article :
--
--   1. Une CATÉGORIE FISCALE portée par l'article (ce qu'il est).
--   2. Une TABLE DE TAUX croisant catégorie et mode de consommation (ce que la
--      loi en dit aujourd'hui), datée, et commune à toutes les pizzerias — les
--      taux sont nationaux, personne ne négocie les siens.
--
-- Un taux qui change se règle alors par une ligne de plus, avec sa date d'effet,
-- sans toucher au catalogue de qui que ce soit et sans redéploiement. Les
-- tickets déjà émis, eux, portent leur taux figé dans cash_entry : une
-- évolution ne réécrit jamais le passé.

/* --------------------------------------- 1. La catégorie fiscale de l'article */

-- 'food'   : tout l'alimentaire — pizzas, entrées, desserts, boissons sans alcool.
-- 'alcool' : bières, vins, spiritueux. 20 %, sur place comme à emporter.
-- 'autre'  : ce qui n'est pas alimentaire (goodies, contenants vendus...). 20 %.
--
-- Le défaut est 'food' : c'est le cas de l'immense majorité d'une carte de
-- pizzeria, et se tromper vers 'food' est visible (une bière à 5,5 %, ça se
-- corrige), alors qu'un défaut à 20 % passerait inaperçu en surfacturant l'État.
alter table public.menu_item
  add column if not exists vat_category text not null default 'food'
    check (vat_category in ('food', 'alcool', 'autre'));

/* ------------------------------------------------- 2. Les taux en vigueur */

-- `mode` nul = « quel que soit le mode ». La résolution prend d'abord la ligne
-- du mode exact, et retombe sur la ligne générique — c'est ce qui permet à
-- l'alcool d'ignorer la question du sur place.
-- `rate_bp` en points de base : 550 = 5,5 %, 1000 = 10 %, 2000 = 20 %. Entier,
-- comme tout ce qui compte dans une caisse.
create table public.vat_rate (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('food', 'alcool', 'autre')),
  mode text check (mode in ('emporter', 'livraison', 'salle')),
  rate_bp integer not null check (rate_bp >= 0 and rate_bp <= 10000),
  valid_from date not null default '2014-01-01',
  valid_to date,
  label text not null default '',
  created_at timestamptz not null default now()
);

create index vat_rate_lookup_idx on public.vat_rate (category, mode, valid_from);

-- Les taux français applicables à la restauration, inchangés depuis 2014.
insert into public.vat_rate (category, mode, rate_bp, label) values
  ('food',   'emporter',  550,  'Alimentaire à emporter'),
  ('food',   'livraison', 550,  'Alimentaire livré'),
  ('food',   'salle',     1000, 'Consommation sur place'),
  ('alcool', null,        2000, 'Boissons alcoolisées'),
  ('autre',  null,        2000, 'Non alimentaire');

alter table public.vat_rate enable row level security;

-- Les taux sont publics : la vitrine comme la caisse doivent pouvoir les lire.
-- Personne ne les écrit depuis le client — c'est une décision de l'État, pas
-- d'un tenant ; le service role s'en charge lors d'une évolution législative.
create policy "vat_rate_select_all" on public.vat_rate for select using (true);
