-- ============================================================================
-- FORNERIA — La compta : ce que le comptable reçoit (retour de Pizzeria Pilote, 30/09)
--
-- Le pizzaiolo n'a plus à imprimer ses commandes pour son comptable : chaque
-- mois, l'export des ventes (récap par jour, détail des tickets, TVA par taux,
-- règlements par moyen) part tout seul à l'adresse qu'il a renseignée, une fois
-- le mois clôturé. Trois colonnes sur pizzeria :
--
-- - accountant_email : l'adresse du cabinet ('' = pas de comptable renseigné) ;
-- - accountant_auto  : l'envoi mensuel automatique est-il voulu ;
-- - accountant_last_sent : le dernier mois envoyé ('2026-09') — la garde qui
--   empêche le cron quotidien de renvoyer le même mois.
-- ============================================================================

alter table public.pizzeria
  add column if not exists accountant_email text not null default '',
  add column if not exists accountant_auto boolean not null default false,
  add column if not exists accountant_last_sent text;
