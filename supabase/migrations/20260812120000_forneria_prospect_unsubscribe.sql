-- Forneria — désinscription des emails de prospection. Chaque prospect porte
-- un token opaque (jamais l'id interne) inséré dans le pied des mails ; la
-- route publique /api/prospect/unsubscribe pose unsubscribed_at, le CRM
-- affiche « Désinscrit » et déconseille le canal email.
alter table public.prospect
  add column unsubscribed_at timestamptz,
  add column unsubscribe_token uuid not null default gen_random_uuid();
create unique index prospect_unsubscribe_token_idx on public.prospect(unsubscribe_token);
