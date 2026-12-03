-- Forneria — la durée de l'offre gratuite portée par le lien d'invitation de
-- prospection, réglée carte par carte dans le CRM. En mois : 0,5 = les 14
-- jours de l'essai standard (TRIAL_DAYS), sinon des mois pleins, de 1 à 12.
-- Au claim, l'essai de l'abonnement court du jour du transfert jusqu'à cette
-- échéance — c'est là que le mur tombe si aucune carte n'est enregistrée.
-- Les invitations déjà émises prennent l'essai standard.

alter table public.prospect_invite
  add column if not exists trial_months numeric(3,1) not null default 0.5;

alter table public.prospect_invite
  drop constraint if exists prospect_invite_trial_months_check;

alter table public.prospect_invite
  add constraint prospect_invite_trial_months_check
  check (trial_months = 0.5 or (trial_months = trunc(trial_months) and trial_months between 1 and 12));
