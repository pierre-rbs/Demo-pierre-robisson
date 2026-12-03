-- Forneria — le prospect peut être un food truck : le CRM le note (toggle sur
-- la carte) et les deux courriers de prospection ajoutent alors un point sur
-- les emplacements multiples, leurs horaires et les annonces de changement de
-- programme.
alter table public.prospect add column is_food_truck boolean not null default false;
