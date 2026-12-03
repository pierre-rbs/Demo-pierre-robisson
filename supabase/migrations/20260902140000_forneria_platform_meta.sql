-- Forneria — le compte de publication cesse d'être « Instagram » pour devenir
-- « Meta » : une Page Facebook ET le compte Instagram qui lui est rattaché,
-- alimentés par la même autorisation.
--
-- Pourquoi ce virage, une migration après l'autre : la « connexion Instagram »
-- (instagram.com/oauth) rend un jeton qui ne voit QUE le compte Instagram. Il
-- n'existe aucune route depuis ce jeton vers une Page — ce n'est pas une
-- permission qui manque, c'est un périmètre. Facebook Login for Business, lui,
-- rend la Page et, à travers elle, le compte Instagram professionnel qui y est
-- rattaché. Une liaison, deux réseaux, un seul jeton à faire vivre.
--
-- La table n'a jamais porté de ligne (la liaison plateforme n'a pas encore été
-- faite) : on la renomme et on remplace ses colonnes plutôt que d'empiler une
-- seconde table qui dirait la même chose autrement.
--
-- Le jeton de Page ne se périme pas tant que le jeton UTILISATEUR long-lived
-- dont il dérive reste valide (60 j, rafraîchi par les passages du cron) et que
-- les permissions ne changent pas. On garde donc les deux : le jeton de Page
-- pour publier, le jeton utilisateur pour pouvoir le redériver.

alter table public.platform_instagram rename to platform_meta;

alter table public.platform_meta
  drop column access_token_enc,
  drop column token_expires_at,
  alter column ig_user_id drop not null,
  add column page_id text,
  add column page_name text not null default '',
  add column page_token_enc text,
  add column user_token_enc text,
  add column user_token_expires_at timestamptz;

comment on table public.platform_meta is
  'Le compte Meta de Forneria (une seule ligne) : Page Facebook + compte Instagram rattaché. Aucune policy RLS : service role derrière isPlatformAdminEmail.';
comment on column public.platform_meta.ig_user_id is
  'Le compte Instagram professionnel rattaché à la Page. NULL si la Page n''en a pas.';
comment on column public.platform_meta.page_token_enc is
  'Jeton de Page (chiffré) — celui avec lequel on publie, sur les deux réseaux.';
comment on column public.platform_meta.user_token_enc is
  'Jeton utilisateur long-lived (chiffré) : sert à redériver le jeton de Page.';

-- Un post part sur les deux réseaux : chacun garde sa trace, pour qu'un envoi
-- rejoué ne republie pas celui qui avait réussi.
alter table public.content_post
  add column fb_post_id text,
  add column fb_permalink text;

comment on column public.content_post.fb_post_id is
  'L''id du post Facebook publié. Sa présence vaut « déjà parti sur Facebook ».';
