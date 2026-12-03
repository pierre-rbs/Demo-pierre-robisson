-- Sessions par appareil : miroir enrichi de auth.sessions (géoloc, dernière
-- activité) + historique des connexions révoquées/expirées (auth.sessions perd
-- ses lignes à la révocation/expiration). Tout l'accès passe par des RPC
-- security definer ancrées sur auth.uid() / auth.jwt()->>'session_id'.

create table public.device_session (
  id uuid primary key, -- = auth.sessions.id
  user_id uuid not null references auth.users (id) on delete cascade,
  user_agent text,
  ip text,
  city text,
  region text,
  country text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index device_session_user_idx on public.device_session (user_id, last_seen_at desc);

-- Aucune policy : accès uniquement via les fonctions ci-dessous.
alter table public.device_session enable row level security;

-- Enregistre l'activité de la session courante (upsert throttlé à 5 min)
-- et purge l'historique mort de plus de 60 jours.
create or replace function public.touch_device_session(
  p_user_agent text,
  p_ip text,
  p_city text,
  p_region text,
  p_country text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
begin
  if v_uid is null or v_sid is null then return; end if;

  insert into public.device_session as d (id, user_id, user_agent, ip, city, region, country)
  values (v_sid, v_uid, p_user_agent, p_ip, p_city, p_region, p_country)
  on conflict (id) do update
    set last_seen_at = now(),
        user_agent = coalesce(excluded.user_agent, d.user_agent),
        ip         = coalesce(excluded.ip, d.ip),
        city       = coalesce(excluded.city, d.city),
        region     = coalesce(excluded.region, d.region),
        country    = coalesce(excluded.country, d.country)
    where d.last_seen_at < now() - interval '5 minutes';

  delete from public.device_session ds
   where ds.user_id = v_uid
     and ds.last_seen_at < now() - interval '60 days'
     and not exists (select 1 from auth.sessions s where s.id = ds.id);
end;
$$;

-- Sessions actives + historique du compte connecté. Le full join couvre les
-- sessions ouvertes avant cette feature (présentes dans auth.sessions mais
-- jamais "touchées").
create or replace function public.list_device_sessions()
returns table (
  id uuid,
  user_agent text,
  ip text,
  city text,
  region text,
  country text,
  created_at timestamptz,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  is_active boolean,
  is_current boolean
)
language sql security definer set search_path = ''
as $$
  select
    coalesce(d.id, s.id),
    coalesce(d.user_agent, s.user_agent),
    coalesce(d.ip, host(s.ip)),
    d.city,
    d.region,
    d.country,
    coalesce(d.created_at, s.created_at),
    coalesce(d.last_seen_at, s.updated_at),
    d.revoked_at,
    (s.id is not null),
    (coalesce(d.id, s.id) = nullif(auth.jwt()->>'session_id', '')::uuid)
  from public.device_session d
  full join auth.sessions s on s.id = d.id
  where coalesce(d.user_id, s.user_id) = auth.uid()
  order by coalesce(d.last_seen_at, s.updated_at) desc;
$$;

-- Déconnecte un appareil : supprimer la ligne auth.sessions invalide la
-- session (getUser → session_not_found, le middleware renvoie vers /login à
-- la prochaine navigation). Les refresh tokens suivent par cascade FK.
create or replace function public.revoke_device_session(p_session_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer;
begin
  if v_uid is null then return false; end if;
  delete from auth.sessions where id = p_session_id and user_id = v_uid;
  get diagnostics v_deleted = row_count;
  update public.device_session set revoked_at = now()
   where id = p_session_id and user_id = v_uid and revoked_at is null;
  return v_deleted > 0;
end;
$$;

-- Déconnecte tous les appareils sauf celui de la session courante.
create or replace function public.revoke_other_device_sessions()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  v_deleted integer;
begin
  if v_uid is null then return 0; end if;
  delete from auth.sessions where user_id = v_uid and id is distinct from v_sid;
  get diagnostics v_deleted = row_count;
  update public.device_session ds set revoked_at = now()
   where ds.user_id = v_uid
     and ds.id is distinct from v_sid
     and ds.revoked_at is null
     and not exists (select 1 from auth.sessions s where s.id = ds.id);
  return v_deleted;
end;
$$;

revoke execute on function public.touch_device_session(text, text, text, text, text) from public, anon;
revoke execute on function public.list_device_sessions() from public, anon;
revoke execute on function public.revoke_device_session(uuid) from public, anon;
revoke execute on function public.revoke_other_device_sessions() from public, anon;
grant execute on function public.touch_device_session(text, text, text, text, text) to authenticated;
grant execute on function public.list_device_sessions() to authenticated;
grant execute on function public.revoke_device_session(uuid) to authenticated;
grant execute on function public.revoke_other_device_sessions() to authenticated;
