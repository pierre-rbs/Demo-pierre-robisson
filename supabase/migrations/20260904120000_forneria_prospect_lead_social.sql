-- Forneria — le passage social d'un lead laisse une trace.
--
-- Avant d'écrire à une pizzeria, on se présente : on s'abonne à son compte
-- Instagram ou à sa page Facebook, et on aime sa dernière publication. Le DM
-- qui suit arrive alors d'un compte que le pizzaiolo a déjà vu passer, pas d'un
-- inconnu — c'est la moitié du travail.
--
-- Ce passage ne laissait rien derrière lui. Sur 6 000 fiches, une session
-- interrompue ne se reprenait pas : on repartait du haut de la liste, on
-- re-suivait des comptes déjà suivis, et on n'avait aucun moyen de savoir où
-- s'arrêtait le travail fait. Une date par geste et par réseau suffit à rendre
-- l'opération rejouable.
--
-- Des dates, pas des booléens — même raisonnement que enriched_at
-- (20260901120000) : un like de 2026 se refait en 2027, et « quand » est la
-- seule question qu'on se posera en rouvrant la fiche.
--
-- Aucune policy à écrire ni grant à étendre : prospect_lead a le RLS activé
-- sans aucune policy et tout son accès passe par le service role après gate
-- isPlatformAdminEmail. Les droits sont accordés au niveau TABLE par l'ALTER
-- DEFAULT PRIVILEGES de 20260707130000 — une nouvelle colonne en hérite.

alter table public.prospect_lead
  add column if not exists ig_followed_at timestamptz,
  add column if not exists ig_liked_at    timestamptz,
  add column if not exists fb_followed_at timestamptz,
  add column if not exists fb_liked_at    timestamptz,
  add column if not exists social_note    text;

comment on column public.prospect_lead.ig_followed_at is
  'Date à laquelle le compte Instagram du lead a été suivi depuis le compte Forneria.';
comment on column public.prospect_lead.ig_liked_at is
  'Date du dernier like effectué sur le dernier post Instagram du lead.';
comment on column public.prospect_lead.fb_followed_at is
  'Date à laquelle la page Facebook du lead a été suivie depuis la Page Forneria.';
comment on column public.prospect_lead.fb_liked_at is
  'Date du dernier like effectué sur la dernière publication Facebook du lead.';
comment on column public.prospect_lead.social_note is
  'Ce qui a bloqué lors du passage social : compte privé, lien mort, aucune publication…';

-- La file de travail de l'écran : les leads qui ont un réseau renseigné et qui
-- n'ont pas encore été suivis, du plus chaud au plus froid. Partiel, parce que
-- c'est la seule question qu'on pose à ces colonnes — l'index reste minuscule
-- et fond au fur et à mesure que la prospection avance.
create index if not exists prospect_lead_social_todo_idx
  on public.prospect_lead (score desc nulls last)
  where dismissed_at is null
    and (
      (instagram_url is not null and ig_followed_at is null)
      or (facebook_url is not null and fb_followed_at is null)
    );

-- Rollback :
--
--   drop index if exists public.prospect_lead_social_todo_idx;
--   alter table public.prospect_lead
--     drop column if exists ig_followed_at,
--     drop column if exists ig_liked_at,
--     drop column if exists fb_followed_at,
--     drop column if exists fb_liked_at,
--     drop column if exists social_note;
