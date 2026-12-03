-- Forneria — l'espace « Contenu » : la stratégie éditoriale Instagram de la
-- plateforme, rapatriée dans le dashboard. Elle vivait dans des documents
-- éparpillés hors du produit : le planning n'avançait pas post par post et la
-- doctrine des six types n'était éditable nulle part. Trois tables, tout le
-- contenu en base — le seed ci-dessous est le seul contenu figé du build.
--
-- structure / copy_rules / content_guideline.body stockent du HTML (éditeur
-- TipTap du dashboard), rendu avec la classe .forn-richtext — même convention
-- que prospect_script.body. Les identifiants techniques cités dans les règles
-- sont en <em> : .forn-richtext ne style ni <code> ni <pre>.
--
-- Aucune policy RLS : « admin plateforme » n'existe pas côté RLS (env var
-- PLATFORM_ADMIN_EMAILS), tout passe par le service role après gate
-- isPlatformAdminEmail — même posture que platform_note / platform_cost.
--
-- Le contenu français est du contenu : guillemets « », tirets cadratins,
-- flèches → et points médians sont recopiés au caractère près depuis la spec
-- (docs/specs/05-espace-contenu-instagram.md). Dollar-quoting partout sur les
-- textes : les apostrophes sont trop nombreuses pour un doublage fiable.

-- Les six types de posts : la doctrine. Éditable, mais rarement éditée.
create table public.content_post_type (
  id text primary key,                              -- 'P1' … 'P6'
  label text not null,
  job text not null,                                -- ce que le type fait pour la conversion
  background text not null,                         -- libellé du fond : tomate, crème, encre…
  background_hex text not null,                     -- la pastille de couleur dans l'UI
  format text not null check (format in ('statique', 'carrousel')),
  -- Cadence mensuelle : c'est CETTE colonne que lit la génération du mois
  -- suivant (content-schedule.ts), pas une constante du code.
  monthly_target integer not null,
  boostable boolean not null default true,
  structure text not null,                          -- html : l'anatomie du visuel
  copy_rules text not null,                         -- html : les règles d'écriture
  examples jsonb not null default '[]'::jsonb,      -- [{ text, note }]
  caption_guidance text not null,
  template_url text,
  position integer not null
);

