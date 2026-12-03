-- Cadrage vitrine par défaut du fond de référence IA : point focal (en % de
-- largeur/hauteur, 50/50 = centre) choisi par le super admin sur le fond.
-- Copié dans menu_item.image_focus_x/y à chaque application d'une image IA
-- (auto-apply du job ou sélection de vignette) — le fond étant identique
-- pour toutes les générations du style, un seul réglage cadre toute la
-- vitrine, et l'éditeur de recadrage est masqué aux pizzaiolos pour les
-- images IA.
alter table public.platform_ai_background
  add column focus_x integer not null default 50,
  add column focus_y integer not null default 50;
