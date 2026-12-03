-- ----------------------------------------------------------------------------
-- Forneria — forum public des pizzaiolos (forneria.fr/forum) et section Emploi
-- (forneria.fr/forum/emploi).
--
-- Pourquoi un forum : le blog amène des pizzaiolos par Google mais ne les
-- retient pas. Un forum d'entraide crée du contenu long-tail à l'infini (une
-- question = une page indexable), fait revenir les gens (notification de
-- réponse) et installe Forneria comme la maison des indépendants. La section
-- Emploi répond au problème n° 1 remonté sur le terrain : recruter un
-- pizzaiolo — chaque offre est balisée JobPosting pour l'encart Google for Jobs.
--
-- Trois choix qui structurent ce fichier :
--
-- 1) forum_member est SÉPARÉE de profiles. profiles.username vaut l'email
--    (trigger handle_new_user) et ne doit jamais sortir publiquement. Un membre
--    du forum n'a pas de pizzeria ; un pizzaiolo existant devient membre en
--    choisissant un pseudo. user_id nullable : le membre système « Forneria »
--    (id …f000) publie les sujets de départ et les fils des articles du blog.
--
-- 2) Première fois dans ce dépôt que des `authenticated` non-propriétaires
--    ÉCRIVENT à travers RLS (sujets, messages, likes, signalements, offres).
--    Les invariants (position d'un message, compteurs, sujet verrouillé,
--    quotas anti-spam, colonnes protégées) sont posés EN BASE par des
--    triggers security definer, jamais par de simples GRANT par colonne
--    (séquelle de l'incident REVOKE, cf. 20260707130000). La modération passe
--    par le service role derrière le gate admin de l'application.
--
-- 3) Durcissement Storage. Les policies de 20260620120000 et 20260622120000
--    donnaient à TOUT compte connecté le droit de modifier/supprimer n'importe
--    quel objet de pizzeria-media et de lire/écrire pizzeria-private. Latent
--    tant que « connecté » voulait dire pizzaiolo ; intenable avec une
--    inscription publique. Ces droits sont désormais réservés aux comptes qui
--    possèdent ou gèrent une pizzeria (is_pizzaiolo_account). Les uploads du
--    forum passent par une route serveur en service role. Aucun flux existant
--    ne change : côté navigateur seul upload() est utilisé (src/lib/forneria/
--    upload.ts), les actions serveur tournent sous le JWT d'un compte pizzeria.
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 1. Membres
-- ----------------------------------------------------------------------------

create table if not exists public.forum_member (
  id uuid primary key default gen_random_uuid(),
  -- set null et non cascade : un compte supprimé laisse ses messages, que
  -- l'application anonymise (pseudo réécrit). null = membre système.
  user_id uuid unique references auth.users(id) on delete set null,
  username text not null unique
    check (username ~ '^[a-z0-9][a-z0-9_-]{1,28}[a-z0-9]$'),
  display_name text not null default '',
  avatar_url text,
  bio text not null default '' check (char_length(bio) <= 600),
  city text not null default '',
  pizzeria_name text not null default '',
  website text,
  is_staff boolean not null default false,
  is_banned boolean not null default false,
  posts_count integer not null default 0,
  topics_count integer not null default 0,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ce qui ne doit JAMAIS sortir par PostgREST : préférences et jeton de
-- désinscription (lien 1-clic dans les emails).
create table if not exists public.forum_member_private (
  member_id uuid primary key references public.forum_member(id) on delete cascade,
  notify_replies boolean not null default true,
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  banned_reason text,
  banned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.forum_member (id, user_id, username, display_name, is_staff, bio)
values ('00000000-0000-0000-0000-00000000f000', null, 'forneria', 'Forneria', true,
        'Le compte de l''équipe Forneria : sujets de départ, fils du blog, réponses officielles.')
on conflict (id) do nothing;

create or replace function public.forum_member_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from forum_member where user_id = auth.uid() limit 1;
$$;

create or replace function public.forum_is_moderator()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.role(), '') = 'service_role'
      or public.is_platform_admin()
      or exists (select 1 from forum_member where user_id = auth.uid() and is_staff and not is_banned);
$$;

-- Membre existant et non banni : la condition d'écriture de toutes les policies.
create or replace function public.forum_can_post()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from forum_member where user_id = auth.uid() and not is_banned);
$$;

