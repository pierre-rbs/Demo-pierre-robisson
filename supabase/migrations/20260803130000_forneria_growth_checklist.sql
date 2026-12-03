-- Forneria — checklist de mise en place des ventes en ligne (carte « Ventes
-- additionnelles » de la page Stats) : étapes cochées à la main par le
-- pizzaiolo (site sur la fiche Google Maps, flyer QR au comptoir…).
-- jsonb { "<step_id>": true } — même approche que onboarding_tour : un set de
-- flags par pizzeria, pas de table dédiée. Le registre des étapes vit dans le
-- code (src/lib/forneria/growth.ts).
alter table public.pizzeria add column growth_checklist jsonb not null default '{}'::jsonb;
