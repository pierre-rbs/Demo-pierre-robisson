-- Forneria — horaires constatés du prospect (même format WeekSchedule que
-- pizzeria.schedule), édités depuis la section Coordonnées du drawer CRM.
-- null = horaires encore inconnus ; copiés vers la pizzeria démo à sa
-- création, jamais synchronisés ensuite.
alter table public.prospect add column schedule jsonb;
