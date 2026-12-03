-- Forneria — phase partenaires (septembre 2026) : les pizzerias démarchées
-- aujourd'hui se voient offrir 1 an, pas les 14 jours de l'essai standard.
-- Le code crée désormais chaque lien à PROSPECT_OFFER_MONTHS (subscription.ts) ;
-- ici, les liens encore en attente, tous émis pendant cette phase, passent à
-- 1 an. Le défaut de la colonne reste l'essai standard : c'est le code qui
-- choisit l'offre d'un nouveau lien.

update public.prospect_invite
  set trial_months = 12
  where status = 'pending' and trial_months = 0.5;
