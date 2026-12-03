-- Forneria — comptes collaborateurs : le pizzaiolo invite ses salariés.
--
-- Jusqu'ici un établissement n'avait qu'un compte, son propriétaire
-- (pizzeria.owner_id). Un serveur qui devait prendre une commande se
-- connectait donc avec les identifiants du patron — donc avec les stats, les
-- clés Stancer et le transfert de propriété au bout des doigts. Cette
-- migration ouvre l'établissement à des comptes salariés dont le propriétaire
-- coche, section par section, ce à quoi ils accèdent.
--
-- POSTURE : l'étanchéité est posée EN BASE, pas seulement dans l'interface.
-- Masquer une entrée de menu ne protège rien — le JWT d'un salarié parle à
-- PostgREST comme n'importe quel autre. Ce sont donc les policies qui portent
-- la règle, et l'interface ne fait que refléter ce que la base autorise déjà.
--
-- CHOIX STRUCTURANT : owns_pizzeria() n'est PAS touchée. Elle continue de dire
-- « propriétaire ou admin plateforme », et toute table qui l'utilise encore
-- reste donc fermée aux collaborateurs. C'est délibérément l'inverse du choix
-- fait pour l'admin plateforme (20260815130000) : là-bas, étendre la fonction
-- pivot ouvrait tout d'un coup, ce qui était le but ; ici, une table oubliée
-- doit REFUSER l'accès, pas l'accorder. Le défaut est fail-closed.

-- ----------------------------------------------------------------------------
-- 1. La table : l'invitation EST l'appartenance
-- ----------------------------------------------------------------------------
-- Le propriétaire coche les sections avant même que le compte du salarié
-- existe ; l'acceptation ne fait que renseigner user_id et accepted_at. Une
-- seule ligne raconte donc toute la vie du collaborateur, de l'invitation
-- envoyée au retrait. Forme reprise de owner_transfer (20260814120000) : token
-- base64url tiré côté Node, expiration, écritures en service role.
create table if not exists public.pizzeria_member (
  id uuid primary key default gen_random_uuid(),
  pizzeria_id uuid not null references public.pizzeria(id) on delete cascade,
  -- NULL tant que l'invitation dort : le salarié n'a pas encore de compte.
  user_id uuid references public.profiles(id) on delete cascade,
  email text not null,
  name text not null default '',
  -- Les identifiants de section sont ceux de src/lib/forneria/sections.ts
  -- (« menu », « commandes », « kds »… = les segments de route du dashboard).
  -- Volontairement pas d'enum : ajouter une section ne doit pas demander une
  -- migration, et parseSections() écarte côté app ce qu'elle ne connaît pas.
  sections text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  -- crypto.randomBytes(16).toString("base64url"), posé à l'invitation.
  token text unique,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  invited_by uuid references public.profiles(id) on delete set null
);

-- Un email par établissement : ré-inviter quelqu'un met à jour sa ligne.
create unique index if not exists pizzeria_member_email_idx on public.pizzeria_member (pizzeria_id, lower(email));
-- Et un compte ne peut pas être deux fois membre du même établissement.
create unique index if not exists pizzeria_member_user_idx on public.pizzeria_member (pizzeria_id, user_id)
  where user_id is not null;
-- Le lookup chaud : « à quels établissements ce compte a-t-il accès ? », fait
-- à chaque chargement du dashboard et par chaque appel de has_pizzeria_section.
create index if not exists pizzeria_member_active_idx on public.pizzeria_member (user_id) where status = 'active';

alter table public.pizzeria_member enable row level security;

