-- Statut de livraison réel des emails sortants : « sent » signifiait
-- seulement « accepté par Resend ». Le transport capture désormais l'id
-- Resend de chaque envoi, et le webhook (email.delivered / email.bounced /
-- email.complained) le retrouve ici pour poser le verdict des serveurs
-- mail : délivré, adresse en erreur, plainte spam. Le CRM affiche ce statut
-- en priorité sur celui de la file ; un bounce sur une carte prospect révèle
-- immédiatement une adresse fausse.

alter table public.email_outbox
  add column resend_id text,
  add column delivery_status text check (delivery_status in ('delivered', 'bounced', 'complained')),
  add column delivery_at timestamptz,
  add column delivery_detail text;

-- Lookup du webhook (un événement → sa ligne d'outbox).
create unique index email_outbox_resend_id_idx on public.email_outbox (resend_id) where resend_id is not null;
