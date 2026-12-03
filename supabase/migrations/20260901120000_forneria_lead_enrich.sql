-- Forneria — enrichissement assisté des liens d'un lead.
--
-- Le classeur d'extraction ne remonte ni Instagram ni Facebook, et souvent pas
-- le vrai site : c'est justement le canal par lequel on aborde un pizzaiolo. Le
-- repérage à la main (chercher, ouvrir, recopier) est le geste le plus long de
-- la prospection ; une recherche Google relue par le modèle le fait pour
-- quelques centimes.
--
-- Deux colonnes seulement, et volontairement à part des liens eux-mêmes :
-- l'écriture directe est réservée à ce dont le modèle est sûr, le reste est
-- rangé ici en attente d'un œil humain.

alter table public.prospect_lead
  -- Une recherche a déjà été payée pour ce lead : ne pas la repayer sans le
  -- vouloir. La date, pas un booléen — une fiche de 2026 se re-cherche en 2027.
  add column enriched_at timestamptz,
  -- Ce que le modèle a trouvé sans en être sûr : { "instagramUrl": { "url": …,
  -- "confidence": "moyenne", "why": … } }. Proposé dans la fenêtre des liens,
  -- jamais écrit tout seul.
  add column link_suggestions jsonb;

-- Le journal des coûts accueille la nature « enrichissement » (une recherche
-- SerpAPI + un appel Anthropic par lead, journalisés séparément comme partout
-- ailleurs).
alter table public.platform_cost drop constraint platform_cost_kind_check;
alter table public.platform_cost add constraint platform_cost_kind_check
  check (kind in ('letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
                  'menu-import', 'google-photos', 'content-assist', 'lead-enrich'));
