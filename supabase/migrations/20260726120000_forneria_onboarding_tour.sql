-- Tuto « Bien démarrer » (issue #3) : progression du pizzaiolo à ses débuts.
-- null = pas de tuto (pizzerias existantes, démos en construction) — le flag
-- est posé au transfert de l'invitation prospect ou à la création self-serve.
-- Shape TS : OnboardingTour (src/lib/forneria/types.ts).
alter table public.pizzeria add column onboarding_tour jsonb;
