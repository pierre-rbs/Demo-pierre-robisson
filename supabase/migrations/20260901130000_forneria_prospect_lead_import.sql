-- Forneria — la fonction d'import du vivier, dans SA migration.
--
-- Elle aurait dû naître avec la table (20260831120000), mais elle y a été
-- ajoutée après coup, alors que ce fichier était déjà appliqué en production :
-- Supabase ne rejoue jamais une migration enregistrée, la fonction n'est donc
-- jamais arrivée et tout import échouait sur un PGRST202. La règle, apprise
-- ici : une migration appliquée quelque part ne se modifie plus, on en écrit
-- une nouvelle.
--
-- create or replace : les environnements où la fonction existe déjà (le local,
-- où elle a été posée à la main) la rejouent sans dommage.

-- Import d'un lot du classeur. En RPC, et pas en upsert PostgREST, pour trois
-- raisons : le lot voyage en POST (400 clés d'import dans une query string
-- dépassent la limite d'URL de la passerelle), le comptage neuf / mis à jour se
-- fait dans la même passe, et surtout le ON CONFLICT peut être écrit à la main
-- — ce qui permet aux liens de se COMPLÉTER au lieu de s'écraser.
create or replace function public.prospect_lead_import(payload jsonb)
returns table (created bigint, updated bigint)
language sql
as $$
  with incoming as (
    -- Un même lot peut porter deux fois la même fiche (feuille retouchée à la
    -- main) : ON CONFLICT refuse de toucher deux fois la même ligne.
    select distinct on (import_key) *
      from jsonb_to_recordset(payload) as x(
        source text, import_key text, score integer, segment text, link_detail text,
        confidence text, name text, city text, postal_code text, address text,
        phone text, website text, manager_name text, opened_on date, siret text,
        facebook_url text, instagram_url text
      )
     where import_key is not null and name is not null
     order by import_key
  ),
  known as (
    -- Lu sur le snapshot d'avant l'insert : les CTE ne se voient pas l'une
    -- l'autre.
    select i.import_key from incoming i join public.prospect_lead l using (import_key)
  ),
  upserted as (
    insert into public.prospect_lead as l (
      source, import_key, score, segment, link_detail, confidence, name, city,
      postal_code, address, phone, website, manager_name, opened_on, siret,
      facebook_url, instagram_url
    )
    select source, import_key, score, segment, link_detail, confidence, name, city,
           postal_code, address, phone, website, manager_name, opened_on, siret,
           facebook_url, instagram_url
      from incoming
    on conflict (import_key) do update set
      source       = excluded.source,
      score        = excluded.score,
      segment      = excluded.segment,
      link_detail  = excluded.link_detail,
      confidence   = excluded.confidence,
      name         = excluded.name,
      city         = excluded.city,
      postal_code  = excluded.postal_code,
      address      = excluded.address,
      phone        = excluded.phone,
      manager_name = excluded.manager_name,
      opened_on    = excluded.opened_on,
      siret        = excluded.siret,
      -- Les liens se complètent : le classeur laisse la colonne Instagram vide,
      -- c'est l'admin qui la remplit en repérant. Une extraction plus fraîche
      -- n'a pas à effacer ce travail. Idem pour notes, prospect_id, promoted_at
      -- et dismissed_at, absents de la liste : ils ne bougent pas.
      website      = coalesce(excluded.website, l.website),
      facebook_url = coalesce(excluded.facebook_url, l.facebook_url),
      instagram_url = coalesce(excluded.instagram_url, l.instagram_url),
      updated_at   = now()
    returning 1
  )
  select (select count(*) from incoming) - (select count(*) from known),
         (select count(*) from known);
$$;

revoke execute on function public.prospect_lead_import(jsonb) from public, anon, authenticated;

