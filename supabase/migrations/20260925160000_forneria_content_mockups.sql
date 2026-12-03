-- Forneria — les planches montrent le produit en MOCKUP, plus en capture
-- (Pierre, 25/09). Un mockup, ici, c'est la fonctionnalité redessinée en
-- simplifié, à plat, dans le style de la marque — le tableau des commandes en
-- trois colonnes, la charge du four en barres —, jamais une capture d'écran,
-- jamais un téléphone ni un navigateur autour. Le mot « mockup » évoque
-- d'abord un appareil : c'est exactement ce qu'on écarte, et le brief de
-- planche (content-brief.ts, MOCKUP_RULES) le dit en toutes lettres dès que
-- l'anatomie du type parle de mockup.
--
-- Trois types montrent le produit : P2 · La démonstration (ses slides 2 et 3),
-- P4 · L'objection en carrousel (la preuve, slide 3) et P5 · La vitrine, qui
-- perd son téléphone. P2 et P5 sont réécrits en entier : la prod porte encore
-- le texte d'origine, vérifié le 25/09. P4 et les deux règles ne changent que
-- d'un membre de phrase, remplacé sur place — une retouche faite depuis
-- l'onglet Types ailleurs dans le texte survit.

update public.content_post_type
   set job = $c$des mockups de l'outil : la fonctionnalité redessinée en simplifié, annotée. Le type qui répond à « c'est du vent ou ça existe ? ».$c$,
       structure = $c$<ul><li>slide 1 fond tomate, une phrase qui promet de montrer</li><li>slides 2 et 3 fond crème, le mockup de la fonctionnalité posé à plat dans un cadre blanc, avec une seule annotation par slide — ni capture, ni téléphone, ni navigateur</li><li>slide 4 fond encre, l'offre nue</li></ul>$c$,
       copy_rules = $c$<ul><li>un mockup = une annotation = un bénéfice, jamais deux flèches sur la même image</li><li>le mockup redessine la zone qui compte, en simplifié — jamais un écran entier réduit, jamais une capture d'écran, jamais un appareil autour</li><li>zéro donnée client réelle, noms et références de démo uniquement</li></ul>$c$,
       examples = $c$[
         {"text": "L'écran cuisine", "note": "les commandes qui avancent : reçue, en préparation, prête."},
         {"text": "La charge du four", "note": "créneau par créneau. « Créneau plein = fermé à la commande. » Le sujet le plus différenciant."},
         {"text": "La carte importée en photo", "note": "tu prends ta carte papier en photo, elle se remplit. Effet immédiat."},
         {"text": "La commande côté client", "note": "la vitrine redessinée à plat : deux pizzas, le panier, le créneau. Sans téléphone autour."}
       ]$c$::jsonb,
       default_slides = $c$[
         {"n": 1, "label": "la promesse, fond tomate", "note": "une phrase qui promet de montrer"},
         {"n": 2, "label": "le premier mockup, fond crème", "note": "la fonctionnalité redessinée à plat dans un cadre blanc, une seule annotation"},
         {"n": 3, "label": "le second mockup, fond crème", "note": "même traitement, un autre bénéfice"},
         {"n": 4, "label": "l'offre, fond encre", "note": "l'offre nue"}
       ]$c$::jsonb
 where id = 'P2';

update public.content_post_type
   set carousel_structure = replace(carousel_structure,
         $c$une capture recadrée serré avec une seule annotation$c$,
         $c$un mockup de la fonctionnalité redessiné à plat, avec une seule annotation$c$),
       default_slides = replace(default_slides::text,
         $c$une capture recadrée serré avec une seule annotation$c$,
         $c$un mockup de la fonctionnalité redessiné à plat, avec une seule annotation$c$)::jsonb
 where id = 'P4';

update public.content_post_type
   set job = $c$le site d'une pizzeria, redessiné en mockup. Le type de la projection : « ça, ce serait moi ».$c$,
       structure = $c$<ul><li>fond en dégradé trattoria (ambre → tomate → braise), le seul type qui l'utilise</li><li>un mockup centré de la vitrine, posé à plat : le nom, deux ou trois pizzas avec leur prix, le bouton de commande — sans téléphone ni navigateur autour</li><li>surtitre = le nom de la pizzeria ou le délai</li><li>variante forte à deux mockups, avant / après</li></ul>$c$
 where id = 'P5';

update public.content_guideline
   set body = replace(body,
         $c$<p>Cadres de capture en$c$,
         $c$<p>Un produit se montre en mockup : la fonctionnalité redessinée à plat, en simplifié — jamais une capture d'écran, jamais un téléphone ni un navigateur autour. Cadres de mockup en$c$)
 where section = 'invariant';

update public.content_guideline
   set body = replace(body,
         $c$Nom, enseigne, devanture, capture de son site$c$,
         $c$Nom, enseigne, devanture, son site — même redessiné en mockup$c$)
 where section = 'regle_rouge';
