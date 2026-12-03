-- Forneria — blog plateforme (canal SEO d'acquisition : articles conseils
-- pour pizzaiolos sur forneria.fr/blog). Aucune policy RLS : « admin
-- plateforme » n'existe pas côté RLS (env var PLATFORM_ADMIN_EMAILS), les
-- écritures passent par le service role après gate isPlatformAdminEmail et
-- les lectures publiques par un module server-only filtré sur published —
-- les brouillons ne doivent JAMAIS être lisibles via PostgREST anon
-- (contrairement à platform_drink qui expose une lecture publique).
create table public.blog_post (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  -- Méta description SEO (cible 140-160 caractères, score indicatif côté TS).
  description text not null default '',
  -- HTML TipTap rendu serveur (même posture que prospect_script.body).
  content_html text not null default '',
  cover_image_url text,
  category text not null default 'gestion'
    check (category in ('gestion','marketing','digital','reglementation','metier','produit')),
  tags text[] not null default '{}',
  author_name text not null default 'L''équipe Forneria',
  -- Recalculé serveur à chaque sauvegarde (200 mots/min).
  reading_time_minutes integer not null default 1,
  -- Maillage interne : slugs d'articles « À lire aussi ».
  related_slugs text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','published')),
  -- Posé à la première publication, jamais remis à zéro (une dépublication
  -- temporaire ne doit pas rajeunir l'article aux yeux de Google).
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index blog_post_published_idx on public.blog_post (status, published_at desc);

-- Fichiers téléchargeables attachés à un article (PDF, modèles…), stockés
-- dans pizzeria-media/platform/blog/files/ via service role.
create table public.blog_post_attachment (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.blog_post(id) on delete cascade,
  file_url text not null,
  file_name text not null,
  display_name text not null default '',
  mime_type text not null default '',
  file_size integer not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index blog_post_attachment_post_idx on public.blog_post_attachment (post_id, sort_order);

alter table public.blog_post enable row level security;
alter table public.blog_post_attachment enable row level security;

create trigger blog_post_updated_at
  before update on public.blog_post
  for each row execute function update_updated_at_column();
