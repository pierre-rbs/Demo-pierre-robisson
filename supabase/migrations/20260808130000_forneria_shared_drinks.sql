-- Bibliothèque des boissons partagée entre toutes les cuisines : les marques
-- (Coca, Orangina…) sont les mêmes quel que soit le concept, contrairement aux
-- photos/suppléments/fonds qui restent scindés par cuisine. La colonne cuisine
-- (ajoutée par 20260806120000) disparaît — son drop emporte la contrainte
-- CHECK et l'index composite (cuisine, sort_order).
alter table public.platform_drink drop column cuisine;

create index platform_drink_sort_idx on public.platform_drink (sort_order);

-- Les sort_order étaient numérotés par cuisine (0..n dans chaque catalogue) :
-- renumérotation globale pour un ordre déterministe après fusion. Le prochain
-- réordonnancement admin réécrit de toute façon 0..n sur toute la bibliothèque.
with ordered as (
  select id, row_number() over (order by sort_order, created_at) - 1 as rn
  from public.platform_drink
)
update public.platform_drink d
set sort_order = ordered.rn
from ordered
where d.id = ordered.id;
