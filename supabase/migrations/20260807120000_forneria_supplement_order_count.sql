-- Compteur de popularité des articles : nombre de fois commandé, incrémenté à
-- chaque commande (aujourd'hui alimenté pour les suppléments uniquement). Sert
-- au tri « les plus choisis d'abord » du picker de suppléments en vitrine, avec
-- repli sur position à égalité. Jamais décrémenté (commande annulée comprise) :
-- il mesure l'attractivité au moment du choix, pas le chiffre d'affaires.
alter table menu_item add column order_count integer not null default 0;

-- Incrément atomique par lot : les doublons du tableau encodent les quantités
-- (une burrata sur 3 pizzas = l'id 3 fois). Appelée uniquement par le service
-- role depuis la server action de création de commande — jamais exposée aux
-- clients anon/authenticated (un compteur gonflable à volonté fausserait le tri).
create or replace function bump_menu_item_order_counts(p_ids uuid[])
returns void
language sql
as $$
  update menu_item m
  set order_count = m.order_count + c.n
  from (select id, count(*)::int as n from unnest(p_ids) as id group by id) c
  where m.id = c.id;
$$;

revoke execute on function bump_menu_item_order_counts(uuid[]) from public, anon, authenticated;
