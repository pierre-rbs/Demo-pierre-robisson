-- Forneria — événements liés à une tâche du CRM : consigner l'issue d'une
-- action (ex. tentative d'appel) directement depuis la tâche. parent_id
-- pointe la tâche d'origine (l'événement survit à sa suppression), tag porte
-- l'issue prédéfinie (NRP, Répondeur, RDV pris… — liste côté code).
alter table public.prospect_contact
  add column parent_id uuid references public.prospect_contact(id) on delete set null,
  add column tag text;
