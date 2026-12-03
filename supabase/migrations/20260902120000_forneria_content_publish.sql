-- Forneria — l'espace Contenu gagne deux choses qui lui manquaient pour qu'un
-- post puisse partir tout seul : un FORMAT porté par le post, et une FILE DE
-- PUBLICATION.
--
-- Le format d'abord. Jusqu'ici il se devinait : des slides → carrousel, sinon
-- le format du type. Ça suffisait tant qu'on ne produisait que des images. Une
-- animation, elle, ne se devine pas — et n'importe lequel des six types peut
-- sortir en vidéo sans que la doctrine bouge. D'où une colonne nullable :
-- null = hérité (le comportement d'avant, mot pour mot), 'animation' = un Reel
-- avec son storyboard. Pas de septième type : le type dit ce qu'on raconte, le
-- format dit comment on le montre.
--
-- La file ensuite. L'API de publication d'Instagram n'a AUCUNE programmation
-- native : on crée un conteneur, on le publie, tout de suite. L'horloge doit
-- donc être tenue ici — publish_at porte l'instant voulu, publish_state dit où
-- en est l'envoi, et un cron (toutes les 5 min) fait le reste. publish_state
-- est délibérément distinct de `status` : le premier décrit une MÉCANIQUE
-- (rien / en attente / en cours / envoyé / échoué), le second décrit le
-- TRAVAIL éditorial (à faire / prêt / publié / abandonné). Un envoi qui échoue
-- ne doit pas dégrader un post qui, lui, est bel et bien prêt.
--
-- Et le compte Instagram de Forneria. Le token d'une pizzeria vit dans
-- pizzeria_secrets, indexé par pizzeria_id ; la plateforme n'est pas une
-- pizzeria. Elle a sa table à une seule ligne, dans la lignée de platform_note
-- et platform_cost : RLS activé SANS policy, service role derrière le gate
-- isPlatformAdminEmail. Le token y est chiffré comme celui des tenants
-- (crypto.ts, clé maître STANCER_ENCRYPTION_KEY).

/* ------------------------------------------------- content_post : format */

alter table public.content_post
  add column format text check (format in ('statique','carrousel','animation')),
  add column storyboard jsonb;

comment on column public.content_post.format is
  'Format réel du post. NULL = hérité : des slides → carrousel, sinon le format du type.';
comment on column public.content_post.storyboard is
  '[{ n, duree, plan, texte_ecran, son }] — le découpage d''une animation. NULL hors format animation.';

/* --------------------------------------- content_post : file d''envoi IG */

alter table public.content_post
  add column publish_at timestamptz,
  add column publish_state text not null default 'none'
    check (publish_state in ('none','queued','sending','sent','failed')),
  add column publish_error text,
  add column ig_media_id text;

comment on column public.content_post.publish_at is
  'Instant de publication voulu (UTC). L''API Instagram ne programme pas : c''est le cron qui tient l''horloge.';
comment on column public.content_post.publish_state is
  'Mécanique d''envoi, distincte du statut éditorial : none | queued | sending | sent | failed.';

-- Le cron ne lit que la file : index partiel, il reste minuscule même quand le
-- planning grossit.
create index content_post_publish_due_idx
  on public.content_post (publish_at)
  where publish_state = 'queued';

/* ----------------------------------------- platform_instagram : @forneria */

create table public.platform_instagram (
  id smallint primary key default 1 check (id = 1),
  ig_user_id text not null,
  username text not null default '',
  access_token_enc text not null,
  token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  last_refresh_at timestamptz
);

comment on table public.platform_instagram is
  'Le compte Instagram de Forneria (une seule ligne). Aucune policy RLS : service role derrière isPlatformAdminEmail, comme platform_note / platform_cost.';

alter table public.platform_instagram enable row level security;
