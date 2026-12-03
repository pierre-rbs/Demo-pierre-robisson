-- Forneria — le dernier passage social d'un lead, en une colonne triable.
--
-- La routine quotidienne s'abonne et aime chaque jour une dizaine de maisons.
-- Les quatre dates existent (20260904120000), mais la Base ne savait pas les
-- ranger : 190 maisons suivies, mélangées au reste du vivier, sans moyen de
-- voir celles d'hier ni de savoir par laquelle commencer à écrire.
--
-- PostgREST ne trie pas sur une expression : greatest() doit vivre dans une
-- colonne. Générée et stockée, comme department et search_text — elle suit
-- toute seule chaque geste coché ou décoché, sans que le code l'écrive jamais.
-- greatest() ignore les null : la colonne n'est nulle que si aucun geste n'a
-- été fait.
--
-- Pas d'index : à 6 000 lignes le tri en mémoire est instantané, et c'est ce
-- que font déjà les autres tris du vivier.
--
-- Aucun grant à étendre : une nouvelle colonne hérite des droits de la table
-- (ALTER DEFAULT PRIVILEGES de 20260707130000).

alter table public.prospect_lead
  add column if not exists social_at timestamptz
    generated always as (greatest(ig_followed_at, ig_liked_at, fb_followed_at, fb_liked_at)) stored;

comment on column public.prospect_lead.social_at is
  'Date du dernier geste du passage social (abonnement ou like, Instagram ou Facebook). Générée — jamais écrite par le code.';

-- Rollback :
--
--   alter table public.prospect_lead drop column if exists social_at;
