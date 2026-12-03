# Juger un style, ou créer une identité

## Relever une charte existante

- **Couleurs.** `palette.mjs` sur le logo et sur 3 à 5 visuels qui se ressemblent, pas sur des photos de pizza (elles donnent toutes du brun et du crème). Puis les rôles :
  - **principale** (`couleur_principale`) : boutons, prix, liens. Du blanc doit s'y lire, contraste ≥ 4,5. Un jaune ou un vert clair ne convient pas.
  - **secondaire** (`couleur_secondaire`) : intitulés, accents, pied de page. Peut être claire.
  - **fond de décor** : ardoise, encre, crème, papier. C'est du décor, il s'écrit dans le CSS.
  - **dégradé** (Mes pages) : la teinte des bannières sans photo, souvent le fond de décor décliné.
- **Typographie.** Rapproche leurs lettres des polices chargées :

| Ce qu'on voit chez eux | Police (`police`) | Accent possible (CSS) |
|---|---|---|
| Capitales condensées, affiches, street food | caractere (Bebas Neue + Work Sans) | `--font-oswald`, `--font-barlow-cond` |
| Condensée plus sage, enseigne d'atelier | atelier (Barlow Condensed + Barlow) | |
| Classique trattoria, menus d'ardoise | trattoria (Oswald + Hanken) | |
| Serif élégante, carte de restaurant | elegante (Playfair + Lora) ou editoriale (Cormorant + Karla) | |
| Serif chaleureuse, bistrot, rétro doux | bistrot (Fraunces + Inter) | |
| Ronde géométrique, moderne, néon | moderne (Poppins + Inter) | |
| Script, enseigne lumineuse, signature | — | `--font-yellowtail` (mots courts) |
| Western, bois, saloon | — | `--font-rye` (titres courts seulement) |

- **Gestes graphiques.** Ce qui revient d'un visuel à l'autre et fait la maison : ardoise, rayures de store, damier, carreaux de ciment, coups de pinceau, éclairs, flammes, tampons, néons, papier kraft… On en garde un ou deux, rendus en CSS (recettes dans `vitrine.md`).
- **Voix.** Slogans, tutoiement ou vouvoiement, mots qu'ils emploient. Les textes proposés les reprennent.

## Le verdict : fidèle, ou identité à créer

Note chaque point de 0 à 2 :

1. **Cohérence** : mêmes couleurs et mêmes lettres d'un visuel à l'autre ?
2. **Lisibilité** : contrastes tenus, textes lisibles sur mobile ?
3. **Logo** : propre et reconnaissable (fichier net, forme claire) ou absent, pixellisé, clipart ?
4. **Caractère** : reconnaîtrait-on la maison sans son nom ?
5. **Justesse** : le style va-t-il avec ce qu'ils sont (prix, lieu, clientèle, produits) ?

- **7 et plus → fidèle.** On transpose, on ne réinvente pas : leurs couleurs, leurs lettres, leurs gestes, à la mesure de la vitrine.
- **4 à 6 → fidèle, mais resserré.** On garde leurs ancrages forts (logo, couleur maîtresse) et on discipline le reste : palette réduite, une seule paire de polices, un seul motif.
- **3 et moins → identité à créer.** Pierre t'y autorise.

Dans tous les cas, dis à Pierre en une phrase ce que tu as gardé ou pourquoi tu as recréé. Sans dénigrer leur travail : on « part de ce qui fait leur maison », on ne corrige pas leurs erreurs. Ce qu'il montrera au pizzaiolo, c'est une proposition.

## Créer une identité

1. **Partir d'ancrages réels**, jamais d'un style à la mode plaqué :
   - le nom (jeu de mots, initiale, sonorité) ;
   - le lieu (région, terroir, village, mer, montagne, place du marché) ;
   - le produit phare (pizza du moment, plaques, napolitaine… seulement si c'est vrai) ;
   - la clientèle (familles, ouvriers du midi, étudiants) ;
   - la devanture (couleur de l'enseigne et des stores, sur la fiche Google).
2. **Un concept en trois mots**, qui guide tous les choix : « trattoria de village », « street pizza néon », « épicerie italienne rétro », « cabanon de plage », « camion du marché ».
3. **Une palette courte** : une principale saturée qui porte du blanc, une secondaire d'accent, un neutre de fond. Pas plus de trois couleurs plus le neutre ; la couleur d'appoint seulement si elle sert.
4. **Une paire de polices** (`police`), plus au plus un accent pour le nom ou des intitulés courts.
5. **Un motif signature en CSS pur.** Une texture (grain SVG) si les fonds sont pleins.
6. **Le nom en lettrage** si le logo est inexploitable : `afficher_logo: false` et un style sur le nom (recette dans `vitrine.md`). Pierre pourra proposer un vrai logo ensuite. On ne remplace jamais leur logo à leur insu : si on le masque, on le dit.
7. **Sobre.** La carte et les photos des plats restent les vedettes ; le thème les encadre.

Concepts qui reviennent :
- **Napolitaine artisanale** : crème, rouge tomate, vert basilic, serif (`elegante` ou `bistrot`), papier et filets fins.
- **Street / fast** : fond sombre, couleurs vives, condensée (`caractere`), étiquettes, néon ou pinceau.
- **Pizzeria familiale de village** : papier clair, bleu ou vert profond, `trattoria`, carreaux ou store rayé.
- **Food truck** : la couleur du camion, bandes, tampons, `atelier`.

## Interdits

- Inventer un passé, un label, un « depuis 1985 », un « feu de bois », une équipe.
- Prendre des images ailleurs que chez eux : leurs comptes, leur site, leur fiche Google, leur carte Forneria.
- Présenter un visuel généré comme une photo de leur boutique.
- Mettre une couleur, une photo ou un texte du site en dur dans le thème (`sur-mesure-compatible-backend`).
