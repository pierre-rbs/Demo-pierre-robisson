-- Emails CRM : le CRM envoie et reçoit de vrais emails.
--
-- Envoi : l'outbox gagne un expéditeur par message (from_email, null = EMAIL_FROM
-- global — les transactionnels existants ne changent pas) et des pièces jointes
-- (chemins dans le bucket privé pizzeria-private, jamais de base64 en base : le
-- transport télécharge au moment du deliver).
--
-- Réception : le sous-domaine inbound Resend (reply.forneria.fr) pousse un
-- webhook email.received ; chaque email (envoyé ou reçu) vit dans prospect_email,
-- relié au journal (prospect_contact) et, pour les envois, à sa ligne d'outbox
-- (statut de livraison par jointure). RLS activée sans policy : service role
-- uniquement, gate applicatif isPlatformAdminEmail (convention plateforme).

alter table public.email_outbox
  add column from_email text,
  add column attachments jsonb not null default '[]'::jsonb;

create table public.prospect_email (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  direction text not null check (direction in ('sent', 'received')),
  -- null : email entrant qui ne matche aucune carte, ou prospect supprimé depuis.
  prospect_id uuid references public.prospect(id) on delete set null,
  -- Entrée miroir au journal (contact « email » à l'envoi, événement à la réception).
  contact_id uuid references public.prospect_contact(id) on delete set null,
  -- Envois : la ligne d'outbox porte le statut de livraison (pending/sent/failed).
  outbox_id uuid references public.email_outbox(id) on delete set null,
  -- Entrants : id Resend de l'email reçu — idempotence des replays du webhook.
  resend_email_id text,
  from_email text not null,
  to_email text not null,
  subject text not null default '',
  html text,
  text_body text
);

create index prospect_email_prospect_idx on public.prospect_email (prospect_id, created_at desc);
create unique index prospect_email_resend_id_idx on public.prospect_email (resend_email_id) where resend_email_id is not null;
alter table public.prospect_email enable row level security;

create table public.prospect_email_attachment (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email_id uuid not null references public.prospect_email(id) on delete cascade,
  -- Chemin dans le bucket privé pizzeria-private (prospect-emails/{emailId}/...).
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size integer not null
);

create index prospect_email_attachment_email_idx on public.prospect_email_attachment (email_id);
alter table public.prospect_email_attachment enable row level security;
