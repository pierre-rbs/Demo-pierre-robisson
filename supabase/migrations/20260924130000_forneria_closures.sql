-- Forneria — les fermetures datées : congés, jour férié, « je ferme ce soir ».
--
-- La fermeture exceptionnelle (force_closed) coupe la prise de commande tout
-- de suite, mais reste active tant que personne ne la lève : un « je ferme ce
-- soir » oublié fermait aussi le lendemain, et les congés ne se programmaient
-- pas à l'avance. Une fermeture datée couvre des jours entiers (bornes incluses,
-- heure de la pizzeria), puis la vitrine rouvre toute seule.
--
-- [{ id, from, until, note }] — dates ISO complètes ; la forme est vérifiée par
-- l'application (closures.ts), la base garantit seulement un tableau.

alter table public.pizzeria add column if not exists closures jsonb not null default '[]'::jsonb;

alter table public.pizzeria drop constraint if exists pizzeria_closures_array;
alter table public.pizzeria add constraint pizzeria_closures_array check (jsonb_typeof(closures) = 'array');
