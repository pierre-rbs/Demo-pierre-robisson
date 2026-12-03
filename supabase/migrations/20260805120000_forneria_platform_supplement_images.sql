-- Forneria — génération IA pour le catalogue plateforme de suppléments :
-- mêmes deux styles que les boissons (Fond clair / Fond cuisine) pour des
-- vignettes cohérentes dans le sélecteur de suppléments du panier.
-- platform_supplement.image_url reste la photo brute uploadée (affichage
-- immédiat + solution de repli tant que les variantes ne sont pas prêtes) ;
-- source_image_path (bucket privé) permet de (re)générer.
alter table public.platform_supplement add column source_image_path text;

-- Une image par style — même cycle de vie que platform_drink_image
-- (statuts + job_token anti-job-obsolète).
create table public.platform_supplement_image (
  id uuid primary key default gen_random_uuid(),
  supplement_id uuid not null references public.platform_supplement(id) on delete cascade,
  style text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'done', 'failed')),
  url text,
  error text,
  job_token uuid,
  updated_at timestamptz not null default now(),
  unique (supplement_id, style)
);

alter table public.platform_supplement_image enable row level security;

create policy "platform_supplement_image_public_read" on public.platform_supplement_image
  for select using (true);

-- Suivi temps réel des générations dans le modal admin, comme
-- platform_drink_image.
alter publication supabase_realtime add table public.platform_supplement_image;
alter table public.platform_supplement_image replica identity full;