-- Le planning : une ligne par post, du brouillon au permalien.
create table public.content_post (
  id uuid primary key default gen_random_uuid(),
  -- Jour local (Europe/Paris), sans heure : le planning se raisonne en jours,
  -- jamais en instants UTC.
  scheduled_for date not null,
  type_id text not null references public.content_post_type(id),
  status text not null default 'a_faire'
    check (status in ('a_faire', 'pret', 'publie', 'abandonne')),
  headline text not null,                           -- la phrase qui va sur le visuel
  visual_note text,                                 -- surtitre, taille de corps, mise en page
  caption text not null default '',                 -- la légende, telle qu'elle sera collée
  slides jsonb,                                     -- [{ n, label, note }], null si statique
  -- Rempli au passage en 'publie', remis à null à la sortie. Invariant tenu
  -- par l'action serveur (upsertPost), pas par un trigger : la règle doit
  -- rester lisible et testable côté applicatif.
  published_at timestamptz,
  permalink text,
  notes text,                                       -- ce qu'on observe après coup
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index content_post_scheduled_for_idx on public.content_post (scheduled_for);

create trigger content_post_updated_at
  before update on public.content_post
  for each row execute function update_updated_at_column();

-- Cadrage, invariants, règles rouges.
create table public.content_guideline (
  id uuid primary key default gen_random_uuid(),
  section text not null check (section in ('cadrage', 'invariant', 'regle_rouge')),
  title text not null,
  body text not null,                               -- html
  position integer not null
);

alter table public.content_post_type enable row level security;
alter table public.content_post enable row level security;
alter table public.content_guideline enable row level security;

-- ---------------------------------------------------------------- Les six types

insert into public.content_post_type
  (id, label, job, background, background_hex, format, monthly_target, boostable,
   structure, copy_rules, examples, caption_guidance, template_url, position)
values
  ('P1', $c$La punchline$c$,
   $c$une phrase sur le problème, zéro produit. Le type qui arrête le pouce.$c$,
   $c$tomate$c$, '#C63D26', 'statique', 3, true,
   $c$<ul><li>surtitre discret en haut (un mot)</li><li>la phrase en capitales, 3 à 4 lignes, centrée verticalement</li><li>bandeau signature en bas</li><li>aucune image, aucune icône</li></ul>$c$,
   $c$<ul><li>50 à 90 signes — au-delà le corps chute et la vignette devient illisible</li><li>un constat, jamais une promesse (la promesse tue l'effet miroir)</li><li>elle doit pouvoir être dite à voix haute d'un trait</li></ul>$c$,
   $c$[
     {"text": "« Au téléphone, personne ne vend le tiramisu. »", "note": "la phrase mère, celle de la landing ; elle sert de repère de ton pour toutes les autres."},
     {"text": "« Ton four sort huit pizzas en quinze minutes. Ton téléphone n'en sait rien. »", "note": "angle capacité : le rush subi plutôt que prévu."},
     {"text": "« Vendredi, 19 h 30. Ton meilleur commercial est en train de décrocher. »", "note": "angle coût caché du téléphone."},
     {"text": "« Une commande notée à la volée, c'est une pizza refaite. »", "note": "angle erreur, concret, tout le monde l'a vécu."}
   ]$c$::jsonb,
   $c$courte, deux ou trois phrases qui déroulent le constat, puis une seule question ouverte. Pas de lien dans la légende — lien en bio.$c$,
   'https://claude.ai/code/artifact/1e8edadf-1a04-4f59-b5a3-d464e99cc671', 1),

  ('P2', $c$La démonstration$c$,
   $c$des captures réelles de l'outil, annotées. Le type qui répond à « c'est du vent ou ça existe ? ».$c$,
   $c$crème$c$, '#F8F1E2', 'carrousel', 2, true,
   $c$<ul><li>slide 1 fond tomate, une phrase qui promet de montrer</li><li>slides 2 et 3 fond crème, la capture dans un cadre blanc entouré de blanc, avec une seule annotation par slide</li><li>slide 4 fond encre, l'offre nue</li></ul>$c$,
   $c$<ul><li>une capture = une annotation = un bénéfice, jamais deux flèches sur la même image</li><li>les captures sont recadrées serré sur la zone qui compte, jamais un écran entier réduit</li><li>zéro donnée client réelle à l'écran, noms et références de démo uniquement</li></ul>$c$,
   $c$[
     {"text": "L'écran cuisine", "note": "les commandes qui avancent : reçue, en préparation, prête."},
     {"text": "La charge du four", "note": "créneau par créneau. « Créneau plein = fermé à la commande. » Le sujet le plus différenciant."},
     {"text": "La carte importée en photo", "note": "tu prends ta carte papier en photo, elle se remplit. Effet immédiat."},
     {"text": "Le site sur le téléphone du client", "note": "la vitrine, dans une main, pas dans un navigateur."}
   ]$c$::jsonb,
   $c$c'est le post à envoyer en DM quand on demande « ça ressemble à quoi ? ». À garder épinglé dans les trois premiers du profil.$c$,
   'https://claude.ai/code/artifact/1e8edadf-1a04-4f59-b5a3-d464e99cc671', 2),

  ('P3', $c$Le calcul$c$,
   $c$un mécanisme d'argent, posé en chiffres. Le type qui transforme une intuition en décision.$c$,
   $c$encre$c$, '#141210', 'statique', 1, true,
   $c$<ul><li>surtitre nommant le calcul</li><li>un tableau de trois à cinq lignes, prix alignés à droite en chiffres tabulaires</li><li>une ligne de total séparée par un filet, en ambre</li><li>une phrase de chute sous le total</li></ul>$c$,
   $c$<ul><li>le chiffre est démontré à l'écran, pas affirmé — le lecteur doit pouvoir refaire l'addition</li><li>les hypothèses sont visibles (panier de départ, nombre de soirs)</li><li>aucun résultat client tant qu'aucun client ne l'a mesuré</li></ul>$c$,
   $c$[
     {"text": "25,00 € → 35,50 €", "note": "le même client, trois questions que personne n'a le temps de poser au téléphone. Le calcul phare."},
     {"text": "79 € HT ÷ 30 soirs = 2,63 € par soir", "note": "le prix ramené à l'unité de temps du métier."},
     {"text": "Un pourcentage sur chaque commande, contre un montant fixe", "note": "deux colonnes, une pizzeria fictive à 3 000 € de commandes en ligne."}
   ]$c$::jsonb,
   $c$détaille les hypothèses et invite à refaire le sien. C'est le post à envoyer quand un prospect dit « oui mais 79 € par mois ».$c$,
   'https://claude.ai/code/artifact/1e8edadf-1a04-4f59-b5a3-d464e99cc671', 3),

  ('P4', $c$L'objection$c$,
   $c$une phrase de pizzaiolo, une réponse en quatre mots. Le type qui désamorce avant la conversation.$c$,
   $c$basilic$c$, '#2F5D3A', 'statique', 2, true,
   $c$<ul><li>surtitre « Ce qu'on me dit »</li><li>l'objection entre guillemets, en italique, corps réduit, mot pour mot comme un gérant la dirait</li><li>la réponse en capitales, deux à cinq mots, dominante</li><li>le développement va dans la légende, jamais dans le visuel</li></ul>$c$,
   $c$<ul><li>la réponse ne contredit jamais le pizzaiolo — elle lui donne raison, puis déplace le sujet</li><li>une objection réellement entendue en prospection vaut mieux qu'une objection imaginée</li><li>réponse ≤ 30 signes</li></ul>$c$,
   $c$[
     {"text": "« Mes clients commandent par téléphone. » → Tant mieux. Garde le téléphone.", "note": "Forneria vient en plus, pas en remplacement. L'objection n° 1."},
     {"text": "« Je n'y connais rien en informatique. » → Tu sais utiliser un smartphone ?", "note": "tout se règle depuis le tableau de bord."},
     {"text": "« Ça va me prendre des semaines. » → Un après-midi.", "note": "souvent moins, la carte s'importe en photo."},
     {"text": "« Et si je veux arrêter ? » → Tu arrêtes.", "note": "sans engagement, 14 jours d'essai."},
     {"text": "« J'ai déjà une page Facebook. » → Une page ne prend pas les commandes.", "note": "distingue vitrine sociale et outil de vente."}
   ]$c$::jsonb,
   $c$le type le plus utile en conversation. Quand un prospect sort l'objection en DM, tu réponds et tu envoies le post. La légende reprend la réponse de la FAQ du site.$c$,
   'https://claude.ai/code/artifact/1e8edadf-1a04-4f59-b5a3-d464e99cc671', 4),

  ('P5', $c$La vitrine$c$,
   $c$le site d'une pizzeria, dans un téléphone. Le type de la projection : « ça, ce serait moi ».$c$,
   $c$dégradé trattoria$c$, '#C63D26', 'statique', 1, true,
   $c$<ul><li>fond en dégradé trattoria (ambre → tomate → braise), le seul type qui l'utilise</li><li>un mockup de téléphone centré</li><li>surtitre = le nom de la pizzeria ou le délai</li><li>variante forte à deux téléphones, avant / après</li></ul>$c$,
   $c$<ul><li>le visuel montre, il n'explique pas — trois mots au maximum en plus du nom</li><li>une pizzeria réelle nommée ou reconnaissable exige son accord écrit, sinon démo neutre</li></ul>$c$,
   $c$[
     {"text": "bella-napoli.fr", "note": "la démo maison, toujours disponible, aucun accord à demander."},
     {"text": "« J'ai fait le site de cette pizzeria. Elle ne me l'avait pas demandé. »", "note": "le pont direct vers la démarche de démo pré-créée du CRM. Le post le plus rentable du lot."},
     {"text": "Avant / après", "note": "page Facebook figée à gauche, vitrine qui prend les commandes à droite."}
   ]$c$::jsonb,
   $c$termine par l'offre de démo — « Dis-moi le nom de ta pizzeria, je te renvoie ton site fait. » C'est la légende qui génère le plus de DM entrants.$c$,
   'https://claude.ai/code/artifact/1e8edadf-1a04-4f59-b5a3-d464e99cc671', 5),

  ('P6', $c$Le visage$c$,
   $c$Pierre. Le type qui fait qu'un DM vient de quelqu'un plutôt que d'un logo.$c$,
   $c$photo$c$, '#322D27', 'statique', 1, false,
   $c$<ul><li>une photo plein cadre</li><li>dégradé encre du milieu vers le bas</li><li>la phrase en bas, capitales, deux lignes</li><li>signature avec le prénom — le seul type où il apparaît</li></ul>$c$,
   $c$<ul><li>à la première personne, seul type où le « je » est autorisé dans le visuel</li><li>aucune fonctionnalité citée — ce post ne vend rien, il présente quelqu'un</li></ul>$c$,
   $c$[
     {"text": "« Toi la pâte, moi le code. »", "note": "la phrase de la page « à propos ». Le meilleur candidat pour le tout premier post du compte."},
     {"text": "« Pourquoi je ne prends pas de commission »", "note": "la position de fond, en une photo et trois phrases de légende."},
     {"text": "« J'ai passé la soirée en cuisine chez un client »", "note": "preuve de terrain, à produire dès que l'occasion se présente."}
   ]$c$::jsonb,
   $c$la plus longue du lot, c'est ici qu'on peut raconter. Ce post doit rester dans les neuf premières cases en permanence.$c$,
   'https://claude.ai/code/artifact/1e8edadf-1a04-4f59-b5a3-d464e99cc671', 6);

-- ------------------------------------- Cadrage, invariants et règles rouges

insert into public.content_guideline (section, title, body, position) values
  ('cadrage', $c$L'écran de crédibilité$c$,
   $c$<p>Le cold DM fait le travail d'approche, le profil fait le travail de rassurance. Le pizzaiolo ne lit pas les posts : il regarde la grille, et il décide. Conséquence de design : chaque visuel doit être lisible en vignette, sans zoom, et les neuf premières cases doivent former un ensemble qui a l'air tenu par quelqu'un.</p>$c$, 1),

  ('cadrage', $c$La banque créative des ads$c$,
   $c$<p>Chaque post organique est un créa testable en payant. Ce qui se traduit par une contrainte dure : <strong>un post = une idée</strong>. Pas deux arguments, pas de liste à puces dans le visuel.</p>$c$, 2),

  ('cadrage', $c$Ce que le compte ne fait pas$c$,
   $c$<p>Chercher de la portée organique auprès des consommateurs de pizza. Une vue d'un amateur de pizza vaut zéro. Une vue d'un gérant en vaut cent. Tout arbitrage se tranche là.</p>$c$, 3),

  ('invariant', $c$Format — 1080 × 1350 px (4:5)$c$,
   $c$<p>Le message principal reste dans le carré central 1080 × 1080, la zone qui survit à tous les recadrages (vignette de grille, aperçu d'ads, partage en story). Les 135 px du haut et du bas ne portent que du décor et la signature.</p>$c$, 1),

  ('invariant', $c$Typographie — les styles du design system$c$,
   $c$<p>display (la phrase forte) : Oswald 700, capitales, tracking −0,01 em, interligne 1,0. eyebrow (le surtitre) : Oswald 500, capitales, tracking 0,18 em. price (les chiffres) : Oswald 500, chiffres tabulaires. body : Hanken Grotesk 400/500. Aucune troisième police.</p>$c$, 2),

  ('invariant', $c$Signature — toujours en bas, toujours pareil$c$,
   $c$<p>Le lockup Forneria à gauche, forneria.fr à droite. Crème sur fond sombre, encre sur fond crème. Même hauteur sur les six types : c'est le fil qui coud la grille.</p>$c$, 3),

  ('invariant', $c$Voix — tutoiement, vocabulaire de métier$c$,
   $c$<p>On dit four, créneau, coup de feu, carte, pizzaiolo. On ne dit jamais solution, digitalisation, optimiser, révolutionner. La règle de test : est-ce qu'un gérant dirait cette phrase à un autre gérant ? À ne pas confondre avec la voix de la vitrine (<em>brand-voice</em> du design system), qui est celle d'une pizzeria s'adressant à ses clients.</p>$c$, 4),

  ('invariant', $c$Couleurs — un type, un fond$c$,
   $c$<p>Tomate #C63D26, encre #141210, basilic #2F5D3A, crème #F8F1E2, ambre #E0A23A. C'est ce qui donne son rythme à la grille. Un visuel dont on ne sait pas dire à quel type il appartient rien qu'à sa couleur est un visuel raté.</p>$c$, 5),

  ('invariant', $c$Rayons, ombres, espacements$c$,
   $c$<p>Cadres de capture en <em>--radius-md</em> 14 px, pastilles en <em>--radius-sm</em> 10 px, ombre chaude <em>--shadow-md</em>, jamais d'ombre bleutée. Grille de 4 px, marge des planches 96 px.</p>$c$, 6),

  ('regle_rouge', $c$Aucun témoignage tant qu'aucun client n'a parlé$c$,
   $c$<p>Les avis présents dans le code du site (Pascal chez Amore, Camille chez Verte Cantine…) sont des <em>fallbackTestimonials</em> affichés en attendant de vrais retours. Publiés tels quels sur Instagram, ce sont de faux avis. Ils restent hors du compte jusqu'à ce qu'un client réel accepte d'être cité.</p>$c$, 1),

  ('regle_rouge', $c$Pas de pourcentage attribué à une plateforme nommée$c$,
   $c$<p>Les taux qui circulent sur les blogs du secteur viennent de concurrents, sont approximatifs, variables selon les contrats et non datés. En France la publicité comparative est licite mais doit être objective, vérifiable et non trompeuse. Le plus sûr et le plus efficace : décrire le modèle — « un pourcentage sur chaque commande, tous les mois, à vie » — sans nommer personne.</p>$c$, 2),

  ('regle_rouge', $c$Le « + 15 % de panier » est un ordre de grandeur, pas un résultat$c$,
   $c$<p>Tant que ce n'est pas mesuré sur de vrais clients, le formuler comme un mécanisme (« en ligne, le dessert est proposé à chaque commande ») plutôt que comme une performance garantie.</p>$c$, 3),

  ('regle_rouge', $c$Une pizzeria reconnaissable exige son accord écrit$c$,
   $c$<p>Nom, enseigne, devanture, capture de son site : accord avant publication. Pour les démos non sollicitées, montrer le site sans identifier l'établissement tant que le gérant n'a pas répondu.</p>$c$, 4),

  ('regle_rouge', $c$Le prix s'affiche toujours en HT$c$,
   $c$<p>79 € HT/mois, jamais « 79 € ». On s'adresse à des professionnels : ils lisent en HT, et l'omission se retourne contre nous au moment de la facture.</p>$c$, 5);

-- ------------------------------------------------- Les dix premiers posts
-- Légendes recopiées mot pour mot depuis la planche éditoriale : ce sont
-- elles qu'on colle dans Instagram, elles ne se réécrivent pas au moment de
-- publier. Paragraphes séparés par une ligne vide, comme dans l'app.

insert into public.content_post (scheduled_for, type_id, status, headline, visual_note, caption, slides) values
  ('2026-08-24', 'P6', 'a_faire',
   $c$Toi la pâte, moi le code.$c$,
   $c$ta photo en plein cadre, la phrase en bas$c$,
   $c$Je m'appelle Pierre. Je ne sais pas étirer une pâte, mais je sais faire un site qui prend des commandes.

Depuis un an je construis Forneria : le site de ta pizzeria, la commande en ligne, le click & collect, l'écran en cuisine. Sans commission sur tes ventes — un abonnement, point.

Ici je vais montrer ce que ça donne, et raconter ce que j'apprends en parlant à des pizzaiolos. Si tu en es un, tu es au bon endroit.$c$,
   null),

  ('2026-08-26', 'P1', 'a_faire',
   $c$Au téléphone, personne ne vend le tiramisu.$c$,
   $c$surtitre : Pizzeria$c$,
   $c$Le coup de feu, le four, le téléphone qui sonne. Tu notes deux Regina, une Diavola, tu raccroches.

Personne n'a proposé la burrata. Ni la limonade. Ni le tiramisu. Pas par négligence — parce qu'il n'y a pas le temps.

En ligne, la question se pose toute seule, à chaque commande, sans que personne ait à la poser.

Et chez toi, sur combien de commandes tu arrives à proposer un dessert ?$c$,
   null),

  ('2026-08-31', 'P1', 'a_faire',
   $c$Vendredi, 19 h 30. Ton meilleur commercial est en train de décrocher.$c$,
   $c$surtitre : Le coût du téléphone — taille de corps M, la phrase est longue$c$,
   $c$Le vendredi soir, la personne la plus utile de ta pizzeria passe une partie du service à répéter les horaires et à réexpliquer la carte.

Ce n'est pas du temps perdu — c'est du temps que tu paies au tarif d'un service, pour faire un travail qu'une page fait toute seule.

Le téléphone garde sa place. Il n'a juste pas besoin d'être le seul.$c$,
   null),

  ('2026-09-02', 'P2', 'a_faire',
   $c$Voilà ce que tu vois à 19 h 30$c$,
   null,
   $c$Pas de promesse aujourd'hui, juste l'écran.

Les commandes arrivent en cuisine et avancent par étapes : reçue, en préparation, prête. À côté, la charge du four se remplit créneau par créneau — tu vois le rush arriver au lieu de le prendre dans la figure. Quand un créneau est plein, il se ferme tout seul.

C'est tout. Pas de tableau de bord à apprendre, pas de formation.

Une question sur un écran en particulier ? Écris-moi.$c$,
   $c$[
     {"n": 1, "label": "« Voilà ce que tu vois à 19 h 30 »", "note": "template P1 fond tomate"},
     {"n": 2, "label": "écran cuisine", "note": "annotation « Reçue, en préparation, prête. D'un geste. »"},
     {"n": 3, "label": "charge du four", "note": "annotation « Créneau plein = fermé à la commande. »"},
     {"n": 4, "label": "l'offre"}
   ]$c$::jsonb),

  ('2026-09-04', 'P4', 'a_faire',
   $c$« Mes clients commandent par téléphone depuis toujours. » → Tant mieux. Garde le téléphone.$c$,
   null,
   $c$C'est ce qu'on me dit le plus souvent, et c'est vrai : tes habitués ont leurs habitudes, et elles marchent.

Alors rien ne change pour eux. Le téléphone continue.

Ce qui change, c'est ce qui se passe à côté : les commandes qui passent en ligne passent devant les suppléments, les boissons et les desserts, et remplissent ton fichier client au passage.

L'un n'empêche pas l'autre. Forneria vient en plus, pas en remplacement.$c$,
   null),

  ('2026-09-07', 'P1', 'a_faire',
   $c$Une commande notée à la volée, c'est une pizza refaite.$c$,
   $c$surtitre : Le coup de feu$c$,
   $c$Sans oignons. Sur la deuxième, pas sur la première. Livraison, pas à emporter.

Dans le bruit d'un vendredi soir, ça se note sur un carnet, ça se crie à travers le labo, et parfois ça finit au four dans le mauvais sens.

Une commande écrite par le client lui-même ne se trompe pas d'adresse.$c$,
   null),

  ('2026-09-09', 'P3', 'a_faire',
   $c$25,00 € → 35,50 €$c$,
   $c$tableau : 2 × Regina 25,00 · burrata 2,50 · limonade 3,50 · tiramisu 4,50 ; chute : Trois questions que personne n'a le temps de poser au téléphone$c$,
   $c$Le même client, la même commande, le même soir.

Deux Regina, ça fait 25 €. La burrata, la limonade et le tiramisu, ça fait 35,50 €. Personne n'a forcé la main à personne : on a juste posé trois questions au bon moment.

Refais le calcul avec ta carte et ton panier moyen. C'est cet écart-là qui décide si un outil de commande te coûte de l'argent ou t'en rapporte.$c$,
   null),

  ('2026-09-14', 'P4', 'a_faire',
   $c$« Ça va me prendre des semaines. » → Un après-midi.$c$,
   null,
   $c$Tu prends ta carte en photo, elle se remplit toute seule. Tu ajustes tes horaires et tes couleurs. Tu es en ligne.

Souvent moins qu'un après-midi. Pas de prestataire à relancer, pas d'allers-retours par mail, pas de devis.

Et le jour où tu changes un prix, c'est toi qui le fais, en trente secondes.$c$,
   null),

  ('2026-09-16', 'P5', 'a_faire',
   $c$bella-napoli.fr$c$,
   $c$surtitre : En ligne en un après-midi$c$,
   $c$Voilà à quoi ressemble une pizzeria en ligne : la carte, le concept, les infos pratiques, et un bouton pour commander. Pas une page figée — un site qui encaisse.

Le nom de domaine est inclus, le certificat aussi.

Envie de voir ce que ça donnerait avec ton nom et ta carte ? Écris-moi le nom de ta pizzeria en commentaire ou en message, je te renvoie ton site fait. Gratuit, sans rien en échange.$c$,
   null),

  ('2026-09-18', 'P2', 'a_faire',
   $c$Ta carte, en photo$c$,
   null,
   $c$La partie que tout le monde redoute quand on parle de site : ressaisir la carte. Quarante pizzas, les ingrédients, les prix, les tailles.

Tu la prends en photo. Elle se remplit.

Tu relis, tu corriges les deux ou trois lignes que la machine a mal lues, et c'est fini. C'est la démonstration qui fait le plus d'effet en rendez-vous — autant qu'elle serve ici.$c$,
   $c$[
     {"n": 1, "label": "« Ta carte, en photo »", "note": "template P1 fond tomate"},
     {"n": 2, "label": "la carte papier photographiée", "note": "annotation « Tu la prends en photo. »"},
     {"n": 3, "label": "la carte remplie dans le tableau de bord", "note": "annotation « Elle se remplit toute seule. »"},
     {"n": 4, "label": "l'offre"}
   ]$c$::jsonb);
