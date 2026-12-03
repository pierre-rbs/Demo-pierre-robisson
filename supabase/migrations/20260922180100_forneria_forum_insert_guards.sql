-- ----------------------------------------------------------------------------
-- Forneria — forum : ce qu'un utilisateur final ne fixe pas lui-même à
-- l'INSERTION.
--
-- La migration 20260922180000 protège les colonnes sensibles à la mise à jour
-- (gardes BEFORE UPDATE) mais laissait un membre insérer un sujet déjà
-- épinglé, un message déjà « modéré », une offre déjà publiée depuis un mois
-- ou un compte avec des compteurs de fantaisie. Les policies RLS ne
-- regardent pas ces colonnes ; ce sont les triggers d'insertion qui les
-- remettent à leur valeur de naissance quand l'auteur est un utilisateur
-- final (PostgREST anon/authenticated) et pas un modérateur. Le service
-- role (seed, pont blog, admin) garde la main sur tout.
-- ----------------------------------------------------------------------------

create or replace function public.forum_member_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.forum_is_end_user() then
    new.is_staff := false;
    new.is_banned := false;
    new.posts_count := 0;
    new.topics_count := 0;
    new.last_seen_at := null;
    new.created_at := now();
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists forum_member_before_insert on public.forum_member;
create trigger forum_member_before_insert
  before insert on public.forum_member
  for each row execute function public.forum_member_before_insert();

create or replace function public.forum_topic_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.forum_is_end_user() and not public.forum_is_moderator() then
    new.status := 'visible';
    new.is_locked := false;
    new.is_pinned := false;
    new.blog_post_id := null;
    new.first_post_id := null;
    new.accepted_post_id := null;
    new.replies_count := 0;
    new.views_count := 0;
    new.last_post_member_id := null;
    new.last_post_at := now();
    new.created_at := now();
    new.updated_at := now();
  end if;
  if not public.forum_rate_limit_ok(new.author_id, 'topic') then
    raise exception 'forum_rate_limited' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.forum_post_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  t forum_topic%rowtype;
begin
  if public.forum_is_end_user() and not public.forum_is_moderator() then
    new.status := 'visible';
    new.likes_count := 0;
    new.edited_at := null;
    new.moderated_by := null;
    new.moderation_note := null;
    new.created_at := now();
    new.updated_at := now();
  end if;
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

create or replace function public.forum_job_offer_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m forum_member%rowtype;
  open_count integer;
begin
  if public.forum_is_end_user() and not public.forum_is_moderator() then
    new.status := 'open';
    new.published_at := now();
    new.valid_through := now() + interval '30 days';
    new.filled_at := null;
    new.reminder_sent_at := null;
    new.views_count := 0;
    new.applications_count := 0;
    new.created_at := now();
    new.updated_at := now();
  end if;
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
