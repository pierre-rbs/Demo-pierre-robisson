-- Forneria — la séquence de DM Instagram laisse une trace, message par message.
--
-- Le passage social (20260904120000) prépare le contact ; jusqu'ici, le contact
-- lui-même n'existait nulle part en base — le classeur d'origine avait bien
-- des colonnes « statut DM » / « date DM », volontairement non importées parce
-- qu'on écrivait à la main. Désormais une routine quotidienne commente le
-- dernier post d'une pizzeria suivie (J-1), lui écrit le lendemain (J0), la
-- relance à J+3 et J+8, puis la laisse en paix deux mois. Cinq maisons par
-- jour, du mardi au vendredi. Sans trace, la routine de demain réécrirait à
-- celles d'aujourd'hui.
--
-- Deux niveaux, comme pour le courrier :
--   - sur prospect_lead, L'ÉTAT de la séquence — des dates, une par étape,
--     même raisonnement que ig_followed_at : « quand » est la seule question
--     qu'on se posera, et c'est ce qui rend l'opération rejouable ;
--   - dans prospect_dm, CHAQUE MESSAGE — son texte, sa variante, son statut.
--     C'est ce qui permet de comparer les variantes A/B/C, de garder une
--     objection mot pour mot, et de reconnaître un brouillon dans l'écho que
--     renvoie l'API Meta quand le message est parti.
--
-- Le journal de la carte (prospect_contact) reçoit aussi une entrée par
-- message, méthode « instagram » : c'est là que Pierre lit l'histoire d'une
-- maison, et c'est le kanban qui porte les tâches (relance, répondre).
--
-- Aucune policy à écrire : prospect_lead et prospect_contact ont le RLS activé
-- sans policy, tout passe par le service role derrière isPlatformAdminEmail ;
-- prospect_dm suit la même règle. Les droits de table viennent de l'ALTER
-- DEFAULT PRIVILEGES de 20260707130000.

alter table public.prospect_lead
  add column if not exists dm_commented_at  timestamptz,
  add column if not exists dm_sent_at       timestamptz,
  add column if not exists dm_variant       text check (dm_variant in ('A','B','C')),
  add column if not exists dm_relance1_at   timestamptz,
  add column if not exists dm_relance2_at   timestamptz,
  add column if not exists dm_replied_at    timestamptz,
  add column if not exists dm_paused_until  timestamptz,
  add column if not exists dm_cycle         integer not null default 0,
  add column if not exists dm_igsid         text,
  add column if not exists dm_note          text;

comment on column public.prospect_lead.dm_commented_at is
  'J-1 : date du commentaire posé sur le dernier post Instagram, depuis le compte Forneria, la veille du DM.';
comment on column public.prospect_lead.dm_sent_at is
  'J0 : date du premier DM Instagram de la séquence en cours. Null = pas encore écrit (ou séquence remise à zéro après la pause).';
comment on column public.prospect_lead.dm_variant is
  'La variante du premier DM (A offre directe, B le chiffre, C la question seule) — pour comparer les variantes par lots.';
comment on column public.prospect_lead.dm_relance1_at is
  'J+3 : date de la première relance.';
comment on column public.prospect_lead.dm_relance2_at is
  'J+8 : date de la seconde relance, le message de sortie.';
comment on column public.prospect_lead.dm_replied_at is
  'Date de la première réponse de la pizzeria dans la séquence en cours. Non null = plus de relance automatique.';
comment on column public.prospect_lead.dm_paused_until is
  'Séquence épuisée sans réponse (ou DM impossible) : on n''écrit plus avant cette date. Passée, la maison revient dans la file avec un autre angle.';
comment on column public.prospect_lead.dm_cycle is
  'Nombre de séquences déjà menées à terme sans réponse. 0 = première approche.';
comment on column public.prospect_lead.dm_igsid is
  'L''identifiant Instagram-scoped (IGSID) de la pizzeria dans la messagerie Meta, appris à la première réponse. Sert à rattacher la conversation sans passer par le handle.';
comment on column public.prospect_lead.dm_note is
  'Ce qui a bloqué l''envoi : bouton Message absent, messagerie fermée, compte supprimé… Une ligne, comme social_note.';

-- Un message = une ligne. `at` est la date d'envoi (ou de réception) ; null
-- tant que c'est un brouillon que la routine n'a pas encore collé.
create table if not exists public.prospect_dm (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid not null references public.prospect_lead(id) on delete cascade,
  kind          text not null check (kind in ('commentaire','dm','relance1','relance2','entrant','sortant')),
  variant       text check (variant in ('A','B','C')),
  body          text not null,
  status        text not null default 'brouillon' check (status in ('brouillon','envoye','recu','abandonne')),
  at            timestamptz,
  -- L'id du message côté Meta, quand il vient de l'API : c'est l'idempotence
  -- de la synchro (un message relu au passage suivant ne se réinsère pas).
  ig_message_id text,
  contact_id    uuid references public.prospect_contact(id) on delete set null,
  created_at    timestamptz not null default now()
);

comment on table public.prospect_dm is
  'Les messages de la séquence de DM Instagram d''une pizzeria du vivier : commentaire, DM, relances, et les réponses. Aucune policy RLS : service role derrière isPlatformAdminEmail.';
comment on column public.prospect_dm.kind is
  'commentaire (J-1), dm (J0), relance1 (J+3), relance2 (J+8), entrant (reçu de la pizzeria), sortant (réponse de Pierre après la sienne).';
comment on column public.prospect_dm.status is
  'brouillon = rédigé, pas encore collé ; envoye ; recu ; abandonne = brouillon jamais envoyé (DM impossible).';

create index if not exists prospect_dm_lead_idx on public.prospect_dm (lead_id, created_at desc);
create unique index if not exists prospect_dm_ig_message_idx on public.prospect_dm (ig_message_id) where ig_message_id is not null;

alter table public.prospect_dm enable row level security;

-- Le journal de la carte accepte la méthode « instagram » : un DM est un
-- contact réel, au même titre qu'un appel ou un courrier.
alter table public.prospect_contact drop constraint if exists prospect_contact_method_check;
alter table public.prospect_contact
  add constraint prospect_contact_method_check check (method in ('courrier','tel','visite','email','instagram'));

-- La synchro des réponses relit les conversations Instagram depuis l'API Meta :
-- elle ne reprend que ce qui a bougé depuis son dernier passage.
alter table public.platform_meta
  add column if not exists dm_synced_at timestamptz;

comment on column public.platform_meta.dm_synced_at is
  'Dernier passage de la synchro des DM Instagram (cron instagram-dm-sync). Null = jamais synchronisé.';

-- Rollback :
--
--   alter table public.platform_meta drop column if exists dm_synced_at;
--   alter table public.prospect_contact drop constraint if exists prospect_contact_method_check;
--   alter table public.prospect_contact
--     add constraint prospect_contact_method_check check (method in ('courrier','tel','visite','email'));
--   drop table if exists public.prospect_dm;
--   alter table public.prospect_lead
--     drop column if exists dm_commented_at, drop column if exists dm_sent_at, drop column if exists dm_variant,
--     drop column if exists dm_relance1_at, drop column if exists dm_relance2_at, drop column if exists dm_replied_at,
--     drop column if exists dm_paused_until, drop column if exists dm_cycle, drop column if exists dm_igsid,
--     drop column if exists dm_note;
