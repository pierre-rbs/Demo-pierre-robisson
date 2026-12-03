-- Forneria — statut des rappels du CRM : done_at (null = à faire). Seules les
-- lignes kind = 'reminder' l'utilisent ; un rappel validé sort du calcul de
-- prospect.next_followup_at et des listes « à faire » de l'onglet Rappels.
alter table public.prospect_contact
  add column done_at timestamptz;
