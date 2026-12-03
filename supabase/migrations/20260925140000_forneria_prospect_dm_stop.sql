-- Forneria — Pierre peut couper la séquence de DM d'une maison, à la main.
--
-- La séquence (20260922130000) ne s'arrête d'elle-même que sur une réponse
-- PAR DM : un pizzaiolo qui rappelle au téléphone, qu'on croise à la
-- boutique ou qui répond par email reste, pour la routine, une maison « sans
-- réponse » — elle le relance à J+3 et J+8, puis revient vers lui deux mois
-- plus tard avec un autre angle. Le 25/09/2026, un pizzaiolo a appelé Pierre,
-- pas forcément intéressé : la relance automatique du lendemain aurait
-- contredit la conversation qu'ils venaient d'avoir.
--
-- Une date plutôt qu'un booléen, comme le reste de la séquence : « depuis
-- quand » est ce que la carte affiche. Non null = aucun commentaire, DM ni
-- relance automatique, et la fiche ne revient pas en file après une pause ;
-- une réponse par DM reste consignée (c'est la pizzeria qui écrit, pas la
-- routine). Remise à null depuis la carte, la séquence reprend où elle en
-- était.
--
-- Rien d'autre à poser : prospect_lead n'a aucune policy (service role
-- derrière isPlatformAdminEmail), et une colonne ajoutée hérite des droits
-- de la table.

alter table public.prospect_lead
  add column if not exists dm_stopped_at timestamptz;

comment on column public.prospect_lead.dm_stopped_at is
  'Séquence de DM coupée à la main depuis la carte du CRM (appel, visite, réponse hors Instagram…) : plus aucun message automatique, pas de retour en file. Null = la séquence suit son cours.';

-- Rollback :
--
--   alter table public.prospect_lead drop column if exists dm_stopped_at;
