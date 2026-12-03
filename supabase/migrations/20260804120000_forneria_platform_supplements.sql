-- Forneria — catalogue plateforme de suppléments (burrata, œuf, mozzarella…) :
-- l'admin le remplit d'avance (nom + photo, uploadée une seule fois), chaque
-- pizzeria pioche dedans depuis sa fiche article — nom + image pré-remplis,
-- elle complète prix et ciblage. Pas de génération IA (les suppléments en
-- sont exclus, requestAiImage les refuse) : une simple image publique sous
-- platform/supplements/, avec son cadrage. Lecture publique, écritures via
-- service role uniquement après gate isPlatformAdminEmail (aucune policy
-- d'écriture), comme platform_drink et platform_photo_preset.
create table public.platform_supplement (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort_order integer not null default 0,
  image_url text not null,
  -- Point focal (en %, 50/50 = centre) copié sur l'article à l'application —
  -- l'image est affichée recadrée dans le sélecteur de suppléments du panier.
  focus_x integer not null default 50,
  focus_y integer not null default 50,
  created_at timestamptz not null default now()
);

create index platform_supplement_sort_idx on public.platform_supplement (sort_order);

alter table public.platform_supplement enable row level security;

create policy "platform_supplement_public_read" on public.platform_supplement
  for select using (true);
