-- Forneria — publication programmée des articles de blog : l'admin choisit
-- date + heure, le cron /api/cron/blog-publish (toutes les 5 min) bascule en
-- 'published' les articles 'scheduled' arrivés à échéance. published_at
-- prendra la valeur de scheduled_at (la date de publication voulue), pas
-- l'instant du tick de cron.
alter table public.blog_post drop constraint blog_post_status_check;
alter table public.blog_post add constraint blog_post_status_check
  check (status in ('draft', 'scheduled', 'published'));

alter table public.blog_post add column scheduled_at timestamptz;

-- Le cron ne balaye que les programmés : index partiel suffisant.
create index blog_post_scheduled_idx on public.blog_post (scheduled_at)
  where status = 'scheduled';
