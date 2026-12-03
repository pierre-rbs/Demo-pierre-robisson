-- Forneria — témoignages de la page de vente, rattachés aux cartes du CRM.
-- Un prospect (devenu client, en général) peut porter un avis affiché sur la
-- landing marketing : métrique héros, citation, auteur, lien vers son site et
-- logo. Désactivé par défaut — l'admin l'active au cas par cas depuis le
-- drawer de la carte. Pas de policy RLS : comme tout le CRM, la table prospect
-- se lit uniquement en service role (la landing lit les témoignages activés
-- côté serveur, jamais depuis le navigateur).

alter table public.prospect
  add column testimonial_enabled boolean not null default false,
  add column testimonial_metric text,
  add column testimonial_metric_label text,
  add column testimonial_quote text,
  add column testimonial_author text,
  add column testimonial_url text,
  add column testimonial_logo_url text;

-- Index partiel : la landing ne lit que les témoignages activés (poignée de lignes).
create index prospect_testimonial_enabled_idx on public.prospect (testimonial_enabled) where testimonial_enabled;
