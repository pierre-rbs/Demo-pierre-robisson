-- Forneria — CRM : le journal d'un prospect distingue trois types d'entrées.
-- contact  = échange réel (méthode obligatoire côté UI)
-- event    = fait marquant sans échange (passé devant, site consulté…)
-- reminder = rappel à venir (contacted_at = date d'échéance)
alter table public.prospect_contact add column kind text not null default 'contact'
  check (kind in ('contact','event','reminder'));
-- method ne concerne que les contacts.
alter table public.prospect_contact alter column method drop not null;
