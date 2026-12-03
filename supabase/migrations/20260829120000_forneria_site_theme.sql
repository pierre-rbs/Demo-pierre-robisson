-- Forneria — thème sur-mesure de la vitrine (offre « site sur-mesure », 499 € HT).
--
-- Un seul jsonb par tenant, écrit à la MAIN par Forneria après la prestation :
-- surcharges de variables CSS, variante de mise en page par zone (registre
-- fermé côté app), paire de polices, et du CSS libre scopé en dernier recours.
-- Le backend reste strictement commun : rien ici n'est lu par les commandes,
-- la carte, le paiement ou le dashboard — seule la couche de rendu de la
-- vitrine le consulte (src/lib/forneria/site-theme.ts).
--
-- '{}' = comportement historique à l'octet près (invariant verrouillé par
-- site-theme.test.ts, même discipline que la colonne `cuisine`).
alter table public.pizzeria
  add column site_theme jsonb not null default '{}'::jsonb;

-- Le thème est un LIVRABLE, pas un réglage tenant. La policy pizzeria_update
-- autorise l'owner à modifier sa ligne : sans ce REVOKE, il pourrait écrire
-- site_theme en tapant l'API REST en direct avec son jeton — et donc injecter
-- du CSS libre dans sa propre vitrine. Les droits colonne s'appliquent avant
-- RLS ; le service role (éditeur admin) n'est pas concerné.
revoke update (site_theme) on public.pizzeria from authenticated, anon;
