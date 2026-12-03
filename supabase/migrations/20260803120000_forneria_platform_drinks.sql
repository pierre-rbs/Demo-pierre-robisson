-- Forneria — bibliothèque plateforme de boissons de marque : le super admin
-- génère l'image IA UNE fois, chaque pizzeria sélectionne le produit
-- (nom + image) dans sa fiche article, sans nouvel appel OpenAI.
-- Fichiers publics sous pizzeria-media/platform/drinks/ (jamais le fichier
-- d'un tenant — copie storage à la promotion) ; photo produit originale sous
-- pizzeria-private/originals/platform/drinks/ pour pouvoir régénérer.
-- Lecture publique, écritures via service role uniquement après gate
-- isPlatformAdminEmail (aucune policy d'écriture), comme platform_photo_preset.
create table public.platform_drink (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort_order integer not null default 0,
  -- Photo produit originale (bucket privé) : source des (re)générations.
  source_image_path text,
  created_at timestamptz not null default now()
);

create index platform_drink_sort_idx on public.platform_drink (sort_order);

-- Une image par style (top-down = « Fond clair », side-bokeh = « Fond
-- cuisine ») : même cycle de vie qu'une variante menu_item_ai_image
-- (statuts + job_token anti-job-obsolète).
create table public.platform_drink_image (
  id uuid primary key default gen_random_uuid(),
  drink_id uuid not null references public.platform_drink(id) on delete cascade,
  style text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'done', 'failed')),
  url text,
  error text,
  job_token uuid,
  updated_at timestamptz not null default now(),
  unique (drink_id, style)
);

alter table public.platform_drink enable row level security;
alter table public.platform_drink_image enable row level security;

create policy "platform_drink_public_read" on public.platform_drink
  for select using (true);
create policy "platform_drink_image_public_read" on public.platform_drink_image
  for select using (true);

-- Suivi temps réel des générations dans le modal admin (transitions de
-- statut, comme menu_item_ai_image).
alter publication supabase_realtime add table public.platform_drink_image;
alter table public.platform_drink_image replica identity full;