-- Lecture : le propriétaire voit son équipe, le salarié voit sa propre ligne.
-- Écritures en service role uniquement (actions/staff.ts) — même posture que
-- owner_transfer et prospect_invite : le token ne doit jamais être modifiable
-- depuis un JWT, et les sections encore moins.
drop policy if exists "pizzeria_member_select" on public.pizzeria_member;
create policy "pizzeria_member_select" on public.pizzeria_member for select
  using (public.owns_pizzeria(pizzeria_id) or user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. Les prédicats
-- ----------------------------------------------------------------------------

-- L'ancienne sémantique de owns_pizzeria, sous un nom qui dit ce qu'elle fait.
-- Réservée à ce qu'un salarié ne doit jamais toucher, même « responsable ».
create or replace function public.is_pizzeria_owner(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pizzeria where id = pid and owner_id = auth.uid())
      or public.is_platform_admin();
$$;

-- Membre actif, quelles que soient ses sections : sert aux lectures qui ne
-- révèlent rien (la carte, l'équipe de la vitrine, la fiche établissement) mais
-- dont tout le back-office a besoin pour s'afficher.
create or replace function public.is_pizzeria_member(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (
       select 1 from pizzeria_member m
        where m.pizzeria_id = pid and m.user_id = auth.uid() and m.status = 'active'
     );
$$;

-- Le prédicat de droit. Variadique parce que plusieurs sections partagent une
-- même lecture : les commandes se lisent depuis Commandes, mais aussi depuis
-- Statistiques, Clients (le fichier client est agrégé des commandes et des
-- réservations, il n'a pas de table à lui) et l'écran cuisine.
-- `sections && sects` = intersection non vide, servie par l'index GIN implicite
-- du type text[] sur des tableaux de quelques éléments.
create or replace function public.has_pizzeria_section(pid uuid, variadic sects text[])
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_pizzeria_owner(pid)
      or exists (
        select 1 from pizzeria_member m
         where m.pizzeria_id = pid and m.user_id = auth.uid()
           and m.status = 'active' and m.sections && sects
      );
$$;

-- EXECUTE explicite : séquelle de l'incident REVOKE du 2026-07-05 (cf.
-- 20260707130000), les défauts ne suffisent pas à s'en remettre les yeux fermés.
grant execute on function public.is_pizzeria_owner(uuid) to anon, authenticated, service_role;
grant execute on function public.is_pizzeria_member(uuid) to anon, authenticated, service_role;
grant execute on function public.has_pizzeria_section(uuid, text[]) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. L'établissement lui-même
-- ----------------------------------------------------------------------------
-- Le salarié doit lire la fiche de son établissement même non publiée (sinon
-- le dashboard ne s'affiche pas). En écriture, la table pizzeria porte à la
-- fois les réglages, le contenu des pages et la fermeture exceptionnelle :
-- RLS ne sait pas filtrer par colonne, la porte est donc ouverte à qui détient
-- l'une de ces trois sections, et c'est updatePizzeriaConfig qui tranche
-- ensuite selon les CLÉS du patch (sectionsForConfigPatch, sections.ts).
-- Limite assumée et documentée : un salarié « mes pages » pourrait, par un
-- appel forgé, écrire une colonne de réglages. Il n'atteint ni les secrets
-- (table à part), ni aucune autre table.
drop policy if exists "pizzeria_select" on public.pizzeria;
create policy "pizzeria_select" on public.pizzeria for select
  using (
    published or owner_id = auth.uid()
    or (select public.is_platform_admin())
    or public.is_pizzeria_member(id)
  );

drop policy if exists "pizzeria_update" on public.pizzeria;
create policy "pizzeria_update" on public.pizzeria for update
  using (
    owner_id = auth.uid() or (select public.is_platform_admin())
    or public.has_pizzeria_section(id, 'reglages', 'pages', 'commandes')
  )
  with check (
    owner_id = auth.uid() or (select public.is_platform_admin())
    or public.has_pizzeria_section(id, 'reglages', 'pages', 'commandes')
  );
-- insert / delete inchangées : créer ou supprimer un établissement n'est pas
-- un geste de salarié.

-- ----------------------------------------------------------------------------
-- 4. Commandes, caisse, écran cuisine
-- ----------------------------------------------------------------------------
-- Lecture large : Statistiques et Clients se calculent sur les commandes.
drop policy if exists "order_select_owner" on public.pizza_order;
create policy "order_select_owner" on public.pizza_order for select
  using (public.has_pizzeria_section(pizzeria_id, 'commandes', 'stats', 'clients', 'kds'));

-- La clause publique reste : c'est par elle que le client anonyme commande.
drop policy if exists "order_insert_public" on public.pizza_order;
create policy "order_insert_public" on public.pizza_order for insert
  with check (pizzeria_is_published(pizzeria_id) or public.has_pizzeria_section(pizzeria_id, 'commandes'));

-- L'écran cuisine fait avancer les statuts : il écrit, lui aussi.
drop policy if exists "order_update_owner" on public.pizza_order;
create policy "order_update_owner" on public.pizza_order for update
  using (public.has_pizzeria_section(pizzeria_id, 'commandes', 'kds'))
  with check (public.has_pizzeria_section(pizzeria_id, 'commandes', 'kds'));

-- Supprimer une commande, en revanche, n'appartient pas à la cuisine.
drop policy if exists "order_delete_owner" on public.pizza_order;
create policy "order_delete_owner" on public.pizza_order for delete
  using (public.has_pizzeria_section(pizzeria_id, 'commandes'));

drop policy if exists "order_event_select_owner" on public.order_event;
create policy "order_event_select_owner" on public.order_event for select
  using (public.has_pizzeria_section(pizzeria_id, 'commandes', 'kds'));

-- Registre de caisse : lecture seule ici. Les écritures passent
-- exclusivement par les fonctions cash_append_* appelées en service role
-- (caisse/entries.ts) — aucune policy d'écriture n'existe, et les triggers
-- d'inaltérabilité refusent de toute façon UPDATE et DELETE.
drop policy if exists "cash_register_select_owner" on public.cash_register;
create policy "cash_register_select_owner" on public.cash_register for select
  using (public.has_pizzeria_section(pizzeria_id, 'commandes'));
drop policy if exists "cash_entry_select_owner" on public.cash_entry;
create policy "cash_entry_select_owner" on public.cash_entry for select
  using (public.has_pizzeria_section(pizzeria_id, 'commandes'));
drop policy if exists "cash_event_select_owner" on public.cash_event;
create policy "cash_event_select_owner" on public.cash_event for select
  using (public.has_pizzeria_section(pizzeria_id, 'commandes'));
drop policy if exists "cash_closure_select_owner" on public.cash_closure;
create policy "cash_closure_select_owner" on public.cash_closure for select
  using (public.has_pizzeria_section(pizzeria_id, 'commandes'));
drop policy if exists "cash_archive_select_owner" on public.cash_archive;
create policy "cash_archive_select_owner" on public.cash_archive for select
  using (public.has_pizzeria_section(pizzeria_id, 'commandes'));

-- ----------------------------------------------------------------------------
-- 5. Réservations
-- ----------------------------------------------------------------------------
drop policy if exists "resa_select_owner" on public.reservation;
create policy "resa_select_owner" on public.reservation for select
  using (public.has_pizzeria_section(pizzeria_id, 'reservations', 'stats', 'clients'));

drop policy if exists "resa_insert_public" on public.reservation;
create policy "resa_insert_public" on public.reservation for insert
  with check (pizzeria_is_published(pizzeria_id) or public.has_pizzeria_section(pizzeria_id, 'reservations'));

drop policy if exists "resa_update_owner" on public.reservation;
create policy "resa_update_owner" on public.reservation for update
  using (public.has_pizzeria_section(pizzeria_id, 'reservations'))
  with check (public.has_pizzeria_section(pizzeria_id, 'reservations'));

drop policy if exists "resa_delete_owner" on public.reservation;
create policy "resa_delete_owner" on public.reservation for delete
  using (public.has_pizzeria_section(pizzeria_id, 'reservations'));

-- ----------------------------------------------------------------------------
-- 6. La carte
-- ----------------------------------------------------------------------------
-- Lecture ouverte à tout membre actif : la carte est déjà publique dès que la
-- vitrine est publiée, et l'ajout d'une commande au comptoir a besoin de la
-- lire. Seule l'écriture demande la section « menu ».
drop policy if exists "menu_select" on public.menu_item;
create policy "menu_select" on public.menu_item for select
  using (pizzeria_is_published(pizzeria_id) or public.is_pizzeria_member(pizzeria_id) or owns_pizzeria(pizzeria_id));
drop policy if exists "menu_write" on public.menu_item;
create policy "menu_write" on public.menu_item for all
  using (public.has_pizzeria_section(pizzeria_id, 'menu'))
  with check (public.has_pizzeria_section(pizzeria_id, 'menu'));

-- Les chantiers de la carte (import d'une carte papier, visuels générés, tri
-- des photos Google) : réservés à qui tient la carte.
drop policy if exists "menu_import_select" on public.menu_import;
create policy "menu_import_select" on public.menu_import for select
  using (public.has_pizzeria_section(pizzeria_id, 'menu'));
drop policy if exists "menu_import_write" on public.menu_import;
create policy "menu_import_write" on public.menu_import for all
  using (public.has_pizzeria_section(pizzeria_id, 'menu'))
  with check (public.has_pizzeria_section(pizzeria_id, 'menu'));

drop policy if exists "menu_item_ai_image_select" on public.menu_item_ai_image;
create policy "menu_item_ai_image_select" on public.menu_item_ai_image for select
  using (public.has_pizzeria_section(pizzeria_id, 'menu'));
drop policy if exists "menu_item_ai_image_write" on public.menu_item_ai_image;
create policy "menu_item_ai_image_write" on public.menu_item_ai_image for all
  using (public.has_pizzeria_section(pizzeria_id, 'menu'))
  with check (public.has_pizzeria_section(pizzeria_id, 'menu'));

drop policy if exists "google_photo_fetch_select" on public.google_photo_fetch;
create policy "google_photo_fetch_select" on public.google_photo_fetch for select
  using (public.has_pizzeria_section(pizzeria_id, 'menu', 'pages'));
drop policy if exists "google_photo_fetch_write" on public.google_photo_fetch;
create policy "google_photo_fetch_write" on public.google_photo_fetch for all
  using (public.has_pizzeria_section(pizzeria_id, 'menu', 'pages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'menu', 'pages'));

drop policy if exists "google_photo_select" on public.google_photo;
create policy "google_photo_select" on public.google_photo for select
  using (public.has_pizzeria_section(pizzeria_id, 'menu', 'pages'));
drop policy if exists "google_photo_write" on public.google_photo;
create policy "google_photo_write" on public.google_photo for all
  using (public.has_pizzeria_section(pizzeria_id, 'menu', 'pages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'menu', 'pages'));

-- ----------------------------------------------------------------------------
-- 7. Avis, actualités, équipe de la vitrine
-- ----------------------------------------------------------------------------
-- La note moyenne s'affiche aussi dans les statistiques.
drop policy if exists "review_select_owner" on public.review;
create policy "review_select_owner" on public.review for select
  using (public.has_pizzeria_section(pizzeria_id, 'avis', 'stats'));
drop policy if exists "review_update_owner" on public.review;
create policy "review_update_owner" on public.review for update
  using (public.has_pizzeria_section(pizzeria_id, 'avis'))
  with check (public.has_pizzeria_section(pizzeria_id, 'avis'));

drop policy if exists "review_item_select_owner" on public.review_item;
create policy "review_item_select_owner" on public.review_item for select
  using (exists (
    select 1 from review r
     where r.id = review_id and public.has_pizzeria_section(r.pizzeria_id, 'avis', 'stats')
  ));

drop policy if exists "news_select" on public.news_post;
create policy "news_select" on public.news_post for select
  using (pizzeria_is_published(pizzeria_id) or public.is_pizzeria_member(pizzeria_id) or owns_pizzeria(pizzeria_id));
drop policy if exists "news_write" on public.news_post;
create policy "news_write" on public.news_post for all
  using (public.has_pizzeria_section(pizzeria_id, 'actualites'))
  with check (public.has_pizzeria_section(pizzeria_id, 'actualites'));

-- team_member = l'équipe AFFICHÉE sur la vitrine (page « équipe »), à ne pas
-- confondre avec pizzeria_member, qui sont les comptes. Elle se modifie depuis
-- « Mes pages ».
drop policy if exists "team_select" on public.team_member;
create policy "team_select" on public.team_member for select
  using (pizzeria_is_published(pizzeria_id) or public.is_pizzeria_member(pizzeria_id) or owns_pizzeria(pizzeria_id));
drop policy if exists "team_write" on public.team_member;
create policy "team_write" on public.team_member for all
  using (public.has_pizzeria_section(pizzeria_id, 'pages'))
  with check (public.has_pizzeria_section(pizzeria_id, 'pages'));

-- ----------------------------------------------------------------------------
-- 8. Ce qui reste au propriétaire seul
-- ----------------------------------------------------------------------------
-- pizzeria_secrets (clés Stancer, clé CloudPRNT), stancer_onboarding et
-- site_request gardent owns_pizzeria() : aucun salarié n'y touche, quelles que
-- soient ses cases cochées. Rien à faire ici — c'est justement l'intérêt de ne
-- pas avoir élargi owns_pizzeria().
