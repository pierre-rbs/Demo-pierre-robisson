-- Forneria — le cycle de post social piloté par email.
--
-- Une routine ne peut pas attendre une réponse : elle passe, lit un état, fait
-- un pas, repart. Cette table EST cet état. Une « proposition » est l'unité de
-- travail d'un post : un créneau, trois angles, un post, une planche, et les
-- deux décisions de Pierre — quel angle, la planche est-elle bonne.
--
-- `phase` est délibérément distincte de content_post.status et de
-- content_post.publish_state, pour la même raison qui séparait déjà ces deux
-- dernières : elle ne décrit ni le travail éditorial ni la mécanique d'envoi,
-- mais l'avancement du DIALOGUE. Un post peut être « prêt » alors que la
-- planche n'est pas encore validée, et l'inverse.
--
-- RLS activée sans aucune policy, comme les trois tables content_* : l'accès
-- passe par le service role, derrière le gate admin des server actions, le
-- MCP_TOKEN du serveur MCP, ou le decision_token des liens d'email.

create table public.content_proposal (
  id uuid primary key default gen_random_uuid(),

  -- Le créneau visé (lundi, mercredi ou vendredi), jour local Europe/Paris.
  slot_date date not null,

  phase text not null default 'proposee'
    check (phase in ('proposee', 'choisie', 'planche', 'validee', 'programmee', 'abandonnee')),

  -- [{ cle: 'A'|'B'|'C', type_id: 'P1'…'P6', titre, met_en_jeu }] — les trois
  -- angles envoyés. Conservés après le choix : c'est la trace de ce qui a été
  -- proposé, et la matière d'une reproposition si aucun ne convient.
  angles jsonb not null default '[]'::jsonb,
  chosen_key text check (chosen_key in ('A', 'B', 'C')),

  -- Le post né du choix. `on delete set null` : supprimer un post ne doit pas
  -- effacer la trace du dialogue qui l'a produit.
  post_id uuid references public.content_post(id) on delete set null,

  -- Le canvas Claude Design de production, celui que Pierre ouvre pour
  -- retoucher la planche puis exporter les images.
  canvas_url text,

  -- Ce que Pierre reproche, quand il clique autre chose que « oui ». Un clic
  -- seul ne dit pas ce qui cloche : sans ces deux notes, la passe suivante
  -- repartirait à l'aveugle.
  rework_count integer not null default 0,
  rework_note text,
  reject_note text,

  -- Le secret des liens d'email. L'URL porte l'id EN CLAIR et le jeton à part,
  -- pour que la route puisse charger la ligne par son id puis comparer le
  -- jeton en temps constant — une recherche SQL par le secret ne le permet pas.
  decision_token text not null unique,
  token_expires_at timestamptz not null default now() + interval '30 days',

  -- Un horodatage par transition : c'est ce qui dit depuis quand une
  -- proposition attend, donc quand relancer.
  proposed_at timestamptz not null default now(),
  chosen_at timestamptz,
  submitted_at timestamptz,
  validated_at timestamptz,
  scheduled_at timestamptz,
  last_nudge_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Le tick quotidien ne lit que les propositions ouvertes : l'index partiel
-- garde cette lecture constante quand l'historique grossira.
create index content_proposal_open_idx
  on public.content_proposal (phase, slot_date)
  where phase not in ('programmee', 'abandonnee');

create index content_proposal_post_idx on public.content_proposal (post_id);

alter table public.content_proposal enable row level security;

create trigger content_proposal_updated_at
  before update on public.content_proposal
  for each row execute function update_updated_at_column();
