-- Forneria — un carrousel qui contient une vidéo ne se crée plus d'un seul jet.
--
-- Instagram monte un carrousel en deux temps : un conteneur ENFANT par élément,
-- puis un conteneur ALBUM qui les rassemble. Tant que les éléments étaient des
-- images, les enfants étaient prêts à l'instant même et l'album pouvait suivre
-- dans le même appel. Une vidéo, elle, s'encode — parfois plusieurs minutes,
-- bien au-delà des 60 s d'une fonction. L'album doit donc attendre que CHAQUE
-- enfant soit FINISHED, et cette attente traverse plusieurs ticks de cron.
--
-- Sans mémoire de ces enfants, chaque tick les recréerait : autant de conteneurs
-- orphelins chez Meta, et un album construit sur les mauvais. On garde donc
-- leurs ids, comme on garde déjà celui de l'album (ig_container_id). Une colonne
-- par état — même raisonnement que la migration 20260902150000.

alter table public.content_post add column ig_child_ids jsonb;

comment on column public.content_post.ig_child_ids is
  'Les conteneurs enfants d''un carrousel Instagram, dans l''ordre de publication, le temps qu''ils soient prêts. Vidé une fois l''album créé — ig_container_id prend le relais.';
