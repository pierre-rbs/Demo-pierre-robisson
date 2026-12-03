-- Forneria — le pipeline de vente perd « Site démo créé » et « Courrier envoyé ».
--
-- Ces deux colonnes venaient du premier démarchage (juillet 2026) : on
-- montait une démo, on postait une lettre, et la carte avançait d'une colonne
-- à chaque geste. Depuis, on prospecte par Instagram, par téléphone, à la
-- boutique : une démo se monte à n'importe quel moment, un courrier est un
-- contact parmi d'autres. Le 25/09/2026, Pierre : ce sont des événements à
-- consigner, pas des étapes de la vente. Le pipeline dit désormais où en est
-- la conversation — À prospecter → Relance / contact → En discussion →
-- Gagné / Perdu — et le journal garde les gestes.
--
-- Les cartes encore dans ces colonnes (une de chaque en prod le 25/09) :
--   - « Site démo créé » → « À prospecter » : une démo n'est pas un contact ;
--   - « Courrier envoyé » → « Relance / contact » : la lettre, si ;
-- en tête de leur nouvelle colonne, et ce que disait leur colonne passe au
-- journal quand il ne le dit pas déjà. Aucune donnée ne se perd : la démo
-- reste liée à la carte, le courrier reste dans le journal.

-- 1. Ce que l'étape disait, écrit dans le journal.
insert into public.prospect_contact (prospect_id, kind, note, contacted_at)
select p.id, 'event', 'Site démo créé : ' || pz.name || ' (/' || pz.slug || ').', pz.created_at
from public.prospect p
join public.pizzeria pz on pz.id = p.pizzeria_id
where p.stage = 'demo_creee'
  and not exists (
    select 1 from public.prospect_contact c
    where c.prospect_id = p.id and c.note ilike 'Site démo créé%'
  );

insert into public.prospect_contact (prospect_id, kind, method, note, contacted_at)
select p.id, 'contact', 'courrier', 'Courrier envoyé (repris de l''ancienne étape « Courrier envoyé » du pipeline).', p.updated_at
from public.prospect p
where p.stage = 'courrier_envoye'
  and not exists (
    select 1 from public.prospect_contact c
    where c.prospect_id = p.id and c.kind = 'contact' and c.method = 'courrier'
  );

-- 2. Les cartes rejoignent leur nouvelle colonne, en tête, dans leur ordre.
with moved as (
  select
    id,
    case stage when 'demo_creee' then 'a_prospecter' else 'relance' end as to_stage,
    position,
    created_at
  from public.prospect
  where stage in ('demo_creee', 'courrier_envoye')
),
ranked as (
  select
    id,
    to_stage,
    row_number() over (partition by to_stage order by position, created_at) as rn,
    count(*) over (partition by to_stage) as n
  from moved
),
heads as (
  select stage, min(position) as top
  from public.prospect
  where stage in ('a_prospecter', 'relance')
  group by stage
)
update public.prospect p
set stage = r.to_stage,
    position = coalesce(h.top, 1) - r.n - 1 + r.rn
from ranked r
left join heads h on h.stage = r.to_stage
where p.id = r.id;

-- 3. Plus que cinq étapes.
alter table public.prospect drop constraint if exists prospect_stage_check;
alter table public.prospect
  add constraint prospect_stage_check check (stage in ('a_prospecter', 'relance', 'discussion', 'gagne', 'perdu'));

-- Rollback (les cartes déplacées restent où elles sont, les entrées de
-- journal ajoutées aussi) :
--
--   alter table public.prospect drop constraint if exists prospect_stage_check;
--   alter table public.prospect
--     add constraint prospect_stage_check check (stage in
--       ('a_prospecter','demo_creee','courrier_envoye','relance','discussion','gagne','perdu'));
