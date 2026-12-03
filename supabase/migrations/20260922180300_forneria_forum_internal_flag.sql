-- ----------------------------------------------------------------------------
-- Forneria — forum : les recomptes internes passent les gardes.
--
-- Suite de 20260922180200 : une fois « utilisateur final » lu dans le JWT,
-- les gardes BEFORE UPDATE voient AUSSI les mises à jour que les triggers
-- font pour le compte de cet utilisateur (compteurs de sujet, de rubrique,
-- de membre, likes, candidatures, vues) — et les refusent, puisque ce sont
-- précisément des colonnes protégées. Un réglage de transaction
-- (forneria.forum_internal) posé par chaque fonction de recompte, le temps
-- de sa propre écriture, dit aux gardes que l'écriture vient de la base et
-- non de PostgREST. set_config n'est pas atteignable depuis PostgREST.
-- ----------------------------------------------------------------------------

create or replace function public.forum_is_end_user()
returns boolean language sql stable as $$
  select coalesce(auth.role(), '') in ('anon', 'authenticated')
     and coalesce(current_setting('forneria.forum_internal', true), 'off') <> 'on';
$$;

create or replace function public.forum_recount_member(p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('forneria.forum_internal', 'on', true);
  update forum_member m set
    posts_count = (select count(*) from forum_post p where p.author_id = m.id and p.status = 'visible'),
    topics_count = (select count(*) from forum_topic t where t.author_id = m.id and t.status = 'visible')
  where m.id = p_member;
  perform set_config('forneria.forum_internal', 'off', true);
end $$;

create or replace function public.forum_recount_category(p_category uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('forneria.forum_internal', 'on', true);
  update forum_category c set
    topics_count = (select count(*) from forum_topic t where t.category_id = c.id and t.status = 'visible'),
    posts_count = (select count(*) from forum_post p join forum_topic t on t.id = p.topic_id
                    where t.category_id = c.id and t.status = 'visible' and p.status = 'visible'),
    last_post_at = (select max(t.last_post_at) from forum_topic t where t.category_id = c.id and t.status = 'visible')
  where c.id = p_category;
  perform set_config('forneria.forum_internal', 'off', true);
end $$;

create or replace function public.forum_recount_topic(p_topic uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('forneria.forum_internal', 'on', true);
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
  perform set_config('forneria.forum_internal', 'off', true);
end $$;

create or replace function public.forum_post_like_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
begin
  pid := coalesce(new.post_id, old.post_id);
  perform set_config('forneria.forum_internal', 'on', true);
  update forum_post set likes_count = (select count(*) from forum_post_like where post_id = pid) where id = pid;
  perform set_config('forneria.forum_internal', 'off', true);
  return null;
end $$;

create or replace function public.forum_job_application_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  oid uuid;
begin
  oid := coalesce(new.offer_id, old.offer_id);
  perform set_config('forneria.forum_internal', 'on', true);
  update forum_job_offer set applications_count = (select count(*) from forum_job_application where offer_id = oid)
   where id = oid;
  perform set_config('forneria.forum_internal', 'off', true);
  return null;
end $$;

create or replace function public.forum_topic_touch_views(p_topic uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('forneria.forum_internal', 'on', true);
  update forum_topic set views_count = views_count + 1 where id = p_topic and status = 'visible';
  perform set_config('forneria.forum_internal', 'off', true);
end $$;
