-- ----------------------------------------------------------------------------
-- Forneria — l'IA du forum : une IA qui ORIENTE vers les réponses des
-- pizzaiolos, jamais une IA qui répond à leur place.
--
-- Cinq usages, tous calculés à l'écriture et stockés ici, pour que les pages
-- du forum restent statiques (ISR) :
--  1. anti-doublon à l'ouverture d'un sujet (« ces sujets en parlent déjà ») ;
--  2. sujets similaires et articles du blog proches sous chaque sujet ;
--  3. synthèse des longs fils (« ce qu'en disent les pizzaiolos ») ;
--  4. « Demande au comptoir » : une réponse courte, sourcée, depuis la
--     recherche — qui renvoie toujours vers les fils et vers « pose la
--     question » ;
--  5. modération : chaque message et chaque offre classés après publication.
--
-- Les embeddings (text-embedding-3-small, 1536 dimensions) vivent dans
-- forum_ai_document, avec pgvector (schéma extensions, convention Supabase).
-- Aucune de ces tables n'a de policy : tout passe par le service role, après
-- les gardes de l'application. Rien ici n'est lisible depuis le navigateur.
-- ----------------------------------------------------------------------------

create extension if not exists vector with schema extensions;

-- ----------------------------------------------------------------------------
-- 1. L'index sémantique : un vecteur par sujet et par article du blog
-- ----------------------------------------------------------------------------

create table if not exists public.forum_ai_document (
  kind text not null check (kind in ('topic', 'blog')),
  ref_id uuid not null,
  -- Empreinte du texte indexé : on ne recalcule pas un vecteur inchangé.
  content_hash text not null,
  embedding extensions.vector(1536) not null,
  model text not null default 'text-embedding-3-small',
  updated_at timestamptz not null default now(),
  primary key (kind, ref_id)
);

create index if not exists forum_ai_document_embedding_idx
  on public.forum_ai_document using hnsw (embedding extensions.vector_cosine_ops);

alter table public.forum_ai_document enable row level security;

-- Les documents les plus proches d'un vecteur, parmi les sujets VISIBLES et
-- les articles PUBLIÉS seulement (un sujet masqué garde son vecteur mais ne
-- sort plus).
create or replace function public.forum_match_documents(
  query_embedding extensions.vector(1536),
  match_count integer,
  kinds text[],
  exclude_ref uuid default null
)
returns table (kind text, ref_id uuid, similarity double precision)
language sql stable security definer set search_path = public, extensions as $$
  select d.kind, d.ref_id, 1 - (d.embedding <=> query_embedding) as similarity
    from forum_ai_document d
   where d.kind = any (kinds)
     and (exclude_ref is null or d.ref_id <> exclude_ref)
     and (d.kind <> 'topic' or exists (select 1 from forum_topic t where t.id = d.ref_id and t.status = 'visible'))
     and (d.kind <> 'blog' or exists (select 1 from blog_post b where b.id = d.ref_id and b.status = 'published'))
   order by d.embedding <=> query_embedding
   limit greatest(1, least(match_count, 50));
$$;

-- Les voisins d'un document déjà indexé (sujets similaires, articles proches).
create or replace function public.forum_similar_documents(
  p_kind text,
  p_ref uuid,
  match_count integer,
  kinds text[]
)
returns table (kind text, ref_id uuid, similarity double precision)
language sql stable security definer set search_path = public, extensions as $$
  select m.kind, m.ref_id, m.similarity
    from forum_ai_document src
    cross join lateral public.forum_match_documents(src.embedding, match_count, kinds, p_ref) m
   where src.kind = p_kind and src.ref_id = p_ref;
$$;

revoke execute on function public.forum_match_documents(extensions.vector, integer, text[], uuid) from public, anon, authenticated;
revoke execute on function public.forum_similar_documents(text, uuid, integer, text[]) from public, anon, authenticated;
grant execute on function public.forum_match_documents(extensions.vector, integer, text[], uuid) to service_role;
grant execute on function public.forum_similar_documents(text, uuid, integer, text[]) to service_role;

-- ----------------------------------------------------------------------------
-- 2. La synthèse des longs fils
-- ----------------------------------------------------------------------------

create table if not exists public.forum_topic_summary (
  topic_id uuid primary key references public.forum_topic(id) on delete cascade,
  -- [{ text, posts: [{ id, position, username }] }] : chaque point renvoie
  -- aux messages qui le disent.
  points jsonb not null,
  -- Nombre de réponses visibles au moment de la synthèse : on la refait
  -- quand le fil a sensiblement bougé.
  replies_count integer not null,
  model text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.forum_topic_summary enable row level security;

drop trigger if exists forum_topic_summary_updated_at on public.forum_topic_summary;
create trigger forum_topic_summary_updated_at before update on public.forum_topic_summary
  for each row execute function update_updated_at_column();

-- ----------------------------------------------------------------------------
-- 3. « Demande au comptoir » : le journal des questions (quotas, cache, et
--    ce que les pizzaiolos cherchent — des idées de sujets et d'articles)
-- ----------------------------------------------------------------------------

create table if not exists public.forum_ai_query (
  id uuid primary key default gen_random_uuid(),
  query text not null check (char_length(query) <= 300),
  normalized text not null,
  ip_hash text,
  member_id uuid references public.forum_member(id) on delete set null,
  -- null tant que la réponse n'est pas produite ou si l'IA était indisponible.
  answer jsonb,
  sufficient boolean,
  created_at timestamptz not null default now()
);

create index if not exists forum_ai_query_ip_idx on public.forum_ai_query (ip_hash, created_at desc);
create index if not exists forum_ai_query_normalized_idx on public.forum_ai_query (normalized, created_at desc);
create index if not exists forum_ai_query_recent_idx on public.forum_ai_query (created_at desc);

alter table public.forum_ai_query enable row level security;

-- ----------------------------------------------------------------------------
-- 4. Modération : le verdict de l'IA sur un message ou une offre
-- ----------------------------------------------------------------------------

create table if not exists public.forum_moderation (
  kind text not null check (kind in ('post', 'offer')),
  ref_id uuid not null,
  verdict text not null check (verdict in ('ok', 'suspect', 'spam')),
  reason text not null default '',
  -- Ce que la modération automatique a fait : rien, un signalement, un masquage.
  action text not null default 'none' check (action in ('none', 'reported', 'hidden')),
  model text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (kind, ref_id)
);

create index if not exists forum_moderation_flagged_idx
  on public.forum_moderation (created_at desc) where verdict <> 'ok';

alter table public.forum_moderation enable row level security;

drop trigger if exists forum_moderation_updated_at on public.forum_moderation;
create trigger forum_moderation_updated_at before update on public.forum_moderation
  for each row execute function update_updated_at_column();

grant all on public.forum_ai_document, public.forum_topic_summary, public.forum_ai_query, public.forum_moderation
  to service_role;

-- ----------------------------------------------------------------------------
-- 5. Journal des coûts : les quatre usages IA du forum
-- ----------------------------------------------------------------------------

alter table public.platform_cost drop constraint if exists platform_cost_kind_check;
alter table public.platform_cost add constraint platform_cost_kind_check
  check (kind in (
    'letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
    'menu-import', 'google-photos', 'content-assist', 'lead-enrich', 'blog-cover',
    'menu-item-3d', 'phone-call', 'phone-number', 'sms',
    'forum-embedding', 'forum-summary', 'forum-answer', 'forum-moderation'
  ));
