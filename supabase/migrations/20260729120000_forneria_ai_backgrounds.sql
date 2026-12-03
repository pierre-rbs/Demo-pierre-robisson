-- Fond de référence GLOBAL par style de visuel IA (top-down, side-bokeh).
-- Un fond max par style, même fond pour tous les tenants : lié par le super
-- admin plateforme, passé comme deuxième image d'entrée à gpt-image-1 pour
-- que toutes les générations partagent le même décor et le même cadrage.
-- Le fichier vit sous pizzeria-media/platform/ai-backgrounds/ (nom unique à
-- chaque changement, jamais réécrit en place — cache CDN). Lecture publique
-- (préview admin via URL publique), écritures via service role uniquement
-- (aucune policy), comme platform_photo_preset.
create table public.platform_ai_background (
  style text primary key,
  path text not null,
  updated_at timestamptz not null default now()
);

alter table public.platform_ai_background enable row level security;

create policy "ai_background_public_read" on public.platform_ai_background
  for select using (true);
