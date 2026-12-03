-- Forneria — la doctrine du blog plateforme, en base plutôt qu'en dur.
--
-- Le blog s'ouvre au serveur MCP : Claude Desktop y écrit des articles sans
-- passer par le navigateur. Écrire suppose de savoir pour qui, comment et à
-- quelles conditions — ces règles étaient jusqu'ici dans la tête de l'admin.
-- Elles prennent une table, sur le modèle exact de content_guideline : lues
-- par blog_doctrine côté MCP, éditables dans l'onglet « Règles » du dashboard.
--
-- Aucune policy RLS, comme les deux tables blog_* : « admin plateforme »
-- n'existe pas côté RLS (env var PLATFORM_ADMIN_EMAILS), tout passe par le
-- service role après gate.
create table public.blog_guideline (
  id uuid primary key default gen_random_uuid(),
  -- cadrage : à qui l'on parle et ce que le blog ne fait pas.
  -- structure : la forme attendue d'un article.
  -- seo : les cibles chiffrées, celles que blogSeoAnalysis mesure.
  -- regle_rouge : ce qui ne se négocie pas.
  section text not null check (section in ('cadrage', 'structure', 'seo', 'regle_rouge')),
  title text not null,
  body text not null,                               -- html (RichTextEditor)
  position integer not null
);

alter table public.blog_guideline enable row level security;

-- Le journal des coûts accueille la couverture d'article générée : c'est le
-- seul geste payant que le serveur MCP sache faire, il doit se voir passer.
alter table public.platform_cost drop constraint platform_cost_kind_check;
alter table public.platform_cost add constraint platform_cost_kind_check
  check (kind in ('letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
                  'menu-import', 'google-photos', 'content-assist', 'lead-enrich',
                  'blog-cover'));

-- --------------------------------------------------------------- La doctrine

insert into public.blog_guideline (section, title, body, position) values
  ('cadrage', $c$À qui l'on parle$c$,
   $c$<p>Au gérant de pizzeria, jamais au mangeur de pizza. Une visite d'amateur de pizza vaut zéro, une visite de gérant en vaut cent — tout arbitrage de sujet, de titre et de mot-clé se tranche là. Le lecteur type tient sa boutique depuis des années, connaît son métier mieux que nous, et cherche une réponse à un problème précis qu'il a eu cette semaine.</p>$c$, 1),

  ('cadrage', $c$Ce que le blog vient chercher$c$,
   $c$<p>Des requêtes Google que tape un pizzaiolo : « coût matière pizza », « logiciel de caisse pizzeria », « obligation affichage allergènes ». Le blog est un canal d'acquisition, pas une vitrine : chaque article doit répondre à une question réelle et se suffire à lui-même. Un article qui n'existe que pour placer Forneria ne se lit pas et ne se classe pas.</p>$c$, 2),

  ('cadrage', $c$Ce que le blog ne fait pas$c$,
   $c$<p>Il ne parle pas de recettes ni de cuisine : le pizzaiolo n'a rien à apprendre de nous là-dessus, et lui en parler abîme la crédibilité du reste. Il ne fait pas d'actualité chaude non plus — un article doit valoir autant dans dix-huit mois qu'aujourd'hui.</p>$c$, 3),

  ('structure', $c$La forme d'un article$c$,
   $c$<ul><li>un chapeau de deux ou trois phrases qui pose le problème, avant le premier sous-titre — c'est ce que Google affiche et ce qui décide de la lecture</li><li>trois à cinq sous-titres H2, chacun une question ou une étape</li><li>du concret et des chiffres : un pourcentage, un euro, une durée valent trois phrases d'explication</li><li>une conclusion qui donne le geste suivant, pas un résumé</li></ul>$c$, 1),

  ('structure', $c$Où Forneria apparaît$c$,
   $c$<p>Une fois, à la fin, et seulement si le sujet l'amène naturellement. Le corps de l'article doit rester utile à quelqu'un qui ne deviendra jamais client. Un article « Nouveautés Forneria » est le seul cas où le produit tient le premier rôle.</p>$c$, 2),

  ('structure', $c$Le maillage interne$c$,
   $c$<p>Au moins deux articles liés, choisis parce qu'ils prolongent vraiment la lecture — pas pour remplir le critère. C'est ce qui fait rester le lecteur et ce qui distribue l'autorité entre les pages.</p>$c$, 3),

  ('seo', $c$Les cibles chiffrées$c$,
   $c$<ul><li>titre : 50 à 60 caractères</li><li>méta-description : 140 à 160 caractères</li><li>slug : 60 caractères au maximum, sans mot vide</li><li>corps : 800 mots au minimum</li><li>une image de couverture, toujours</li><li>au moins un sous-titre H2</li><li>au moins deux articles liés</li></ul><p>Ce sont les sept critères que le score de l'éditeur mesure. Le score n'empêche jamais de publier : il dit ce qui reste à faire.</p>$c$, 1),

  ('seo', $c$Le titre et la description$c$,
   $c$<p>Le titre porte la requête telle qu'elle se tape, pas telle qu'elle s'écrit joliment. La description n'est pas un résumé : c'est l'argument qui fait cliquer depuis une page de résultats, et elle se termine sur ce que le lecteur va obtenir.</p>$c$, 2),

  ('regle_rouge', $c$Jamais de mépris pour le métier$c$,
   $c$<p>Ni pour le pizzaiolo, ni pour sa clientèle, ni pour sa façon de travailler. On ne dit pas qu'il s'y prend mal, qu'il est en retard ou que ses clients sont difficiles. On valorise ce qu'il fait déjà, et Forneria vient <strong>en plus</strong>, jamais en remplacement. Une phrase qui pourrait être lue de travers par un gérant fatigué un dimanche soir se réécrit.</p>$c$, 1),

  ('regle_rouge', $c$Pas de promesse chiffrée qu'on ne tient pas$c$,
   $c$<p>Aucun « +30 % de chiffre d'affaires » sorti de nulle part. Les chiffres cités viennent d'une source nommée ou de nos propres données, et se présentent comme ce qu'ils sont : un ordre de grandeur, pas une garantie.</p>$c$, 2),

  ('regle_rouge', $c$Un seul H1, celui de la page$c$,
   $c$<p>Le titre de l'article est déjà le H1 de la page. Le corps commence à H2 — un second H1 est une faute que Google voit tout de suite.</p>$c$, 3);
