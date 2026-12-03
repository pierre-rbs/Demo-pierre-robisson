-- Forneria — l'attente d'un conteneur Instagram a besoin de sa propre colonne.
--
-- Un post part maintenant sur DEUX réseaux, et chacun garde sa trace pour qu'un
-- envoi rejoué ne republie pas celui qui avait réussi : fb_post_id d'un côté,
-- ig_media_id de l'autre. Or ig_media_id servait aussi à ranger l'id du
-- CONTENEUR pendant que Meta prépare une vidéo — et « conteneur en attente » et
-- « média déjà publié » deviennent alors indiscernables. Un tick de cron mal
-- placé republierait sur Instagram un post déjà en ligne.
--
-- Une colonne par état, donc : ig_container_id pour l'attente, ig_media_id pour
-- le fait accompli.

alter table public.content_post add column ig_container_id text;

comment on column public.content_post.ig_container_id is
  'Le conteneur Instagram en cours de préparation. Vidé une fois le média publié — ig_media_id prend le relais.';
comment on column public.content_post.ig_media_id is
  'L''id du média Instagram publié. Sa présence vaut « déjà parti sur Instagram ».';
