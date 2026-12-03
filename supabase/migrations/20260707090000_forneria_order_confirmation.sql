-- Email de confirmation de commande : trace l'envoi pour l'idempotence
-- (la page de retour Stancer est ré-entrante) et le rattrapage par le cron
-- emails si le SMTP était down au moment de la commande.
alter table public.pizza_order
  add column if not exists confirmation_sent_at timestamptz;
