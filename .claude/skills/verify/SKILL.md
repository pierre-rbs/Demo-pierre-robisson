---
name: verify
description: Recette de vérification runtime de Forneria (pizza-saas) en local — lancer l'app, exercer vitrine/cron/emails, observer.
---

# Vérifier Forneria en local

## Lancer

- Supabase local doit tourner (`npm run db:start`) — API 54331, Postgres 54332, Studio 54333, **Mailpit 54334** (SMTP sur 54325).
- App : `npm run dev` (port **3100**). En arrière-plan, le process meurt parfois entre deux commandes → revérifier `curl -s http://localhost:3100/` avant chaque étape.
- Migrations : `supabase migration up`, puis **régénérer les types** : `npm run db:types` (sinon tsc casse sur les nouvelles colonnes).

## Données de test

- Base : `psql "postgresql://postgres:postgres@127.0.0.1:54332/postgres"`. `psql` n'est pas installé sur l'hôte → passer par le conteneur :
  `docker exec supabase_db_pizza-saas psql -U postgres -d postgres -Atc "<sql>"`.
- Pas de `supabase/seed.sql` (`[db.seed] sql_paths = []`) : les vitrines démo sont insérées **par les migrations** (`20260620…forneria_schema`, `20260811…demo_storefronts`, `20260830…demo_la_planque`), donc présentes dès `supabase start` / `db reset`. Six pizzerias, toutes `published = true`, `is_demo = true` (hors sitemap, robots noindex), `owner_id NULL`, ids déterministes `00000000-0000-0000-0000-0000000000xx` :
  - `bella-napoli` (`…aa`, cuisine pizzeria) — 18 items dont **Margherita**, `rating`/`badges` renseignés ; la référence pour les tests de commande.
  - `smash-club` (`…ab`, burger), `la-taqueria` (`…ac`, tacos), `bao-wok` (`…ad`, asiatique), `racines` (`…ae`, sain) — 18 items chacune, plats principaux en `type = 'pizza'`.
  - `la-planque` (`…b0`, pizzeria) — 27 items, `site_theme` sur-mesure, `reservation.enabled = true` (40 couverts, service Soir 18:30–22:30), une ligne `prospect` au stade `a_prospecter` (la migration 20260925150000 l'y a déplacée depuis `demo_creee`, étape retirée).
- **Aucune démo n'a de logo ni d'image de plat** (`pizzeria.logo_url`, `menu_item.image_url` / `uploaded_image_url` / `ai_image_url` tous NULL). Pour un test qui en dépend (logo en en-tête d'email, photos dans la confirmation, visionneuse 3D), poser une URL à la main :
  `update pizzeria set logo_url = '<url>' where slug = 'bella-napoli';`
  `update menu_item set image_url = '<url>' where pizzeria_id = '00000000-0000-0000-0000-0000000000aa' and name = 'Margherita';`
  (Les slugs `test` et `da-luigi` cités autrefois ici venaient d'une base locale, jamais des migrations.)
- Table commandes = `pizza_order` (items en jsonb `[{id,name,qty}]`), la vitrine est anonyme (service client).
- Pour tester un flux serveur sans navigateur : insérer une ligne `pizza_order` (source `'ligne'`, email non null) puis exercer la surface HTTP.

## Surfaces

- **Cron emails** : `GET /api/cron/emails` avec `Authorization: Bearer $CRON_SECRET`.
  ⚠️ La ligne `CRON_SECRET=` de `.env.local` a un **commentaire inline** (`# … Vercel`) : extraire avec
  `sed -nE 's/^CRON_SECRET=[[:space:]]*([^#]*).*/\1/p' .env.local | sed 's/[[:space:]]*$//'` — un `cut -d= -f2` envoie le commentaire et donne un 401.
- **Retour paiement Stancer** (sans Stancer) : poser `payment_status='paid'` sur une commande puis `curl "http://localhost:3100/<slug>/commande/retour?order=<id>"` — exerce resolvePayment (emit + email). Recharger pour tester l'idempotence.
- **Emails** : Mailpit API — recherche `curl "http://127.0.0.1:54334/api/v1/search?query=to:<adresse>"`, contenu `curl http://127.0.0.1:54334/api/v1/message/<ID>` (champs `Text`, `HTML`).
- **File d'emails** : tout `sendEmail()` insère dans `email_outbox` puis draine via `after()` (Resend si RESEND_API_KEY, sinon SMTP local). Vérifier la livraison dans Mailpit ET l'état des lignes (`status`, `attempts`, `sent_at`) ; le cadencement ≤ 2/s se lit sur les deltas de `sent_at`. Le cron draine aussi (passe `outbox`).

## Nettoyage

Supprimer `order_event` avant `pizza_order` (FK). Les emails Mailpit peuvent rester.
