-- Catalogue plateforme de photos de pages présélectionnées, par emplacement
-- (slot = clé du jsonb pizzeria.photos : hero, conceptHeader…). Les fichiers
-- vivent sous pizzeria-media/platform/presets/<slot>/ (copies neutres, jamais
-- les fichiers d'un tenant). Lecture publique (la vitrine anonyme résout les
-- fallbacks), écritures via service role uniquement (aucune policy).
create table public.platform_photo_preset (
  id uuid primary key default gen_random_uuid(),
  slot text not null,
  url text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (slot, url)
);

create index platform_photo_preset_slot_idx
  on public.platform_photo_preset (slot, sort_order);

alter table public.platform_photo_preset enable row level security;

create policy "photo_preset_public_read" on public.platform_photo_preset
  for select using (true);
