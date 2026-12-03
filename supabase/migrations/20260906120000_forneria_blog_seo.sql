-- Forneria — ce que la Search Console a montré du blog, corrigé en base.
--
-- Le premier article publié remplissait les sept critères du score et n'offrait
-- pourtant aucun lien vers le reste du site : « À lire aussi » relie deux
-- articles en pied de page, qu'un lecteur arrivé de Google sur un paragraphe
-- précis ne voit jamais. La doctrine ne parlait que des articles liés — elle
-- parle maintenant aussi des liens au fil du texte, et le score les compte.
--
-- Deuxième manque : la couverture d'un article était rendue avec un alt vide.
-- Décoratif, donc défendable, mais aucune de nos couvertures ne l'est : ce sont
-- des illustrations qui portent le sujet. Elles gagnent leur texte.

-- ------------------------------------------- Le texte alternatif de couverture

-- Vide par défaut : les articles existants gardent le comportement d'avant
-- (alt="", image décorative) tant que personne ne l'a écrit.
alter table public.blog_post add column cover_image_alt text not null default '';

comment on column public.blog_post.cover_image_alt is
  'Texte alternatif de la couverture. Vide = image traitée comme décorative (alt="").';

-- --------------------------------------------------------- La doctrine du lien

insert into public.blog_guideline (section, title, body, position) values
  ('structure', $c$Les liens dans le corps$c$,
   $c$<p>Deux à quatre liens au fil du texte, posés là où la phrase les appelle : vers un autre article qui creuse le point, vers le simulateur, vers la page de vente quand le sujet l'amène. Ils s'écrivent en relatif (« /blog/… », « /simulateur »), jamais en URL complète.</p><p>C'est la différence entre un article qu'on lit et un article qui fait rester : « À lire aussi » est en pied de page, et le lecteur venu de Google sur un paragraphe précis n'y descend pas. Un lien dans le texte est la seule porte qu'il voit.</p>$c$, 4);

-- Les cibles chiffrées passent de sept à huit critères : le score de l'éditeur
-- compte désormais les liens internes du corps.
update public.blog_guideline
   set body = $c$<ul><li>titre : 50 à 60 caractères</li><li>méta-description : 140 à 160 caractères</li><li>slug : 60 caractères au maximum, sans mot vide</li><li>corps : 800 mots au minimum</li><li>une image de couverture, toujours</li><li>au moins un sous-titre H2</li><li>au moins deux liens internes dans le corps</li><li>au moins deux articles liés</li></ul><p>Ce sont les huit critères que le score de l'éditeur mesure. Le score n'empêche jamais de publier : il dit ce qui reste à faire.</p>$c$
 where section = 'seo' and title = 'Les cibles chiffrées';
