-- Forneria — sites démo explicites (pizzeria.is_demo) + accès admin universel.
--
-- Jusqu'ici « admin plateforme » n'existait que côté app (env
-- PLATFORM_ADMIN_EMAILS) : les démos étaient captées par le PREMIER admin à
-- ouvrir son dashboard (claimOrphanPizzerias), les autres n'y avaient plus
-- accès, et personne ne pouvait dépanner le dashboard d'un client. Cette
-- migration donne un miroir en base à l'env var (table platform_admin,
-- synchronisée à l'ouverture du dashboard par syncPlatformAdminAccess) et
-- étend RLS : un admin lit et modifie n'importe quelle pizzeria — démo ou
-- cliente. La classification démo/client cesse d'être une heuristique
-- (owner NULL ou owner admin) : is_demo fait foi, éditable depuis la page
-- admin /dashboard/sites.

-- 1) is_demo — les 5 vitrines seedées (ids déterministes) sont des démos.
--    Les autres démos créées à la main se marquent via le toggle de la page Sites.
alter table public.pizzeria add column is_demo boolean not null default false;

update public.pizzeria set is_demo = true where id in (
  '00000000-0000-0000-0000-0000000000aa', -- bella-napoli
  '00000000-0000-0000-0000-0000000000ab', -- smash-club
  '00000000-0000-0000-0000-0000000000ac', -- la-taqueria
  '00000000-0000-0000-0000-0000000000ad', -- bao-wok
  '00000000-0000-0000-0000-0000000000ae'  -- racines
);

-- 2) Miroir en base de PLATFORM_ADMIN_EMAILS. RLS activé SANS policy =
--    deny-all pour anon/authenticated ; écritures service role uniquement
--    (même posture que prospect_invite / email_outbox). La lecture RLS passe
--    par la fonction SECURITY DEFINER ci-dessous.
create table public.platform_admin (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admin enable row level security;

-- 3) L'utilisateur courant est-il admin plateforme ? Court-circuit sur
--    auth.uid() is null : la vitrine publique (anon) ne paie jamais le lookup.
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from platform_admin where user_id = auth.uid());
$$;
-- EXECUTE explicite (séquelle de l'incident REVOKE, cf. 20260707130000).
grant execute on function public.is_platform_admin() to anon, authenticated, service_role;

-- 4) owns_pizzeria étendue : TOUTES les policies des tables tenant
--    (menu_item, team_member, pizza_order, reservation, review…) passent par
--    elle — l'admin obtient lecture/écriture partout d'un coup.
create or replace function public.owns_pizzeria(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pizzeria where id = pid and owner_id = auth.uid())
      or public.is_platform_admin();
$$;

-- 5) Policies directes de pizzeria. (select is_platform_admin()) = InitPlan,
--    évalué une fois par requête et pas par ligne. Le WITH CHECK admin est
--    volontairement large : il autorise l'admin à modifier une ligne dont
--    l'owner n'est pas lui (et techniquement à changer owner_id — acceptable,
--    l'app a déjà le service role pour ça). insert/delete inchangées :
--    l'admin crée ses démos sous son propre owner_id et la suppression passe
--    par deletePizzeria (service role).
drop policy "pizzeria_select" on public.pizzeria;
create policy "pizzeria_select" on public.pizzeria for select
  using (published or owner_id = auth.uid() or (select public.is_platform_admin()));

drop policy "pizzeria_update" on public.pizzeria;
create policy "pizzeria_update" on public.pizzeria for update
  using (owner_id = auth.uid() or (select public.is_platform_admin()))
  with check (owner_id = auth.uid() or (select public.is_platform_admin()));
