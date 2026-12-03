-- Forneria — la dernière slide du P4 cesse de rappeler le tarif. Un carrousel
-- « L'objection » se termine sur fond encre, comme le P2, mais il n'y porte pas
-- la même chose : le P2 vient de MONTRER le produit, « voilà ce que ça coûte »
-- y est la suite logique. Le P4 vient de désamorcer « je n'y connais rien » ou
-- « ça va me prendre des semaines » — aucune de ses cinq objections ne parle
-- d'argent, et sortir 79 € HT/mois en clôture rouvre la seule friction que la
-- slide 2 venait d'écarter. Le prix a déjà son type : c'est le P3, qui le
-- ramène au soir. Et le P4 est le type qu'on envoie en DM au milieu d'une
-- conversation : un tarif y arrive toujours trop tôt.
--
-- La slide reste, le fond encre reste — c'est le rythme de la grille. Ce qui
-- change, c'est ce qu'elle porte : la levée de risque, ou l'invitation à
-- écrire. Avec le cas particulier de l'objection qui portait DÉJÀ sur le
-- risque (« et si je veux arrêter ? ») : là, la levée de risque est la slide 2,
-- et la clôture serait un doublon — elle invite.

update public.content_post_type
   set carousel_structure = $c$<ul><li>slide 1 fond basilic : surtitre « Ce qu'on me dit », l'objection seule entre guillemets, en italique — rien d'autre sur la slide</li><li>slide 2 fond basilic : la réponse en capitales, dominante, deux à cinq mots</li><li>slide 3 fond crème : la preuve — une capture recadrée serré avec une seule annotation, ou deux lignes de développement</li><li>slide 4 fond encre : la clôture — la levée de risque (« sans engagement », « 14 jours pour voir ») ou l'invitation à écrire. Jamais le tarif : le prix a son type, c'est le P3. Si l'objection portait déjà sur le risque, la clôture invite plutôt qu'elle ne rassure deux fois.</li></ul>$c$,
       default_slides = $c$[
         {"n": 1, "label": "l'objection, fond basilic", "note": "mot pour mot comme un gérant la dirait, entre guillemets et en italique — surtitre « Ce qu'on me dit »"},
         {"n": 2, "label": "la réponse, fond basilic", "note": "en capitales, deux à cinq mots, 30 signes au maximum"},
         {"n": 3, "label": "la preuve, fond crème", "note": "une capture recadrée serré avec une seule annotation, ou deux lignes de développement"},
         {"n": 4, "label": "la clôture, fond encre", "note": "la levée de risque — « sans engagement », « 14 jours pour voir » — ou l'invitation à écrire. Jamais le tarif : c'est le P3 qui répond au prix. Si l'objection portait déjà sur le risque, clôture par l'invitation."}
       ]$c$::jsonb
 where id = 'P4';
