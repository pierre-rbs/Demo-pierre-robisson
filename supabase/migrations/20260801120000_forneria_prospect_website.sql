-- Forneria — site internet actuel du prospect (URL libre : site vitrine,
-- page Facebook…), affiché et édité dans la section Coordonnées du drawer
-- CRM. Pure info de prospection (auditer l'existant), jamais copié vers la
-- démo.
alter table public.prospect add column website text;