-- Quotas anti-spam, appliqués par trigger donc quel que soit le chemin
-- d'écriture. Membre « frais » (< 3 messages ou < 24 h) : 3 messages/h et
-- 1 sujet/h ; ensuite 20 messages/h et 5 sujets/h. Le staff est exempté.
create or replace function public.forum_rate_limit_ok(p_member uuid, p_kind text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  m forum_member%rowtype;
  fresh boolean;
  posts_1h integer;
  topics_1h integer;
begin
  select * into m from forum_member where id = p_member;
  if not found or m.is_banned then return false; end if;
  if m.is_staff then return true; end if;
  fresh := m.posts_count < 3 or m.created_at > now() - interval '24 hours';
  if p_kind = 'topic' then
    select count(*) into topics_1h from forum_topic
     where author_id = p_member and created_at > now() - interval '1 hour';
    if fresh and topics_1h >= 1 then return false; end if;
    if not fresh and topics_1h >= 5 then return false; end if;
  end if;
  select count(*) into posts_1h from forum_post
   where author_id = p_member and created_at > now() - interval '1 hour';
  if fresh then return posts_1h < 3; end if;
  return posts_1h < 20;
end $$;

grant execute on function public.forum_member_id() to anon, authenticated, service_role;
grant execute on function public.forum_is_moderator() to anon, authenticated, service_role;
grant execute on function public.forum_can_post() to anon, authenticated, service_role;
grant execute on function public.forum_rate_limit_ok(uuid, text) to anon, authenticated, service_role;

-- La ligne privée naît avec le membre (le jeton de désinscription doit exister
-- avant le premier email).
create or replace function public.forum_member_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into forum_member_private (member_id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists forum_member_after_insert on public.forum_member;
create trigger forum_member_after_insert
  after insert on public.forum_member
  for each row execute function public.forum_member_after_insert();

insert into public.forum_member_private (member_id)
values ('00000000-0000-0000-0000-00000000f000') on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 2. Rubriques (15, en quatre groupes, ids déterministes …f001 → …f015)
-- ----------------------------------------------------------------------------

create table if not exists public.forum_category (
  id uuid primary key,
  slug text not null unique,
  name text not null,
  -- Quatre groupes d'affichage sur le hub.
  section text not null check (section in ('demarrer','metier','boutique','communaute')),
  -- Une ligne pour les listings.
  description text not null default '',
  -- Le paragraphe d'introduction de la page (texte SEO de la rubrique).
  intro text not null default '',
  position integer not null default 0,
  -- Verrouillée = seuls le staff et le système y ouvrent des sujets (le blog).
  is_locked boolean not null default false,
  topics_count integer not null default 0,
  posts_count integer not null default 0,
  last_post_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.forum_category (id, slug, name, section, description, intro, position, is_locked) values
  ('00000000-0000-0000-0000-00000000f001', 'presentations', 'Présentations', 'demarrer',
   'Ton coin, ton four, ton histoire en trois lignes.',
   $c$Nouveau sur le forum ? Commence ici. Dis-nous où tu es, ce que tu fais (salle, à emporter, camion, projet) et avec quel four tu travailles : c'est ce qui permet aux autres de te répondre juste. Pas besoin d'en faire des tonnes, trois lignes suffisent.$c$, 1, false),
  ('00000000-0000-0000-0000-00000000f002', 'ouvrir-une-pizzeria', 'Ouvrir une pizzeria', 'demarrer',
   'Étude de marché, budget, statut, local, banque : ceux qui l''ont fait répondent.',
   $c$Tu veux ouvrir une pizzeria et tu te poses les vraies questions : combien ça coûte, quel statut choisir, comment convaincre la banque, où s'installer. Ici, des pizzaiolos qui sont passés par là racontent ce qu'ils referaient et ce qu'ils éviteraient.$c$, 2, false),
  ('00000000-0000-0000-0000-00000000f003', 'camion-pizza', 'Camion pizza & food truck', 'demarrer',
   'Aménagement, emplacements, tournées, four embarqué.',
   $c$Ouvrir un camion pizza, c'est un métier à part : l'aménagement, le four qui tient la route, les emplacements qui marchent, la tournée qui rentabilise le gasoil. On échange ici sur tout ce qui roule.$c$, 3, false),
  ('00000000-0000-0000-0000-00000000f004', 'pate-farines-empatement', 'Pâte, farines & empâtement', 'metier',
   'Protocoles, farines, maturation, les ratés et leurs remèdes.',
   $c$Le cœur du métier. Empâtement direct ou indirect, farines W260 ou W300, maturation à froid, pâton qui déchire ou qui ne pousse pas : chaque pizzaiolo a son protocole, et c'est en les comparant qu'on progresse.$c$, 4, false),
  ('00000000-0000-0000-0000-00000000f005', 'fours-et-materiel', 'Fours & matériel', 'metier',
   'Fours, pétrins, froid, petit matériel : avis et retours d''usage.',
   $c$Four à bois, gaz ou électrique, pétrin à spirale ou à bras plongeants, cellule, armoire à pâtons : le matériel d'une pizzeria coûte cher et se garde dix ans. Avant d'acheter, lis ce que ceux qui l'utilisent tous les jours en pensent.$c$, 5, false),
  ('00000000-0000-0000-0000-00000000f006', 'recettes-et-carte', 'Garnitures, recettes & carte', 'metier',
   'Ce qu''on met dessus, combien de pizzas sur la carte, à quel prix.',
   $c$La carte, c'est ton identité et ta marge. Combien de références, quelle pizza signature, comment fixer un prix qui tient : on parle garnitures, saisons, et de ce qui se vend vraiment.$c$, 6, false),
  ('00000000-0000-0000-0000-00000000f007', 'formation-et-reconversion', 'Formation, reconversion & concours', 'metier',
   'Écoles, stages, championnats, se lancer à 40 ans.',
   $c$Devenir pizzaiolo à 25 ou à 50 ans, choisir une école ou apprendre sur le tas, se mesurer en concours : les parcours sont tous différents, et ceux qui ont franchi le pas racontent le leur.$c$, 7, false),
  ('00000000-0000-0000-0000-00000000f008', 'gestion-et-rentabilite', 'Gestion, prix de revient & rentabilité', 'boutique',
   'Chiffres réels, marges, salaires, caisse, équipe.',
   $c$Une pizzeria qui tourne, c'est d'abord des chiffres qu'on connaît : coût matière, marge par pizza, charges, salaire du patron. Ici, on compare ses ratios sans tabou et on partage ce qui fait la différence à la fin du mois.$c$, 8, false),
  ('00000000-0000-0000-0000-00000000f009', 'reglementation-et-hygiene', 'Réglementation, hygiène & fiscalité', 'boutique',
   'Ce que la loi exige, comment on s''en sort au quotidien.',
   $c$Affichage obligatoire, allergènes, HACCP, TVA à 5,5 ou 10 %, contrôle sanitaire : la réglementation change et personne ne prévient. On s'aide ici à rester dans les clous sans y passer ses nuits.$c$, 9, false),
  ('00000000-0000-0000-0000-00000000f010', 'commande-en-ligne-et-livraison', 'Commande en ligne, livraison & plateformes', 'boutique',
   'Plateformes, livraison en propre, le téléphone en plein rush.',
   $c$Uber Eats, Deliveroo, click and collect, livreurs en propre, le téléphone qui n'arrête pas : chaque pizzeria organise ses ventes à distance à sa façon. On compare ce que ça coûte et ce que ça rapporte, chiffres à l'appui.$c$, 10, false),
  ('00000000-0000-0000-0000-00000000f011', 'communication-et-clients', 'Communication, réseaux & fidélisation', 'boutique',
   'Ce qui fait venir et revenir des clients, sans agence.',
   $c$Instagram, Google, flyers, cartes de fidélité, avis clients : on n'a ni le temps ni le budget d'une chaîne, mais on a une vraie pizza à montrer. Ce qui marche chez les uns peut marcher chez les autres.$c$, 11, false),
  ('00000000-0000-0000-0000-00000000f012', 'fournisseurs-et-bons-plans', 'Fournisseurs & bons plans', 'boutique',
   'Qui livre bien, à quel prix, et les bons plans du moment.',
   $c$Farine, tomate, mozzarella, cartons, huile : les fournisseurs font une part de la marge et une part de la qualité. On s'échange ici les bonnes adresses, les tarifs constatés et les mauvaises surprises.$c$, 12, false),
  ('00000000-0000-0000-0000-00000000f013', 'petites-annonces', 'Petites annonces', 'communaute',
   'Matériel, fonds de commerce, recherche de poste.',
   $c$Un four à vendre, un pétrin à reprendre, une pizzeria à céder, un pizzaiolo qui cherche une place : les annonces entre professionnels, sans intermédiaire. Pour recruter, passe par la section Emploi.$c$, 13, false),
  ('00000000-0000-0000-0000-00000000f014', 'le-blog-en-discussion', 'Le blog en discussion', 'communaute',
   'Chaque article du blog Forneria a son fil ici.',
   $c$Les articles du blog Forneria, ouverts à la discussion : une expérience différente, un désaccord, une question que l'article n'a pas traitée. C'est ici que ça se passe.$c$, 14, true),
  ('00000000-0000-0000-0000-00000000f015', 'la-pause', 'La pause', 'communaute',
   'Fin de service, coups de gueule, anecdotes clients.',
   $c$Le comptoir après le service. On y souffle, on y râle, on y raconte le client qui voulait une pizza sans pâte. Tout ce qui ne rentre pas ailleurs a sa place ici.$c$, 15, false)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 3. Sujets et messages
-- ----------------------------------------------------------------------------

create table if not exists public.forum_topic (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.forum_category(id) on delete restrict,
  author_id uuid not null references public.forum_member(id) on delete restrict,
  -- Unique GLOBALEMENT : l'URL canonique est /forum/<rubrique>/<slug>, et une
  -- mauvaise rubrique dans l'URL redirige (308) vers la bonne.
  slug text not null unique,
  title text not null check (char_length(title) between 8 and 160),
  status text not null default 'visible' check (status in ('visible','hidden','deleted')),
  is_locked boolean not null default false,
  is_pinned boolean not null default false,
  -- Le fil d'un article du blog (un sujet par article, créé par le système).
  blog_post_id uuid unique references public.blog_post(id) on delete set null,
  first_post_id uuid,
  accepted_post_id uuid,
  -- Messages visibles hors ouverture, tenus par trigger.
  replies_count integer not null default 0,
  views_count integer not null default 0,
  last_post_at timestamptz not null default now(),
  last_post_member_id uuid references public.forum_member(id) on delete set null,
  search tsvector generated always as (to_tsvector('french', coalesce(title, ''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists forum_topic_listing_idx
  on public.forum_topic (category_id, is_pinned desc, last_post_at desc) where status = 'visible';
create index if not exists forum_topic_recent_idx
  on public.forum_topic (last_post_at desc) where status = 'visible';
create index if not exists forum_topic_author_idx on public.forum_topic (author_id, created_at desc);
create index if not exists forum_topic_search_idx on public.forum_topic using gin (search);

create table if not exists public.forum_post (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.forum_topic(id) on delete cascade,
  author_id uuid not null references public.forum_member(id) on delete restrict,
  reply_to_post_id uuid references public.forum_post(id) on delete set null,
  -- 0 = message d'ouverture. Posé par trigger, jamais par l'application.
  position integer not null default 0,
  body_html text not null check (char_length(body_html) <= 40000),
  -- Texte nu (sorti du sanitizer) : extraits, description SEO, recherche.
  body_text text not null default '',
  status text not null default 'visible' check (status in ('visible','hidden','deleted')),
  likes_count integer not null default 0,
  edited_at timestamptz,
  moderated_by uuid references public.forum_member(id) on delete set null,
  moderation_note text,
  search tsvector generated always as (to_tsvector('french', coalesce(body_text, ''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, position)
);

create index if not exists forum_post_author_idx on public.forum_post (author_id, created_at desc);
create index if not exists forum_post_search_idx on public.forum_post using gin (search);

alter table public.forum_topic
  drop constraint if exists forum_topic_first_post_fk,
  add constraint forum_topic_first_post_fk
    foreign key (first_post_id) references public.forum_post(id) on delete set null;
alter table public.forum_topic
  drop constraint if exists forum_topic_accepted_post_fk,
  add constraint forum_topic_accepted_post_fk
    foreign key (accepted_post_id) references public.forum_post(id) on delete set null;

-- ----------------------------------------------------------------------------
-- 4. Likes, suivis, signalements
-- ----------------------------------------------------------------------------

create table if not exists public.forum_post_like (
  post_id uuid references public.forum_post(id) on delete cascade,
  member_id uuid references public.forum_member(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, member_id)
);

create table if not exists public.forum_topic_follow (
  topic_id uuid references public.forum_topic(id) on delete cascade,
  member_id uuid references public.forum_member(id) on delete cascade,
  -- Anti-rafale : au plus un email par sujet et par membre toutes les 2 h.
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (topic_id, member_id)
);

create table if not exists public.forum_report (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.forum_post(id) on delete cascade,
  reporter_id uuid not null references public.forum_member(id) on delete cascade,
  reason text not null check (reason in ('spam','abuse','offtopic','other')),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolved_by uuid references public.forum_member(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);

create index if not exists forum_report_open_idx on public.forum_report (status, created_at desc);

-- ----------------------------------------------------------------------------
-- 5. Cohérence : compteurs, position, verrous, quotas (triggers)
-- ----------------------------------------------------------------------------

-- « Utilisateur final » = requête PostgREST anon/authenticated. Tout le reste
-- (service role, fonctions security definer qui tournent en postgres) est de
-- confiance : c'est l'application ou un trigger qui écrit.
create or replace function public.forum_is_end_user()
returns boolean language sql stable as $$
  select current_user in ('anon', 'authenticated');
$$;
grant execute on function public.forum_is_end_user() to anon, authenticated, service_role;

create or replace function public.forum_recount_member(p_member uuid)
returns void language sql security definer set search_path = public as $$
  update forum_member m set
    posts_count = (select count(*) from forum_post p where p.author_id = m.id and p.status = 'visible'),
    topics_count = (select count(*) from forum_topic t where t.author_id = m.id and t.status = 'visible')
  where m.id = p_member;
$$;

create or replace function public.forum_recount_category(p_category uuid)
returns void language sql security definer set search_path = public as $$
  update forum_category c set
    topics_count = (select count(*) from forum_topic t where t.category_id = c.id and t.status = 'visible'),
    posts_count = (select count(*) from forum_post p join forum_topic t on t.id = p.topic_id
                    where t.category_id = c.id and t.status = 'visible' and p.status = 'visible'),
    last_post_at = (select max(t.last_post_at) from forum_topic t where t.category_id = c.id and t.status = 'visible')
  where c.id = p_category;
$$;

create or replace function public.forum_recount_topic(p_topic uuid)
returns void language sql security definer set search_path = public as $$
  update forum_topic t set
    replies_count = (select count(*) from forum_post p
                      where p.topic_id = t.id and p.position > 0 and p.status = 'visible'),
    first_post_id = (select p.id from forum_post p where p.topic_id = t.id and p.position = 0),
    last_post_at = coalesce((select max(p.created_at) from forum_post p
                              where p.topic_id = t.id and p.status = 'visible'), t.created_at),
    last_post_member_id = (select p.author_id from forum_post p
                            where p.topic_id = t.id and p.status = 'visible'
                            order by p.created_at desc limit 1)
  where t.id = p_topic;
$$;

grant execute on function public.forum_recount_member(uuid) to service_role;
grant execute on function public.forum_recount_category(uuid) to service_role;
grant execute on function public.forum_recount_topic(uuid) to service_role;

-- Sujet : quota d'ouverture.
create or replace function public.forum_topic_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.forum_rate_limit_ok(new.author_id, 'topic') then
    raise exception 'forum_rate_limited' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists forum_topic_before_insert on public.forum_topic;
create trigger forum_topic_before_insert
  before insert on public.forum_topic
  for each row execute function public.forum_topic_before_insert();

-- Message : position, verrou du sujet, quota.
create or replace function public.forum_post_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  t forum_topic%rowtype;
begin
  -- Verrouille le sujet : deux réponses simultanées ne se disputent pas la
  -- même position.
  select * into t from forum_topic where id = new.topic_id for update;
  if not found then
    raise exception 'forum_topic_missing' using errcode = 'P0001';
  end if;
  if public.forum_is_end_user() and not public.forum_is_moderator()
     and (t.is_locked or t.status <> 'visible') then
    raise exception 'forum_topic_locked' using errcode = 'P0001';
  end if;
  if not public.forum_rate_limit_ok(new.author_id, 'post') then
    raise exception 'forum_rate_limited' using errcode = 'P0001';
  end if;
  select coalesce(max(position), -1) + 1 into new.position from forum_post where topic_id = new.topic_id;
  return new;
end $$;

drop trigger if exists forum_post_before_insert on public.forum_post;
create trigger forum_post_before_insert
  before insert on public.forum_post
  for each row execute function public.forum_post_before_insert();

-- Message écrit/masqué/supprimé : recomptes + auto-suivi du sujet.
create or replace function public.forum_post_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r forum_post%rowtype;
  cat uuid;
begin
  r := coalesce(new, old);
  perform public.forum_recount_topic(r.topic_id);
  perform public.forum_recount_member(r.author_id);
  select category_id into cat from forum_topic where id = r.topic_id;
  if cat is not null then perform public.forum_recount_category(cat); end if;
  if tg_op = 'INSERT' then
    insert into forum_topic_follow (topic_id, member_id)
    select new.topic_id, new.author_id
     where exists (select 1 from forum_member where id = new.author_id and user_id is not null)
    on conflict do nothing;
  end if;
  return null;
end $$;

drop trigger if exists forum_post_after_write on public.forum_post;
create trigger forum_post_after_write
  after insert or delete or update of status, author_id on public.forum_post
  for each row execute function public.forum_post_after_write();

-- Sujet créé/masqué/déplacé : recomptes de rubrique(s) et de l'auteur.
create or replace function public.forum_topic_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.forum_recount_category(new.category_id);
    perform public.forum_recount_member(new.author_id);
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    if tg_op = 'DELETE' or old.category_id <> new.category_id then
      perform public.forum_recount_category(old.category_id);
    end if;
    if tg_op = 'DELETE' then perform public.forum_recount_member(old.author_id); end if;
  end if;
  return null;
end $$;

drop trigger if exists forum_topic_after_write on public.forum_topic;
create trigger forum_topic_after_write
  after insert or delete or update of status, category_id, author_id, last_post_at on public.forum_topic
  for each row execute function public.forum_topic_after_write();

create or replace function public.forum_post_like_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
begin
  pid := coalesce(new.post_id, old.post_id);
  update forum_post set likes_count = (select count(*) from forum_post_like where post_id = pid) where id = pid;
  return null;
end $$;

drop trigger if exists forum_post_like_after_write on public.forum_post_like;
create trigger forum_post_like_after_write
  after insert or delete on public.forum_post_like
  for each row execute function public.forum_post_like_after_write();

-- Gardes BEFORE UPDATE : ce qu'un utilisateur final (non modérateur) a le
-- droit de changer sur SES lignes — tout le reste est protégé.
create or replace function public.forum_topic_guard_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.forum_is_end_user() or public.forum_is_moderator() then return new; end if;
  if new.category_id <> old.category_id or new.author_id <> old.author_id or new.slug <> old.slug
     or new.is_locked <> old.is_locked or new.is_pinned <> old.is_pinned
     or new.blog_post_id is distinct from old.blog_post_id
     or new.first_post_id is distinct from old.first_post_id
     or new.replies_count <> old.replies_count or new.views_count <> old.views_count
     or new.last_post_at <> old.last_post_at
     or new.last_post_member_id is distinct from old.last_post_member_id
     or new.created_at <> old.created_at then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  if new.status <> old.status and not (old.status = 'visible' and new.status = 'deleted' and old.replies_count = 0) then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  if new.accepted_post_id is distinct from old.accepted_post_id and new.accepted_post_id is not null
     and not exists (select 1 from forum_post where id = new.accepted_post_id and topic_id = new.id
                       and position > 0 and status = 'visible') then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists forum_topic_guard_update on public.forum_topic;
create trigger forum_topic_guard_update
  before update on public.forum_topic
  for each row execute function public.forum_topic_guard_update();

create or replace function public.forum_post_guard_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.forum_is_end_user() or public.forum_is_moderator() then return new; end if;
  if new.topic_id <> old.topic_id or new.author_id <> old.author_id
     or new.reply_to_post_id is distinct from old.reply_to_post_id
     or new.position <> old.position or new.likes_count <> old.likes_count
     or new.moderated_by is distinct from old.moderated_by
     or new.moderation_note is distinct from old.moderation_note
     or new.created_at <> old.created_at then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  if new.status <> old.status and not (old.status = 'visible' and new.status = 'deleted') then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  if new.body_html <> old.body_html or new.body_text <> old.body_text then
    if old.created_at < now() - interval '30 minutes' then
      raise exception 'forum_edit_window_closed' using errcode = 'P0001';
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;

drop trigger if exists forum_post_guard_update on public.forum_post;
create trigger forum_post_guard_update
  before update on public.forum_post
  for each row execute function public.forum_post_guard_update();

create or replace function public.forum_member_guard_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.forum_is_end_user() or public.forum_is_moderator() then return new; end if;
  if new.id <> old.id or new.user_id is distinct from old.user_id or new.username <> old.username
     or new.is_staff <> old.is_staff or new.is_banned <> old.is_banned
     or new.posts_count <> old.posts_count or new.topics_count <> old.topics_count
     or new.created_at <> old.created_at then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists forum_member_guard_update on public.forum_member;
create trigger forum_member_guard_update
  before update on public.forum_member
  for each row execute function public.forum_member_guard_update();

-- Compteur de vues : appelé par un beacon client (anon compris) une fois par
-- session et par sujet. Jamais un motif de revalidation ISR.
create or replace function public.forum_topic_touch_views(p_topic uuid)
returns void language sql security definer set search_path = public as $$
  update forum_topic set views_count = views_count + 1 where id = p_topic and status = 'visible';
$$;
grant execute on function public.forum_topic_touch_views(uuid) to anon, authenticated, service_role;

drop trigger if exists forum_member_updated_at on public.forum_member;
create trigger forum_member_updated_at before update on public.forum_member
  for each row execute function update_updated_at_column();
drop trigger if exists forum_member_private_updated_at on public.forum_member_private;
create trigger forum_member_private_updated_at before update on public.forum_member_private
  for each row execute function update_updated_at_column();
drop trigger if exists forum_category_updated_at on public.forum_category;
create trigger forum_category_updated_at before update on public.forum_category
  for each row execute function update_updated_at_column();
drop trigger if exists forum_topic_updated_at on public.forum_topic;
create trigger forum_topic_updated_at before update on public.forum_topic
  for each row execute function update_updated_at_column();
drop trigger if exists forum_post_updated_at on public.forum_post;
create trigger forum_post_updated_at before update on public.forum_post
  for each row execute function update_updated_at_column();

-- ----------------------------------------------------------------------------
-- 6. RLS — forum
-- ----------------------------------------------------------------------------

alter table public.forum_member enable row level security;
alter table public.forum_member_private enable row level security;
alter table public.forum_category enable row level security;
alter table public.forum_topic enable row level security;
alter table public.forum_post enable row level security;
alter table public.forum_post_like enable row level security;
alter table public.forum_topic_follow enable row level security;
alter table public.forum_report enable row level security;

drop policy if exists forum_member_select on public.forum_member;
create policy forum_member_select on public.forum_member for select using (true);
drop policy if exists forum_member_insert on public.forum_member;
create policy forum_member_insert on public.forum_member for insert to authenticated
  with check (user_id = auth.uid() and not is_staff and not is_banned);
drop policy if exists forum_member_update on public.forum_member;
create policy forum_member_update on public.forum_member for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists forum_member_private_all on public.forum_member_private;
create policy forum_member_private_all on public.forum_member_private for all to authenticated
  using (member_id = (select public.forum_member_id()))
  with check (member_id = (select public.forum_member_id()));

drop policy if exists forum_category_select on public.forum_category;
create policy forum_category_select on public.forum_category for select using (true);

drop policy if exists forum_topic_select on public.forum_topic;
create policy forum_topic_select on public.forum_topic for select
  using (status = 'visible'
      or author_id = (select public.forum_member_id())
      or (select public.forum_is_moderator()));
drop policy if exists forum_topic_insert on public.forum_topic;
create policy forum_topic_insert on public.forum_topic for insert to authenticated
  with check (
    author_id = (select public.forum_member_id())
    and (select public.forum_can_post())
    and exists (select 1 from forum_category c where c.id = category_id
                  and (not c.is_locked or (select public.forum_is_moderator())))
  );
drop policy if exists forum_topic_update on public.forum_topic;
create policy forum_topic_update on public.forum_topic for update to authenticated
  using (author_id = (select public.forum_member_id()) and status = 'visible')
  with check (author_id = (select public.forum_member_id()));

drop policy if exists forum_post_select on public.forum_post;
create policy forum_post_select on public.forum_post for select
  using (status = 'visible'
      or author_id = (select public.forum_member_id())
      or (select public.forum_is_moderator()));
drop policy if exists forum_post_insert on public.forum_post;
create policy forum_post_insert on public.forum_post for insert to authenticated
  with check (
    author_id = (select public.forum_member_id())
    and (select public.forum_can_post())
    and exists (select 1 from forum_topic t where t.id = topic_id and t.status = 'visible'
                  and (not t.is_locked or (select public.forum_is_moderator())))
  );
drop policy if exists forum_post_update on public.forum_post;
create policy forum_post_update on public.forum_post for update to authenticated
  using (author_id = (select public.forum_member_id()) and status = 'visible')
  with check (author_id = (select public.forum_member_id()));

drop policy if exists forum_post_like_select on public.forum_post_like;
create policy forum_post_like_select on public.forum_post_like for select to authenticated
  using (member_id = (select public.forum_member_id()));
drop policy if exists forum_post_like_insert on public.forum_post_like;
create policy forum_post_like_insert on public.forum_post_like for insert to authenticated
  with check (member_id = (select public.forum_member_id()) and (select public.forum_can_post()));
drop policy if exists forum_post_like_delete on public.forum_post_like;
create policy forum_post_like_delete on public.forum_post_like for delete to authenticated
  using (member_id = (select public.forum_member_id()));

drop policy if exists forum_topic_follow_select on public.forum_topic_follow;
create policy forum_topic_follow_select on public.forum_topic_follow for select to authenticated
  using (member_id = (select public.forum_member_id()));
drop policy if exists forum_topic_follow_insert on public.forum_topic_follow;
create policy forum_topic_follow_insert on public.forum_topic_follow for insert to authenticated
  with check (member_id = (select public.forum_member_id()) and (select public.forum_can_post()));
drop policy if exists forum_topic_follow_delete on public.forum_topic_follow;
create policy forum_topic_follow_delete on public.forum_topic_follow for delete to authenticated
  using (member_id = (select public.forum_member_id()));

drop policy if exists forum_report_insert on public.forum_report;
create policy forum_report_insert on public.forum_report for insert to authenticated
  with check (reporter_id = (select public.forum_member_id()) and (select public.forum_can_post()));
drop policy if exists forum_report_select on public.forum_report;
create policy forum_report_select on public.forum_report for select
  using ((select public.forum_is_moderator()));

-- ----------------------------------------------------------------------------
-- 7. Emploi — offres et candidatures
-- ----------------------------------------------------------------------------

create table if not exists public.forum_job_offer (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.forum_member(id) on delete restrict,
  status text not null default 'open' check (status in ('open','filled','expired','hidden')),
  -- <poste>-<ville>-<dept>-<6 premiers caractères de l'id> : unique par
  -- construction, jamais régénéré après édition.
  slug text not null unique,
  title text not null check (char_length(title) between 8 and 120),
  role text not null check (role in ('pizzaiolo','pizzaiolo_confirme','commis','apprenti','livreur','serveur','manager','autre')),
  contract text not null check (contract in ('cdi','cdd','extra_saison','apprentissage','temps_partiel','autre')),
  work_time text not null default '',
  salary_min numeric(8,2),
  salary_max numeric(8,2),
  salary_period text not null default 'month' check (salary_period in ('month','hour','year')),
  salary_gross boolean not null default true,
  pizzeria_name text not null check (char_length(pizzeria_name) between 2 and 120),
  pizzeria_website text,
  logo_url text,
  address_line text,
  city text not null check (char_length(city) between 1 and 120),
  postal_code text not null check (postal_code ~ '^[0-9]{5}$'),
  department text generated always as (left(postal_code, 2)) stored,
  description_html text not null check (char_length(description_html) <= 20000),
  description_text text not null default '',
  starts_at date,
  published_at timestamptz not null default now(),
  valid_through timestamptz not null default (now() + interval '30 days'),
  filled_at timestamptz,
  reminder_sent_at timestamptz,
  views_count integer not null default 0,
  applications_count integer not null default 0,
  contact_mode text not null default 'form' check (contact_mode in ('form','phone','email','both')),
  contact_phone text,
  contact_email text,
  search tsvector generated always as (to_tsvector('french',
    coalesce(title, '') || ' ' || coalesce(pizzeria_name, '') || ' ' || coalesce(city, '') || ' ' || coalesce(description_text, ''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (salary_min is null or salary_max is null or salary_min <= salary_max)
);

create index if not exists forum_job_offer_open_idx
  on public.forum_job_offer (department, published_at desc) where status = 'open';
create index if not exists forum_job_offer_member_idx on public.forum_job_offer (member_id, created_at desc);
create index if not exists forum_job_offer_search_idx on public.forum_job_offer using gin (search);

create table if not exists public.forum_job_application (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.forum_job_offer(id) on delete cascade,
  candidate_name text not null check (char_length(candidate_name) between 2 and 120),
  candidate_email text not null,
  candidate_phone text,
  message text not null default '' check (char_length(message) <= 4000),
  -- Chemin dans pizzeria-private : forum/cv/<offre>/<candidature>.pdf
  cv_path text,
  status text not null default 'new' check (status in ('new','seen','contacted','declined')),
  ip_hash text,
  email_hash text,
  created_at timestamptz not null default now(),
  unique (offer_id, email_hash)
);

create index if not exists forum_job_application_offer_idx on public.forum_job_application (offer_id, created_at desc);
create index if not exists forum_job_application_email_idx on public.forum_job_application (email_hash, created_at desc);
create index if not exists forum_job_application_ip_idx on public.forum_job_application (ip_hash, created_at desc);

-- Quota : 5 offres ouvertes par membre (le staff n'est pas limité).
create or replace function public.forum_job_offer_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m forum_member%rowtype;
  open_count integer;
begin
  select * into m from forum_member where id = new.member_id;
  if not found or m.is_banned then
    raise exception 'forum_banned' using errcode = 'P0001';
  end if;
  if not m.is_staff then
    select count(*) into open_count from forum_job_offer where member_id = new.member_id and status = 'open';
    if open_count >= 5 then
      raise exception 'forum_job_quota' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists forum_job_offer_before_insert on public.forum_job_offer;
create trigger forum_job_offer_before_insert
  before insert on public.forum_job_offer
  for each row execute function public.forum_job_offer_before_insert();

-- Un recruteur ne touche ni au propriétaire, ni au slug, ni aux compteurs ;
-- il ne bascule qu'entre ouverte et pourvue, et prolonge d'au plus 31 jours.
create or replace function public.forum_job_offer_guard_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.forum_is_end_user() or public.forum_is_moderator() then return new; end if;
  if new.member_id <> old.member_id or new.slug <> old.slug
     or new.published_at <> old.published_at
     or new.views_count <> old.views_count or new.applications_count <> old.applications_count
     or new.created_at <> old.created_at then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  if new.status not in ('open', 'filled') then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  if new.valid_through > now() + interval '31 days' then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  if new.status = 'open' and old.status <> 'open' then
    new.reminder_sent_at := null;
    new.filled_at := null;
  end if;
  if new.status = 'filled' and old.status <> 'filled' then
    new.filled_at := now();
  end if;
  return new;
end $$;

drop trigger if exists forum_job_offer_guard_update on public.forum_job_offer;
create trigger forum_job_offer_guard_update
  before update on public.forum_job_offer
  for each row execute function public.forum_job_offer_guard_update();

create or replace function public.forum_job_application_guard_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.forum_is_end_user() or public.forum_is_moderator() then return new; end if;
  if new.offer_id <> old.offer_id or new.candidate_name <> old.candidate_name
     or new.candidate_email <> old.candidate_email
     or new.candidate_phone is distinct from old.candidate_phone
     or new.message <> old.message or new.cv_path is distinct from old.cv_path
     or new.ip_hash is distinct from old.ip_hash or new.email_hash is distinct from old.email_hash
     or new.created_at <> old.created_at then
    raise exception 'forum_protected_column' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists forum_job_application_guard_update on public.forum_job_application;
create trigger forum_job_application_guard_update
  before update on public.forum_job_application
  for each row execute function public.forum_job_application_guard_update();

create or replace function public.forum_job_application_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  oid uuid;
begin
  oid := coalesce(new.offer_id, old.offer_id);
  update forum_job_offer set applications_count = (select count(*) from forum_job_application where offer_id = oid)
   where id = oid;
  return null;
end $$;

drop trigger if exists forum_job_application_after_write on public.forum_job_application;
create trigger forum_job_application_after_write
  after insert or delete on public.forum_job_application
  for each row execute function public.forum_job_application_after_write();

drop trigger if exists forum_job_offer_updated_at on public.forum_job_offer;
create trigger forum_job_offer_updated_at before update on public.forum_job_offer
  for each row execute function update_updated_at_column();

alter table public.forum_job_offer enable row level security;
alter table public.forum_job_application enable row level security;

drop policy if exists forum_job_offer_select on public.forum_job_offer;
create policy forum_job_offer_select on public.forum_job_offer for select
  using ((status = 'open' and valid_through >= now())
      or member_id = (select public.forum_member_id())
      or (select public.forum_is_moderator()));
drop policy if exists forum_job_offer_insert on public.forum_job_offer;
create policy forum_job_offer_insert on public.forum_job_offer for insert to authenticated
  with check (member_id = (select public.forum_member_id()) and (select public.forum_can_post()));
drop policy if exists forum_job_offer_update on public.forum_job_offer;
create policy forum_job_offer_update on public.forum_job_offer for update to authenticated
  using (member_id = (select public.forum_member_id()))
  with check (member_id = (select public.forum_member_id()));

-- Candidatures : AUCUNE policy insert — elles arrivent sans compte, par une
-- action serveur (validation, captcha, quotas) en service role.
drop policy if exists forum_job_application_select on public.forum_job_application;
create policy forum_job_application_select on public.forum_job_application for select to authenticated
  using (exists (select 1 from forum_job_offer o where o.id = offer_id and o.member_id = (select public.forum_member_id()))
      or (select public.forum_is_moderator()));
drop policy if exists forum_job_application_update on public.forum_job_application;
create policy forum_job_application_update on public.forum_job_application for update to authenticated
  using (exists (select 1 from forum_job_offer o where o.id = offer_id and o.member_id = (select public.forum_member_id())))
  with check (exists (select 1 from forum_job_offer o where o.id = offer_id and o.member_id = (select public.forum_member_id())));
-- Droit du recruteur d'effacer une candidature (RGPD).
drop policy if exists forum_job_application_delete on public.forum_job_application;
create policy forum_job_application_delete on public.forum_job_application for delete to authenticated
  using (exists (select 1 from forum_job_offer o where o.id = offer_id and o.member_id = (select public.forum_member_id())));

-- ----------------------------------------------------------------------------
-- 8. Privilèges de table (explicites : cf. incident REVOKE)
-- ----------------------------------------------------------------------------

grant select on public.forum_member, public.forum_category, public.forum_topic, public.forum_post,
  public.forum_job_offer to anon, authenticated;
grant insert, update on public.forum_member, public.forum_topic, public.forum_post, public.forum_job_offer
  to authenticated;
grant select, insert, update, delete on public.forum_member_private, public.forum_post_like,
  public.forum_topic_follow, public.forum_job_application to authenticated;
grant select, insert on public.forum_report to authenticated;
grant all on public.forum_member, public.forum_member_private, public.forum_category, public.forum_topic,
  public.forum_post, public.forum_post_like, public.forum_topic_follow, public.forum_report,
  public.forum_job_offer, public.forum_job_application to service_role;

-- ----------------------------------------------------------------------------
-- 9. Storage — les droits d'écriture reviennent aux comptes pizzeria
-- ----------------------------------------------------------------------------

create or replace function public.is_pizzaiolo_account()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
       exists (select 1 from pizzeria where owner_id = auth.uid())
    or exists (select 1 from pizzeria_member where user_id = auth.uid() and status = 'active')
    or public.is_platform_admin()
  );
$$;
grant execute on function public.is_pizzaiolo_account() to anon, authenticated, service_role;

drop policy if exists "media_auth_insert" on storage.objects;
create policy "media_auth_insert" on storage.objects for insert
  with check (bucket_id = 'pizzeria-media' and public.is_pizzaiolo_account());
drop policy if exists "media_auth_update" on storage.objects;
create policy "media_auth_update" on storage.objects for update
  using (bucket_id = 'pizzeria-media' and public.is_pizzaiolo_account());
drop policy if exists "media_auth_delete" on storage.objects;
create policy "media_auth_delete" on storage.objects for delete
  using (bucket_id = 'pizzeria-media' and public.is_pizzaiolo_account());

-- Le préfixe forum/ du bucket privé (CV des candidats) n'est lisible que par
-- le service role : la route de téléchargement vérifie que le demandeur est
-- le recruteur de l'offre.
drop policy if exists "private_auth_read" on storage.objects;
create policy "private_auth_read" on storage.objects for select
  using (bucket_id = 'pizzeria-private' and public.is_pizzaiolo_account()
         and split_part(name, '/', 1) <> 'forum');
drop policy if exists "private_auth_insert" on storage.objects;
create policy "private_auth_insert" on storage.objects for insert
  with check (bucket_id = 'pizzeria-private' and public.is_pizzaiolo_account()
              and split_part(name, '/', 1) <> 'forum');
drop policy if exists "private_auth_update" on storage.objects;
create policy "private_auth_update" on storage.objects for update
  using (bucket_id = 'pizzeria-private' and public.is_pizzaiolo_account()
         and split_part(name, '/', 1) <> 'forum');
drop policy if exists "private_auth_delete" on storage.objects;
create policy "private_auth_delete" on storage.objects for delete
  using (bucket_id = 'pizzeria-private' and public.is_pizzaiolo_account()
         and split_part(name, '/', 1) <> 'forum');
