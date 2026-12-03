-- La catégorie interne des pizzas (classiques/signature/vege) n'était exploitée
-- nulle part (ni vitrine, ni KDS, ni tickets) : supprimée au profit des labels
-- libres déjà portés par la colonne `badges` (jsonb [{label, tone}]).
alter table public.menu_item drop column if exists cat;
