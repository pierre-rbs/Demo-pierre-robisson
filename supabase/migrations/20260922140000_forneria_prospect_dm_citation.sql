-- Forneria — un message de la séquence garde ce qu'on a lu avant de l'écrire.
--
-- Le 22/09/2026, la routine a commenté « saucisse émiettée » sous une photo
-- légendée « Pizza Kebab » : une garniture devinée sur l'image, fausse, et le
-- pizzaiolo lit ça comme quelqu'un qui n'a pas regardé. La règle devient : une
-- garniture ne se cite que LUE — légende, carte, bio — et le serveur la fait
-- respecter (draftDm compare le texte à la citation). La citation est gardée
-- ici pour que la carte dise d'où vient chaque mot, et pour relire plus tard
-- ce que la routine avait sous les yeux.
--
-- Colonne à part plutôt que collée au texte : le corps du message doit rester
-- exactement ce qui est collé dans Instagram — c'est lui que l'écho de l'API
-- reconnaît, et lui qu'on compare pour refuser deux messages identiques.

alter table public.prospect_dm
  add column if not exists citation text;

comment on column public.prospect_dm.citation is
  'Ce qui a été lu mot pour mot avant d''écrire (légende du post, ligne de la carte, bio). Null = la photo seule, et le texte ne nomme alors aucune garniture.';

-- Rollback :
--
--   alter table public.prospect_dm drop column if exists citation;
