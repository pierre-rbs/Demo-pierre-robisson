-- Forneria — type de resto (« cuisine ») : pizzeria, burger, tacos,
-- asiatique, sain. La cuisine pilote tous les fallbacks de lecture (thème,
-- textes, vocabulaire, catalogues plateforme, prompts IA) ; tout l'existant
-- devient 'pizzeria' via le DEFAULT (zéro changement de comportement).
-- « cuisine » et pas « concept » : le mot est déjà pris par la page vitrine.

-- 1. Pizzeria : choisie à la création, modifiable dans Réglages (les défauts
--    étant des fallbacks à la lecture, tout l'univers bascule à chaud).
alter table public.pizzeria
  add column cuisine text not null default 'pizzeria'
  constraint pizzeria_cuisine_check
  check (cuisine in ('pizzeria', 'burger', 'tacos', 'asiatique', 'sain'));

-- 2. Prospect : miroir, copié vers la démo à sa création (comme schedule).
alter table public.prospect
  add column cuisine text not null default 'pizzeria'
  constraint prospect_cuisine_check
  check (cuisine in ('pizzeria', 'burger', 'tacos', 'asiatique', 'sain'));

-- 3. Catalogues plateforme : un catalogue indépendant par cuisine (les
--    photos de pages d'une pizzeria n'ont rien à faire chez un burger).
--    Les tables enfants *_image ne changent pas : le parent porte la cuisine.
alter table public.platform_photo_preset
  add column cuisine text not null default 'pizzeria'
  constraint platform_photo_preset_cuisine_check
  check (cuisine in ('pizzeria', 'burger', 'tacos', 'asiatique', 'sain'));
alter table public.platform_photo_preset
  drop constraint if exists platform_photo_preset_slot_url_key;
alter table public.platform_photo_preset
  add constraint platform_photo_preset_cuisine_slot_url_key unique (cuisine, slot, url);
drop index if exists public.platform_photo_preset_slot_idx;
create index platform_photo_preset_slot_idx
  on public.platform_photo_preset (cuisine, slot, sort_order);

alter table public.platform_drink
  add column cuisine text not null default 'pizzeria'
  constraint platform_drink_cuisine_check
  check (cuisine in ('pizzeria', 'burger', 'tacos', 'asiatique', 'sain'));
drop index if exists public.platform_drink_sort_idx;
create index platform_drink_sort_idx on public.platform_drink (cuisine, sort_order);

alter table public.platform_supplement
  add column cuisine text not null default 'pizzeria'
  constraint platform_supplement_cuisine_check
  check (cuisine in ('pizzeria', 'burger', 'tacos', 'asiatique', 'sain'));
drop index if exists public.platform_supplement_sort_idx;
create index platform_supplement_sort_idx on public.platform_supplement (cuisine, sort_order);

-- 4. Fond de référence IA : un fond « planche à pizza » est faux pour un
--    burger — un fond par (cuisine, style).
alter table public.platform_ai_background
  add column cuisine text not null default 'pizzeria'
  constraint platform_ai_background_cuisine_check
  check (cuisine in ('pizzeria', 'burger', 'tacos', 'asiatique', 'sain'));
alter table public.platform_ai_background
  drop constraint if exists platform_ai_background_pkey;
alter table public.platform_ai_background
  add primary key (cuisine, style);
