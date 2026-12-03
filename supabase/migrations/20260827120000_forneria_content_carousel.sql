-- Forneria — P4 « L'objection » se décline en carrousel, sans cesser d'être un
-- statique. Le pouce s'arrête sur une phrase qu'un gérant a déjà dite, la
-- réponse arrive au swipe suivant, la preuve derrière : le type y gagne, mais
-- le statique reste son mode courant. Le format d'un post appartient déjà au
-- POST (content_post.slides, migration précédente) — ce qui manquait, c'est la
-- doctrine du carrousel côté TYPE : l'anatomie à rappeler dans le brief de la
-- planche, et le découpage de départ que le panneau propose en un clic.
--
-- Deux colonnes génériques, pas une colonne « P4 » : n'importe quel type peut
-- gagner sa déclinaison. carousel_structure vide = pas de déclinaison, et
-- structure fait foi — c'est le cas de P1, P3, P5, P6, et de P2 dont structure
-- EST déjà l'anatomie d'un carrousel.
--
-- Même convention que la migration d'origine : HTML pour l'éditeur TipTap,
-- dollar-quoting partout sur le français, guillemets « » et points médians
-- recopiés au caractère près.

alter table public.content_post_type
  add column carousel_structure text not null default '',
  add column default_slides jsonb not null default '[]'::jsonb;

comment on column public.content_post_type.carousel_structure is
  'html : l''anatomie quand le post part en carrousel. Vide = pas de déclinaison, structure fait foi.';
comment on column public.content_post_type.default_slides is
  '[{ n, label, note }] — le découpage de départ proposé par le panneau. Même forme que content_post.slides.';

-- P4 · L'objection — quatre slides : l'objection, la réponse, la preuve, l'offre.
update public.content_post_type
   set carousel_structure = $c$<ul><li>slide 1 fond basilic : surtitre « Ce qu'on me dit », l'objection seule entre guillemets, en italique — rien d'autre sur la slide</li><li>slide 2 fond basilic : la réponse en capitales, dominante, deux à cinq mots</li><li>slide 3 fond crème : la preuve — une capture recadrée serré avec une seule annotation, ou deux lignes de développement</li><li>slide 4 fond encre : l'offre nue, comme la dernière slide du P2</li></ul>$c$,
       default_slides = $c$[
         {"n": 1, "label": "l'objection, fond basilic", "note": "mot pour mot comme un gérant la dirait, entre guillemets et en italique — surtitre « Ce qu'on me dit »"},
         {"n": 2, "label": "la réponse, fond basilic", "note": "en capitales, deux à cinq mots, 30 signes au maximum"},
         {"n": 3, "label": "la preuve, fond crème", "note": "une capture recadrée serré avec une seule annotation, ou deux lignes de développement"},
         {"n": 4, "label": "l'offre, fond encre", "note": "l'offre nue, comme la dernière slide du P2"}
       ]$c$::jsonb
 where id = 'P4';

-- P2 · La démonstration — déjà déclaré carrousel, donc pas de carousel_structure
-- (sa structure l'est). Il lui manquait seulement le découpage à proposer :
-- sans lui, le bouton serait mort sur le type où on l'attend le plus.
update public.content_post_type
   set default_slides = $c$[
         {"n": 1, "label": "la promesse, fond tomate", "note": "une phrase qui promet de montrer"},
         {"n": 2, "label": "la première capture, fond crème", "note": "dans un cadre blanc entouré de blanc, une seule annotation"},
         {"n": 3, "label": "la seconde capture, fond crème", "note": "même traitement, un autre bénéfice"},
         {"n": 4, "label": "l'offre, fond encre", "note": "l'offre nue"}
       ]$c$::jsonb
 where id = 'P2';
