-- ----------------------------------------------------------------------------
-- Forneria — forum : « utilisateur final » se lit dans le JWT, pas dans
-- current_user.
--
-- La recette RLS a montré que forum_is_end_user() (20260922180000) rendait
-- false depuis les triggers : ces fonctions sont SECURITY DEFINER, et dans ce
-- contexte current_user est le propriétaire de la fonction (postgres), plus
-- le rôle PostgREST. Résultat : les gardes BEFORE UPDATE et les remises à
-- zéro d'insertion étaient contournées pour tout le monde. Le rôle du JWT
-- (auth.role() : anon / authenticated / service_role), lui, est un réglage de
-- session que SECURITY DEFINER ne change pas.
-- ----------------------------------------------------------------------------

create or replace function public.forum_is_end_user()
returns boolean language sql stable as $$
  select coalesce(auth.role(), '') in ('anon', 'authenticated');
$$;
grant execute on function public.forum_is_end_user() to anon, authenticated, service_role;
