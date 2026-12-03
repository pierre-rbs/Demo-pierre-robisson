/**
 * Forneria — les sujets de départ du forum (contenu, pas de code).
 *
 * Installés par l'action admin « Installer les sujets de départ »
 * (forum-store.installForumSeed), idempotente par slug : éditer un texte ici
 * ne touche jamais un sujet déjà en base, seulement les prochaines
 * installations. C'est le but : le contenu vit dans le dépôt sans migration.
 *
 * Tous publiés par le membre système « Forneria ». Aucun faux membre, aucune
 * fausse réponse : un forum qui simule une communauté se fait griller par les
 * pizzaiolos en une semaine.
 */
export type ForumSeedTopic = {
  /** Slug de la rubrique (forum_category.slug). */
  category: string;
  /** Slug du sujet, stable (l'URL). */
  slug: string;
  title: string;
  pinned?: boolean;
  /** HTML dans le vocabulaire du forum (p, strong, em, ul/ol/li, blockquote, a, br, hr). */
  html: string;
};

export const FORUM_SEED_TOPICS: ForumSeedTopic[] = [
  // ---------------------------------------------------------------------------
  // Présentations
  // ---------------------------------------------------------------------------
  {
    category: "presentations",
    slug: "bienvenue-presente-toi",
    title: "Bienvenue ! Présente-toi en trois lignes : ton coin, ton four, ton histoire",
    pinned: true,
    html: `<p>Bienvenue au comptoir. Ici, on est entre gens qui font des pizzas pour vivre, ou qui s'apprêtent à le faire. Avant de poser ta première question ou de répondre à celle d'un autre, prends une minute pour dire qui tu es : ça change tout dans la façon dont on te répondra.</p>
<p><strong>Pourquoi trois lignes suffisent</strong></p>
<p>Un conseil sur la maturation n'a pas le même sens pour un four électrique à 380 °C et pour un four à bois à 450 °C. Un avis sur les plateformes de livraison ne vaut pas pareil en centre-ville et dans un village de 2 000 habitants. Quand on sait d'où tu parles, on te répond juste. Alors dis-nous :</p>
<ol>
<li><strong>Ton coin</strong> : la ville ou le département, et le type de zone (centre-ville, zone commerciale, village, bord de route, tournée de camion).</li>
<li><strong>Ton four et ton format</strong> : bois, gaz, électrique ; salle, emporter, livraison, camion, ou un mélange. Le nombre de pizzas un samedi soir, si tu veux.</li>
<li><strong>Ton histoire</strong> : depuis quand, comment tu es arrivé là, et ce que tu cherches ici.</li>
</ol>
<p><strong>Un exemple, pour lancer</strong></p>
<blockquote><p>Salut, je suis Karim, pizzeria à emporter dans une rue de quartier à Villeurbanne depuis 2019. Four électrique deux chambres, empâtement direct avec 48 h de froid, entre 120 et 180 pizzas le samedi. Ancien cuisinier de brasserie, j'ai tout appris sur le tas. Je viens surtout pour comparer mes chiffres et parler pétrin, le mien fatigue.</p></blockquote>
<p>Tu peux en dire plus si tu veux : ta pizza signature, ton pétrin, ce qui te fait râler en ce moment. Tu peux aussi en dire moins. Ce qui compte, c'est que la personne qui te répondra sache à qui elle parle.</p>
<p><strong>Ce qui se passe ensuite</strong></p>
<p>Ta présentation reste visible depuis ton profil : les autres membres la retrouvent quand ils cliquent sur ton nom. Si tu as un projet d'ouverture, dis-le ; il y a une rubrique entière pour ça, <a href="/forum/ouvrir-une-pizzeria">Ouvrir une pizzeria</a>, et ceux qui sont passés par là ont souvent envie de raconter. Si tu tournes en camion, la rubrique <a href="/forum/camion-pizza">Camion pizza</a> est faite pour toi.</p>
<p>Une seule règle ici : on se présente, on ne se vend pas. Si tu es fournisseur, formateur ou éditeur de logiciel, dis-le franchement, on ne t'en voudra pas, mais garde tes offres pour toi. Les règles complètes tiennent en <a href="/forum/presentations/regles-du-comptoir">trois minutes de lecture</a>.</p>
<p>À toi. Ton coin, ton four, ton histoire ?</p>`,
  },
  {
    category: "presentations",
    slug: "regles-du-comptoir",
    title: "Les règles du comptoir, en trois minutes",
    pinned: true,
    html: `<p>Un forum de pizzaiolos, ça marche comme un comptoir : on s'y parle franchement, on s'y rend service, et il y a quelques choses qu'on ne fait pas. Les voici. Elles s'appliquent à tout le monde, nous compris.</p>
<p><strong>1. Le respect, d'abord</strong></p>
<p>On peut ne pas être d'accord sur l'hydratation ou sur les plateformes. On ne s'attaque jamais à la personne, à sa boutique, à sa clientèle ni à sa façon de travailler. Un pizzaiolo qui fait 60 pizzas le samedi a autant sa place ici que celui qui en fait 400.</p>
<p><strong>2. Pas de pub déguisée</strong></p>
<p>Tu peux parler du matériel, du fournisseur ou du logiciel que tu utilises. Tu ne peux pas venir ici pour placer ce que tu vends. Si tu es fournisseur, formateur ou éditeur, dis-le dans ta présentation et réponds comme un membre, pas comme un commercial. Un message dont le seul but est de vendre est retiré.</p>
<p><strong>3. Pas de démarchage en message privé</strong></p>
<p>Les messages privés servent à prolonger une discussion entre membres. Un fournisseur qui contacte les membres un par un pour proposer ses tarifs est exclu. Si tu reçois ce genre de message, signale-le.</p>
<p><strong>4. Une question, un sujet</strong></p>
<p>Avant d'ouvrir un sujet, cherche si la question a déjà été posée : ton expérience sera plus utile dans le fil existant. Donne à ton sujet un titre qui dit la question (« Pâton qui colle après 72 h de froid, farine W300 » plutôt que « Problème de pâte »). Un sujet qui mélange trois questions se fait scinder.</p>
<p><strong>5. On cite ses sources</strong></p>
<p>Un chiffre, un texte de loi : dis d'où ça vient. « Mon comptable m'a dit », « c'est sur service-public.fr », « c'est ce que je constate chez moi » sont trois sources honnêtes. « Tout le monde sait que » n'en est pas une.</p>
<p><strong>6. Les annonces ont leur place</strong></p>
<p>Un four à vendre, un fonds à céder, un pizzaiolo qui cherche une place : c'est dans <a href="/forum/petites-annonces">Petites annonces</a>. Une offre d'emploi, c'est dans <a href="/forum/emploi">Emploi</a>. Une annonce postée ailleurs est déplacée, sans reproche la première fois.</p>
<p><strong>Ce que fait la modération</strong></p>
<p>La modération est assurée par l'équipe Forneria : on déplace les sujets mal rangés, on retire la pub et le démarchage, on ferme les fils qui tournent au règlement de comptes, on bannit les comptes créés pour vendre. On ne modifie jamais le fond d'un message, et on ne supprime pas un avis parce qu'il est négatif, y compris sur nous. Chaque message a un bouton « Signaler » : on lit tout ce qui remonte.</p>
<p><strong>Tes données</strong></p>
<ul>
<li>Les CV déposés dans la section Emploi sont effacés automatiquement <strong>90 jours</strong> après leur dépôt.</li>
<li>Tu peux te désinscrire de toutes les notifications par email en un clic, depuis le lien en bas de chaque email ou depuis ton profil.</li>
<li>Tu peux supprimer ton compte quand tu veux ; tes messages restent, anonymisés.</li>
</ul>
<p>C'est tout. Si une règle te semble injuste ou floue, dis-le dans <a href="/forum/la-pause">La pause</a> : elles sont faites pour être discutées.</p>`,
  },
  {
    category: "presentations",
    slug: "pourquoi-ce-forum-existe",
    title: "Pierre, fondateur de Forneria : pourquoi ce forum existe",
    html: `<p>Je m'appelle Pierre. Depuis deux ans, je passe une bonne partie de mes semaines dans des pizzerias, entre 14 h 30 et 17 h, le seul créneau où un pizzaiolo a le temps de parler. Je construis un outil pour elles, et je n'apprendrais rien derrière un écran.</p>
<p>Ce que j'ai vu, c'est un métier où tout le monde cherche les mêmes réponses de son côté. Quelle farine pour tenir 72 h. Combien il reste vraiment sur une pizza livrée par plateforme. Quel pétrin pour passer de 100 à 250 pâtons. Chacun bricole sa réponse, souvent bonne, et elle ne sert qu'à lui.</p>
<p>Il existait des forums de pizzaiolos. Je les ai lus : les derniers messages datent de plusieurs années, les liens sont morts. Les échanges se sont déplacés sur des groupes Facebook, et ils y sont vivants, vraiment. Mais tout s'y perd : une réponse précieuse sur la maturation est enterrée sous trois jours de publications, et la question est reposée le mois suivant.</p>
<p>Ce forum existe pour ça : un endroit où les réponses restent, classées, retrouvables, lisibles dans deux ans par quelqu'un qui ouvre sa pizzeria.</p>
<p><strong>Ce que je peux promettre</strong></p>
<ul>
<li>Il est <strong>gratuit</strong>, et il le restera.</li>
<li>Il n'y a <strong>pas de publicité</strong> : pas de bannière, pas de sujet sponsorisé, pas de fournisseur mis en avant contre paiement.</li>
<li>Il est <strong>modéré par nous</strong>, l'équipe, à la main.</li>
<li>Il n'y a <strong>aucun faux membre</strong>. Les sujets de départ portent notre signature parce que c'est nous qui les avons écrits ; quand une réponse vient d'un pizzaiolo, c'est un pizzaiolo.</li>
</ul>
<p><strong>Ce que j'y gagne, pour être honnête</strong></p>
<p>Forneria, c'est un site et une commande en ligne sans commission pour les pizzerias indépendantes. Je gagne ma vie avec ça. Ce forum n'est pas une brochure : la plupart des sujets ici n'ont rien à voir avec ce qu'on vend, et ceux qui utilisent un autre outil, ou aucun, sont aussi bienvenus. Ce que j'y gagne, c'est de continuer à apprendre le métier de ceux qui le font. Si un jour ce forum se met à ressembler à une pub, dis-le-moi, ici, publiquement.</p>
<p>Je lis tout. Je réponds quand j'ai quelque chose à apporter, et je me tais quand un pizzaiolo sait mieux que moi, c'est-à-dire souvent.</p>
<p>Bienvenue. Qu'est-ce qui manque, à ton avis, pour que ce forum te serve vraiment ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Ouvrir une pizzeria
  // ---------------------------------------------------------------------------
  {
    category: "ouvrir-une-pizzeria",
    slug: "12-questions-avant-de-signer-un-bail",
    title: "Ouvrir une pizzeria : les 12 questions à se poser avant de signer un bail",
    html: `<p>Le bail est le premier gros engagement d'une pizzeria, et le plus difficile à défaire. On a rassemblé les questions qui reviennent dans les récits de ceux qui ont ouvert, surtout celles qu'ils auraient aimé se poser avant.</p>
<ol>
<li><strong>L'extraction est-elle possible, et autorisée ?</strong> Un four a besoin d'un conduit d'évacuation. En copropriété, il faut l'accord de l'assemblée pour créer ou modifier une gaine. C'est le point qui fait capoter le plus de projets.</li>
<li><strong>La destination du bail permet-elle la restauration ?</strong> « Tous commerces » ne veut pas toujours dire « avec cuisson ». Fais-le écrire noir sur blanc.</li>
<li><strong>Quelle puissance électrique ?</strong> Un four électrique professionnel demande souvent du triphasé et une puissance que l'ancien locataire n'avait pas. Le raccordement peut coûter cher et prendre des mois.</li>
<li><strong>Le gaz est-il présent, ou possible ?</strong> Même question, pour un four à gaz ou un plan de cuisson.</li>
<li><strong>Le local est-il aux normes ERP et accessibilité ?</strong> Toilettes accessibles, largeur de porte, marche à l'entrée : ce qui n'est pas conforme sera à ta charge.</li>
<li><strong>Qui paie quels travaux ?</strong> Le bail doit dire ce qui revient au propriétaire (gros œuvre, toiture) et ce qui te revient. Un état des lieux d'entrée détaillé te protège à la sortie.</li>
<li><strong>Loyer, charges, et quoi d'autre ?</strong> Taxe foncière refacturée, charges de copropriété, assurance de l'immeuble : demande le total annuel réel, pas le loyer seul.</li>
<li><strong>Y a-t-il un droit d'entrée ou un pas-de-porte ?</strong> Et qu'est-ce que tu achètes exactement en échange.</li>
<li><strong>Peux-tu céder le bail, et à quelles conditions ?</strong> Une clause de cession restrictive réduit la valeur de ce que tu construis.</li>
<li><strong>Que dit le voisinage ?</strong> Un immeuble d'habitation au-dessus, c'est des odeurs, du bruit d'extraction et des horaires de fermeture qui se discutent. Va y sonner avant de signer.</li>
<li><strong>Peut-on se garer deux minutes devant ?</strong> Pour l'emporter et les livreurs, une place d'arrêt minute vaut de l'or. Une rue en sens interdit ou sans stationnement change le modèle.</li>
<li><strong>Qu'y avait-il avant, et pourquoi c'est parti ?</strong> Trois restaurants fermés en cinq ans dans le même local, c'est une information.</li>
</ol>
<p>Ajoute la révision du loyer, la durée ferme, la caution, et fais relire par un professionnel : un bail mal négocié se paie neuf ans.</p>
<p>Quelle question tu aurais aimé te poser avant de signer, et qui n'est pas dans cette liste ?</p>`,
  },
  {
    category: "ouvrir-une-pizzeria",
    slug: "budget-ouvrir-pizzeria-chiffres-reels",
    title: "Quel budget pour ouvrir une pizzeria ? Vos chiffres réels, poste par poste",
    html: `<p>« Ça coûte combien d'ouvrir une pizzeria ? » est la question qu'on nous pose le plus souvent, et la seule réponse honnête est : ça dépend du local, de l'état du matériel et de ce que tu fais toi-même. Ce fil sert à remplacer les estimations en l'air par des chiffres vécus. D'après ce qu'on entend sur le terrain, l'écart va de quelques dizaines de milliers d'euros pour une reprise de local équipé à bien plus de cent mille pour une création avec travaux. Entre les deux, tout existe.</p>
<p><strong>Les postes à chiffrer</strong></p>
<ul>
<li><strong>Le local</strong> : droit d'entrée ou pas-de-porte, dépôt de garantie (souvent trois mois de loyer), honoraires d'agence, premier loyer.</li>
<li><strong>Les travaux</strong> : extraction et conduit, électricité (triphasé, tableau), plomberie, sol et murs lavables, façade et enseigne, mise aux normes accessibilité.</li>
<li><strong>Le four</strong> : de l'électrique d'entrée de gamme au four à bois maçonné, l'écart est d'un facteur cinq ou plus. Compte la livraison et l'installation.</li>
<li><strong>Le reste du matériel</strong> : pétrin, tour réfrigérée, armoire à pâtons, cellule, plan de travail, pelles et petit outillage, caisse, TPE, imprimante à tickets.</li>
<li><strong>Le stock de départ</strong> : farine, tomate, mozzarella, cartons, emballages.</li>
<li><strong>L'administratif</strong> : création de société, expert-comptable, assurances (multirisque, responsabilité civile), formation hygiène.</li>
<li><strong>La communication d'ouverture</strong> : enseigne, flyers, site, photos.</li>
<li><strong>La trésorerie de départ</strong> : le poste qu'on oublie. Plusieurs mois de charges devant soi, parce que les premiers mois ne paient pas.</li>
</ul>
<p><strong>Ce qu'on aimerait lire dans ce fil</strong></p>
<p>Ton budget réel, poste par poste, avec l'année et la région, en distinguant ce que tu avais prévu et ce que tu as dépensé. Le neuf et l'occasion. Ce que tu as fait toi-même. Et surtout : le poste qui a dérapé, et celui sur lequel tu as économisé sans regret.</p>
<p>Pas besoin de tout détailler au centime. Un ordre de grandeur par poste, sincère, vaut plus que n'importe quel tableau trouvé en ligne. Alors : combien t'a coûté ton ouverture, et où est passé l'argent ?</p>`,
  },
  {
    category: "ouvrir-une-pizzeria",
    slug: "reprendre-ou-partir-de-zero",
    title: "Reprendre une pizzeria existante ou partir de zéro : retours d'expérience",
    html: `<p>Deux chemins pour ouvrir : racheter un fonds qui tourne déjà, ou monter le sien dans un local vide. Les deux ont leurs partisans, et souvent ceux qui ont fait l'un se demandent s'ils n'auraient pas dû faire l'autre. Ce fil est pour comparer, avec du vécu.</p>
<p><strong>Reprendre : ce qu'on achète vraiment</strong></p>
<ul>
<li>Une clientèle, un nom, des habitudes. Le chiffre d'affaires ne t'appartient pas pour autant : une partie des clients venait pour l'ancien patron.</li>
<li>Du matériel en place, avec son âge et son historique. Un four de douze ans, c'est une économie ou une bombe à retardement.</li>
<li>Un bail en cours, avec ses conditions, bonnes ou mauvaises.</li>
<li>Les salariés, dont les contrats sont transférés avec le fonds : c'est la loi, pas une option.</li>
<li>Parfois, une réputation à redresser. Renseigne-toi sur les avis en ligne et sur ce qui se dit dans le quartier.</li>
</ul>
<p>Le point décisif, c'est la lecture des comptes : trois bilans, les déclarations de TVA, la ventilation sur place / emporter / plateformes. Un fonds « qui fait 300 000 € » avec 40 % de plateformes n'a pas la même valeur qu'un fonds au comptoir.</p>
<p><strong>Partir de zéro : ce qu'on choisit, ce qu'on paie</strong></p>
<ul>
<li>Tout est à ton goût : le four, l'agencement, la carte, le nom, l'image.</li>
<li>Tout est à payer, et les travaux durent toujours plus longtemps que prévu.</li>
<li>La montée en charge prend des mois : le quartier doit apprendre que tu existes.</li>
<li>Mais tu n'hérites d'aucun passif : pas de mauvaise réputation, pas de contrat mal ficelé.</li>
</ul>
<p><strong>Les questions qu'on aimerait voir débattues</strong></p>
<ul>
<li>Comment tu as valorisé le fonds (multiple du CA, de l'EBE, matériel seul) et ce que tu as négocié.</li>
<li>Ce que tu as gardé de l'ancienne carte, et combien de temps.</li>
<li>Combien de temps a duré la montée en charge, en création.</li>
<li>Si tu as repris, est-ce que le prix du fonds était justifié avec le recul ?</li>
</ul>
<p>Tu as repris ou tu as créé ? Avec ce que tu sais aujourd'hui, tu referais pareil ?</p>`,
  },
  {
    category: "ouvrir-une-pizzeria",
    slug: "emplacement-flux-loyer-choix-du-local",
    title: "Emplacement, flux, loyer : comment vous avez choisi votre local ?",
    html: `<p>Une pizzeria peut tourner dans une rue passante, dans une zone d'activités, dans un village sans concurrence ou au bord d'une route. Aucun de ces emplacements n'est le bon dans l'absolu : chacun impose un modèle. Ce fil sert à raconter comment tu as choisi le tien, et ce que tu aurais regardé de plus près.</p>
<p><strong>Ce que le lieu décide à ta place</strong></p>
<ul>
<li><strong>Le rythme</strong> : un quartier de bureaux fait le midi en semaine et dort le soir ; un quartier résidentiel fait l'inverse, et le vendredi soir est son grand moment.</li>
<li><strong>Le format</strong> : sans stationnement, l'emporter est difficile ; sans passage, la salle ne se remplit pas seule ; sans visibilité, tu dépends des plateformes et de Google.</li>
<li><strong>Le ticket</strong> : le prix qu'accepte une clientèle de centre-ville et celui d'une zone pavillonnaire ne sont pas les mêmes.</li>
</ul>
<p><strong>Ce qu'on entend souvent sur le terrain</strong></p>
<ul>
<li>Compter les passants à l'heure du service, plusieurs jours différents, avant de signer. Une rue vivante à 11 h peut être vide à 19 h 30.</li>
<li>Regarder ce qui se mange déjà dans le quartier : trois pizzerias à 200 mètres, c'est de la concurrence, mais c'est aussi la preuve qu'il y a de la demande.</li>
<li>Vérifier la place d'arrêt minute devant, l'éclairage le soir, la visibilité depuis la route.</li>
<li>Mettre le loyer en face du chiffre d'affaires espéré : la règle de pouce qui circule dit qu'un loyer qui dépasse une part à un chiffre du CA devient lourd, mais chacun a son seuil.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Le type de ton emplacement et ce qu'il t'impose au quotidien.</li>
<li>Comment tu as estimé le potentiel avant d'ouvrir, et si la réalité a suivi.</li>
<li>Le rapport loyer / CA que tu juges tenable.</li>
<li>Ce que tu as découvert après coup : le voisin bruyant, le sens de circulation, le marché du dimanche qui bloque la rue.</li>
</ul>
<p>Alors, comment tu as choisi, et qu'est-ce que tu regarderais en plus si c'était à refaire ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Camion pizza
  // ---------------------------------------------------------------------------
  {
    category: "camion-pizza",
    slug: "ouvrir-camion-pizza-fil-de-depart",
    title: "Ouvrir un camion pizza : budget, démarches, rentabilité (le fil de départ)",
    html: `<p>Le camion pizza est souvent la première marche vers le métier : moins de capital qu'une boutique, pas de bail, la possibilité de tester un secteur avant de s'y poser. C'est aussi un métier à part, avec ses contraintes propres. Ce fil est le point de départ ; les sujets précis (emplacements, four embarqué) ont chacun leur fil dans cette rubrique.</p>
<p><strong>Le budget, en ordre de grandeur</strong></p>
<p>Un camion aménagé se trouve d'occasion pour une fraction du prix du neuf, mais avec un four, un groupe ou un raccordement et un aménagement qui ont vécu. En neuf, l'aménagement complet représente vite plusieurs dizaines de milliers d'euros. On a rassemblé ce qu'on sait dans l'article <a href="/blog/ouvrir-food-truck-pizza-budget-rentabilite">Ouvrir un food truck pizza : budget et rentabilité</a>, mais ce sont vos chiffres qui comptent ici.</p>
<p><strong>Les démarches qu'on ne peut pas sauter</strong></p>
<ul>
<li>La <strong>carte de commerçant ambulant</strong>, délivrée par la CCI ou la CMA selon ton statut, 30 € et valable quatre ans (<a href="https://entreprendre.service-public.fr/vosdroits/F21856">le détail sur entreprendre.service-public.fr</a>).</li>
<li>L'<strong>autorisation d'occupation du domaine public</strong> pour chaque emplacement communal, et une convention pour un emplacement privé.</li>
<li>La <strong>formation hygiène</strong> de 14 heures pour au moins une personne, et un plan de maîtrise sanitaire adapté au camion.</li>
<li>Le <strong>contrôle du gaz</strong> et de l'installation électrique, avec les attestations que demandent les assureurs et certaines mairies.</li>
<li>Une <strong>assurance</strong> qui couvre à la fois le véhicule et l'activité de restauration.</li>
</ul>
<p><strong>La rentabilité, ce qui la fait</strong></p>
<p>Un camion vit de la régularité de sa tournée : le même village le mardi, la même zone d'activités le jeudi midi, le même parking le vendredi soir. Il vit aussi de ce que coûte chaque déplacement en gasoil, en temps et en droit de place. Et il vit de sa capacité : un four qui sort vingt pizzas à l'heure plafonne le chiffre, quelle que soit la file.</p>
<p><strong>Ce qu'on aimerait lire dans ce fil</strong></p>
<ul>
<li>Ton budget de départ, neuf ou occasion, et ce que tu as fait toi-même.</li>
<li>Le nombre de soirs par semaine, le nombre de pizzas par soir, et le temps de route.</li>
<li>La démarche qui t'a pris le plus de temps.</li>
<li>Ce que tu dirais à quelqu'un qui hésite entre camion et boutique.</li>
</ul>
<p>Tu roules depuis combien de temps, et qu'est-ce que tu aurais aimé savoir avant ?</p>`,
  },
  {
    category: "camion-pizza",
    slug: "emplacements-camion-pizza-comment-vous-faites",
    title: "Trouver de bons emplacements pour un camion pizza : comment vous faites ?",
    html: `<p>Un camion sans emplacement, c'est un four sur roues. La tournée fait tout : le village qui n'a plus de pizzeria, la zone d'activités le midi, le parking de supermarché le vendredi, le camping l'été. Trouver ces places, les obtenir et les garder, c'est le vrai métier du camion. Ce fil est pour comparer les méthodes.</p>
<p><strong>Les types d'emplacements qu'on entend le plus</strong></p>
<ul>
<li><strong>La place de village</strong>, un soir fixe par semaine, avec l'accord de la mairie. Souvent la base d'une tournée : les habitants prennent l'habitude.</li>
<li><strong>Le parking d'une enseigne</strong> (supermarché, jardinerie, magasin de bricolage), sous convention avec le magasin, parfois contre un loyer.</li>
<li><strong>La zone d'activités</strong> le midi, en semaine : des clients pressés, un ticket régulier, rien le soir ni le week-end.</li>
<li><strong>Les événements</strong> : marchés nocturnes, fêtes de village, événements d'entreprise. Bons volumes, mais ponctuels et parfois coûteux en droit de place.</li>
<li><strong>Le privé</strong> : mariages, anniversaires, comités d'entreprise. Une autre activité, avec un devis et un acompte.</li>
</ul>
<p><strong>Ce qui se joue avec la mairie</strong></p>
<p>L'autorisation d'occupation du domaine public est à demander pour chaque commune, et chaque commune a sa façon de faire : certaines ont un règlement clair et un droit de place affiché, d'autres décident au cas par cas. Le commerce sédentaire du village a son mot à dire, officiellement ou non. Plusieurs pizzaiolos racontent que se présenter en personne, avec un projet précis (le jour, l'horaire, le nombre de mois d'essai), change tout.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Comment tu as trouvé tes emplacements : porte-à-porte, réseau, annonce, hasard.</li>
<li>Ce que tu paies en droit de place ou en loyer, et si ça te semble juste.</li>
<li>Le temps entre la demande et le premier soir de vente.</li>
<li>L'emplacement que tu as lâché, et pourquoi.</li>
<li>Comment tu annonces où tu es chaque jour : réseaux, affiche, SMS, site.</li>
</ul>
<p>Combien d'emplacements tu tournes dans la semaine, et lequel est ton meilleur ?</p>`,
  },
  {
    category: "camion-pizza",
    slug: "four-bois-gaz-electrique-dans-un-camion",
    title: "Four à bois, gaz ou électrique dans un camion : vos choix et vos regrets",
    html: `<p>Le four est le cœur du camion, et c'est un choix qu'on ne refait pas tous les ans. Bois, gaz ou électrique : chaque énergie a ses partisans convaincus et ses déçus. On n'a pas d'avis à te donner là-dessus, c'est ton métier. On a rassemblé les arguments qu'on entend, et on aimerait lire les tiens.</p>
<p><strong>Le bois</strong></p>
<p>Le goût, la flamme visible, l'image : beaucoup de clients viennent pour ça. En face, le poids du four, le stock de bois à transporter et à garder au sec, les cendres, la montée en température qui commence bien avant le service, et certaines communes ou certains sites qui ne l'acceptent pas. L'assurance peut avoir son mot à dire.</p>
<p><strong>Le gaz</strong></p>
<p>La souplesse : chauffe rapide, température régulière, pas de bois à gérer. Les contraintes : les bouteilles de propane à stocker et à changer, le contrôle de l'installation, les attestations demandées par les assureurs et certaines mairies, et le sentiment, pour une partie de la clientèle, que « ce n'est pas un vrai four ». Certains fours mixtes bois et gaz existent, avec leurs partisans.</p>
<p><strong>L'électrique</strong></p>
<p>Propre, silencieux si on a un branchement, précis. Mais il faut la puissance : soit un raccordement sur place que l'emplacement n'a pas toujours, soit un groupe électrogène qui pèse, consomme et fait du bruit. Sur une place de village le soir, le bruit du groupe compte.</p>
<p><strong>Les questions qui reviennent</strong></p>
<ul>
<li>Combien de pizzas à l'heure tu sors vraiment avec ton four, en plein coup de feu.</li>
<li>Le temps de chauffe avant le service, et ce que ça te coûte en énergie.</li>
<li>Le poids du four et ce que ça change pour le permis et la charge utile du camion.</li>
<li>Ce que tu as dû prouver à l'assureur ou à la mairie.</li>
<li>Ce que les clients te disent du goût, selon l'énergie.</li>
</ul>
<p>Tu as quoi dans ton camion, depuis combien de temps, et si tu changeais demain, tu prendrais quoi ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Pâte, farines & empâtement
  // ---------------------------------------------------------------------------
  {
    category: "pate-farines-empatement",
    slug: "empatement-direct-ou-poolish-biga",
    title: "Empâtement direct ou poolish/biga : qui fait quoi, et pourquoi ?",
    html: `<p>C'est la première question qu'on se pose entre pizzaiolos, et celle qui divise le plus poliment. Empâtement direct : tout dans le pétrin d'un coup, la maturation fait le reste. Poolish ou biga : une pré-fermentation, liquide ou ferme, préparée la veille, puis incorporée. Chacun a ses raisons, et elles tiennent souvent autant à l'organisation du service qu'au résultat dans l'assiette.</p>
<p>On ne va pas t'expliquer la différence, tu la connais mieux que nous. Ce fil sert à comparer les pratiques réelles, en service, avec les contraintes réelles : le volume du samedi, la place dans le froid, le pétrin qu'on a, le four qu'on a.</p>
<p><strong>Ce qu'on aimerait savoir de ton protocole</strong></p>
<ul>
<li><strong>La méthode</strong> : direct, poolish, biga, ou un mélange selon les jours.</li>
<li><strong>Pourquoi celle-là</strong> : le goût, l'alvéolage, la digestibilité, la régularité, ou simplement parce que c'est celle que tu tiens à 200 pâtons.</li>
<li><strong>Le timing</strong> : à quelle heure tu prépares la pré-fermentation, combien de temps avant le pétrissage, et comment ça s'articule avec la maturation à froid.</li>
<li><strong>La farine et l'hydratation</strong> qui vont avec, et le four sur lequel tu cuis.</li>
<li><strong>Ce que ça change en service</strong> : un pâton plus ou moins facile à étaler, plus ou moins tolérant quand il attend.</li>
</ul>
<p><strong>Les questions qui reviennent souvent</strong></p>
<ul>
<li>Est-ce que la biga vaut le temps qu'elle prend quand on tourne seul ?</li>
<li>Est-ce qu'un client remarque la différence, ou est-ce qu'on la fait pour nous ?</li>
<li>Comment vous passez d'une méthode à l'autre sans casser la régularité pendant la transition ?</li>
<li>Est-ce que la méthode change selon la saison, avec la chaleur du labo l'été ?</li>
</ul>
<p>Un protocole complet, c'est mieux qu'un avis. Si tu peux donner tes proportions, tes temps et tes températures, ceux qui hésitent te diront merci. Alors : tu fais quoi, et pourquoi tu en as changé, ou pas ?</p>`,
  },
  {
    category: "pate-farines-empatement",
    slug: "farine-w260-w300-t00-t55-laquelle",
    title: "Farine W260, W300, T00, T55 : laquelle vous utilisez et pour quel résultat ?",
    html: `<p>La farine est le seul ingrédient qu'on touche tous les jours et sur lequel on ne s'accorde jamais. Le W, force boulangère, dit ce que la pâte peut encaisser en temps de maturation ; le T, taux de cendres, dit à quel point elle est raffinée. Entre une W260 pour un empâtement court et une W330 pour trois jours de froid, entre une T00 italienne et une T55 ou T65 de moulin français, chacun a trouvé sa combinaison. Ce fil sert à les mettre côte à côte.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li><strong>La farine</strong>, avec son W, son T, sa provenance (moulin italien, moulin français, mélange maison).</li>
<li><strong>Le protocole</strong> qui va avec : direct ou indirect, hydratation, durée et température de maturation.</li>
<li><strong>Le résultat visé</strong> : napolitaine à bord gonflé, classique fine, romaine croustillante, pizza en pala.</li>
<li><strong>Le four</strong>, parce qu'une farine qui donne une belle corniche à 450 °C ne fait pas la même chose à 320 °C.</li>
<li><strong>Le prix</strong> que tu paies au kilo, et si tu trouves qu'il est justifié.</li>
</ul>
<p><strong>Les questions qui reviennent</strong></p>
<ul>
<li>Est-ce qu'une farine française bien choisie fait le même travail qu'une T00 italienne, ou est-ce qu'il y a une vraie différence au four ?</li>
<li>Comment vous gérez un changement de lot ou de récolte quand la farine ne se comporte plus pareil ?</li>
<li>Est-ce que vous mélangez deux farines, et pour quoi faire ?</li>
<li>Farine bio, farine de blé ancien, semi-complète : pour qui, pour quelle carte ?</li>
</ul>
<p>Un rappel utile : on parle de ce qu'on utilise, pas de ce qu'on vend. Les représentants de moulins sont bienvenus pour répondre à une question technique, pas pour placer leur gamme.</p>
<p>Quelle farine tu utilises, avec quel protocole, et pour quel résultat dans le four ?</p>`,
  },
  {
    category: "pate-farines-empatement",
    slug: "maturation-a-froid-24-48-72h-protocole",
    title: "Maturation à froid 24 h, 48 h, 72 h : votre protocole en service",
    html: `<p>La maturation à froid, c'est une promesse de digestibilité et de goût, et c'est aussi un casse-tête de logistique : il faut de la place dans les armoires, une production qui anticipe le samedi dès le mercredi, et une pâte qui sorte à la bonne température au moment du coup de feu. Chacun a son réglage. Ce fil sert à les comparer, avec les contraintes réelles du service.</p>
<p><strong>Ce qu'on aimerait lire de ton protocole</strong></p>
<ul>
<li><strong>La durée</strong> : 24, 48, 72 heures, ou plus, et si elle varie selon les jours de la semaine.</li>
<li><strong>Le découpage</strong> : pointage en masse à température ambiante puis boulage et froid, ou boulage direct ; combien de temps à chaque étape.</li>
<li><strong>La température</strong> de ton froid, et comment tu la contrôles.</li>
<li><strong>La remise en température</strong> : combien de temps avant le service tu sors les bacs, et comment tu gères un samedi où le service commence fort.</li>
<li><strong>La farine et l'hydratation</strong> qui tiennent cette durée.</li>
</ul>
<p><strong>Les questions qui reviennent</strong></p>
<ul>
<li>Comment vous dimensionnez la production pour le week-end sans jeter le lundi ni manquer le samedi ?</li>
<li>Est-ce qu'un pâton de 72 h se comporte vraiment autrement qu'un pâton de 48 h dans votre four, ou est-ce qu'au-delà d'un certain point la différence est pour nous ?</li>
<li>Que faites-vous des pâtons qui ont dépassé la durée : on les vend, on les jette, on les transforme ?</li>
<li>L'été, avec un labo à 30 °C, comment vous adaptez ?</li>
<li>Combien de bacs, quelle armoire, et où vous mettez tout ça dans un petit local ?</li>
</ul>
<p>Le plus utile, c'est le protocole complet avec les heures : « pétrissage mardi 15 h, pointage 1 h, boulage, froid à 4 °C, sortie vendredi 16 h pour un service à 18 h 30 ». Ça vaut mieux qu'un débat sur la durée idéale.</p>
<p>Ton protocole, de la farine au four : c'est quoi, et qu'est-ce qui a fini par le faire changer ?</p>`,
  },
  {
    category: "pate-farines-empatement",
    slug: "paton-qui-dechire-a-l-etalage",
    title: "Le pâton qui déchire à l'étalage : vos causes et vos remèdes",
    html: `<p>Il y a le pâton qui s'étale tout seul et celui qui déchire dès qu'on l'ouvre. Le second arrive à tout le monde, et rarement pour une seule raison. Ce fil est là pour rassembler les causes que vous avez identifiées chez vous et ce qui les a réglées, parce qu'un pizzaiolo qui a mis trois semaines à comprendre son problème peut en faire gagner trois à un autre.</p>
<p><strong>Les pistes qu'on entend le plus, en vrac</strong></p>
<ul>
<li>Une <strong>maturation trop longue</strong> pour la force de la farine : le réseau de gluten a lâché.</li>
<li>À l'inverse, un <strong>pâton pas assez reposé</strong>, ou sorti du froid trop tard, encore raide.</li>
<li>Une <strong>farine plus faible</strong> que d'habitude : changement de lot, de récolte, de fournisseur.</li>
<li>Un <strong>pétrissage</strong> qui a chauffé la pâte, ou qui a été trop court.</li>
<li>Un <strong>boulage</strong> irrégulier, des pâtons mal serrés ou qui ont croûté dans un bac mal fermé.</li>
<li>Une <strong>hydratation</strong> montée trop vite sans adapter le reste.</li>
<li>Le <strong>geste</strong>, tout simplement : trop de pression au centre, un pâton tourné trop de fois.</li>
</ul>
<p>Ce sont des hypothèses, pas des diagnostics : ton pâton, c'est toi qui le connais.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Le problème précis : déchire au centre, au bord, à la pelle, seulement en fin de service.</li>
<li>Ce que tu as changé, dans quel ordre, et ce qui a marché.</li>
<li>Ce qui n'a rien changé, pour éviter aux autres de perdre du temps.</li>
<li>Ton protocole au moment du problème : farine, hydratation, durée de froid, température de sortie.</li>
</ul>
<p>Un conseil de comptoir qui revient souvent : ne changer qu'une chose à la fois, et noter. C'est plus lent, mais c'est le seul moyen de savoir ce qui a réglé le problème.</p>
<p>Chez toi, c'était quoi la cause, et qu'est-ce qui a fini par le régler ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Fours & matériel
  // ---------------------------------------------------------------------------
  {
    category: "fours-et-materiel",
    slug: "four-electrique-ou-bois-pour-demarrer",
    title: "Four électrique ou four à bois pour démarrer : coût, service, goût",
    html: `<p>Le four est l'achat qui engage le plus : il décide de l'installation, du rythme de service, d'une partie du goût et de l'image de la boutique. Pour une ouverture, la question revient toujours : électrique ou bois ? Le gaz a ses partisans aussi, et on ne le laisse pas de côté. On rassemble ici les arguments qu'on entend, et on aimerait surtout lire les vôtres.</p>
<p><strong>Ce qui se joue dans le choix</strong></p>
<ul>
<li><strong>L'installation</strong> : un four à bois demande un conduit, un ramonage régulier, et parfois l'accord de la copropriété ; un électrique demande la puissance (souvent du triphasé) et un tableau qui suit.</li>
<li><strong>Le coût d'achat</strong>, du simple au quintuple selon la taille et la marque, et le coût de l'énergie chaque mois : bois à stocker, électricité au tarif pro.</li>
<li><strong>Le service</strong> : la montée en température, le nombre de pizzas à l'heure, la régularité entre deux fournées, la fatigue de gérer un feu pendant quatre heures de coup de feu.</li>
<li><strong>Le goût et l'image</strong> : la flamme, le fumé, l'argument commercial du « four à bois » sur la vitrine, et ce que le client perçoit vraiment.</li>
<li><strong>L'assurance</strong>, qui ne regarde pas les deux de la même façon.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ce que tu as choisi à l'ouverture, avec quel budget, et si tu as changé depuis.</li>
<li>Le nombre de pizzas que tu sors à l'heure en plein rush, et à quelle température tu cuis.</li>
<li>Ce que te coûte l'énergie par mois, en ordre de grandeur.</li>
<li>Ce que tes clients disent du four, s'ils en parlent.</li>
<li>Le regret, s'il y en a un : trop petit, trop gourmand, trop lent à chauffer, mal placé dans le local.</li>
</ul>
<p>Un rappel : on parle du four qu'on utilise, pas de celui qu'on vend. Les fabricants et revendeurs peuvent répondre à une question technique, pas faire leur catalogue.</p>
<p>Si tu ouvrais demain avec ce que tu sais aujourd'hui, tu prendrais quoi ?</p>`,
  },
  {
    category: "fours-et-materiel",
    slug: "quel-petrin-pour-100-a-300-patons-par-jour",
    title: "Quel pétrin pour 100 à 300 pâtons par jour ? Retours sur vos modèles",
    html: `<p>Le pétrin est le second gros achat après le four, et celui qu'on regrette le plus souvent d'avoir pris trop petit. Entre 100 et 300 pâtons par jour, la question de la capacité, de la vitesse et du type de pétrin se pose vraiment. Ce fil est pour comparer les modèles en usage, avec leurs bons et leurs mauvais côtés au quotidien.</p>
<p><strong>Ce qui fait le choix</strong></p>
<ul>
<li><strong>Le type</strong> : spirale, bras plongeants, fourche. Chacun travaille la pâte différemment, chauffe plus ou moins, et convient plus ou moins aux hautes hydratations.</li>
<li><strong>La capacité</strong> : on parle en kilos de pâte finie par pétrissée, à mettre en face du poids de tes pâtons et du nombre que tu fais par tournée.</li>
<li><strong>Les vitesses</strong> : une ou deux, et si la seconde sert vraiment dans ton protocole.</li>
<li><strong>La cuve</strong> : fixe ou amovible, tête relevable ou non, ce que ça change pour vider et nettoyer.</li>
<li><strong>L'alimentation</strong> : monophasé ou triphasé, et si ton local peut suivre.</li>
<li><strong>La place</strong> : l'encombrement au sol et la hauteur, dans un labo où chaque mètre compte.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton modèle, sa capacité, son âge, neuf ou occasion, et le prix payé.</li>
<li>Combien de pétrissées tu fais par jour, et à quelle hydratation.</li>
<li>Ce qu'il fait bien, ce qu'il fait mal, ce qui a cassé.</li>
<li>La température de la pâte en fin de pétrissage, si tu la mesures, et comment tu la tiens l'été.</li>
<li>Si tu as changé de pétrin : pourquoi, et ce que ça a changé.</li>
</ul>
<p>Comme partout ici, on parle de ce qu'on utilise. Un revendeur peut répondre à une question précise, pas dérouler sa gamme.</p>
<p>Tu pétris avec quoi, pour combien de pâtons, et tu le rachèterais ?</p>`,
  },
  {
    category: "fours-et-materiel",
    slug: "four-pizza-occasion-pieges-a-verifier",
    title: "Four à pizza d'occasion : les pièges à vérifier avant d'acheter",
    html: `<p>Un four d'occasion, c'est souvent la bonne affaire qui permet d'ouvrir, et parfois le problème qui coûte plus cher que du neuf. La différence se fait à l'inspection. On a rassemblé les points que ceux qui ont acheté d'occasion disent vérifier, et on aimerait compléter la liste avec vos mauvaises surprises.</p>
<p><strong>Pour un four électrique</strong></p>
<ul>
<li><strong>Les résistances</strong> : les tester une par une, sole et voûte, sur chaque chambre. Une résistance morte se remplace, mais le prix et le délai varient beaucoup selon la marque.</li>
<li><strong>La régulation</strong> : thermostats, régulateurs, sondes. Le four doit monter à la température affichée et y rester.</li>
<li><strong>La sole</strong> : fissures, éclats, usure irrégulière. Une sole se remplace, mais il faut pouvoir la trouver.</li>
<li><strong>L'isolation et la porte</strong> : joint, ressort, vitre. Une porte qui ferme mal, c'est de l'énergie perdue à chaque service.</li>
<li><strong>Le câblage et la puissance</strong> : monophasé ou triphasé, l'état des câbles, la conformité de la connexion.</li>
</ul>
<p><strong>Pour un four à bois ou à gaz</strong></p>
<ul>
<li><strong>La voûte et la sole</strong> : fissures, briques descellées, réparations visibles.</li>
<li><strong>Le conduit et l'évacuation</strong> : ce qui vient avec le four et ce qu'il faudra refaire.</li>
<li><strong>Le brûleur</strong> (gaz) : son état, sa conformité, les attestations disponibles.</li>
<li><strong>Le transport</strong> : un four maçonné pèse lourd ; le démontage et le déplacement peuvent coûter plus que le four.</li>
</ul>
<p><strong>Dans tous les cas</strong></p>
<ul>
<li>L'année, le nombre d'années de service, la facture d'origine, l'historique des réparations.</li>
<li>La disponibilité des pièces : une marque qui n'existe plus, c'est un four sans avenir.</li>
<li>Le voir chauffer, à température de service, avant de payer. Un four froid ne dit rien.</li>
<li>Qui démonte, qui transporte, qui installe, qui raccorde, et pour combien.</li>
</ul>
<p>Quel piège tu as découvert après l'achat, et qu'est-ce que tu vérifierais en premier aujourd'hui ?</p>`,
  },
  {
    category: "fours-et-materiel",
    slug: "cellule-armoire-a-patons-froid-organisation",
    title: "Cellule, armoire à pâtons, froid : votre organisation",
    html: `<p>Le froid est le matériel dont on parle le moins et qui décide de beaucoup : la place pour les bacs à pâtons, la tour réfrigérée où on garnit, la cellule pour refroidir les garnitures cuites, l'armoire pour les stocks. Dans un petit local, c'est un puzzle. Ce fil est pour montrer comment chacun l'a résolu.</p>
<p><strong>Ce qui fait l'organisation</strong></p>
<ul>
<li><strong>L'armoire à pâtons</strong> : combien de bacs elle accepte, à quelle température elle tient, et si elle suffit pour la production du week-end.</li>
<li><strong>La tour réfrigérée</strong> : le nombre de bacs GN en surface, la place sous le plan, et si elle est assez près du four pour ne pas faire trois pas par pizza.</li>
<li><strong>La cellule de refroidissement</strong> : indispensable pour certains, inutile pour d'autres selon la carte ; ce qu'elle change pour les garnitures cuites et pour le plan de maîtrise sanitaire.</li>
<li><strong>Le stock</strong> : armoire positive pour la mozzarella et la charcuterie, congélateur ou non, et comment on gère la rotation.</li>
<li><strong>Le relevé des températures</strong> : à la main, avec des sondes connectées, ou un mélange.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>La liste de ton matériel de froid, avec la capacité et l'âge.</li>
<li>Comment tu ranges les bacs à pâtons par jour de maturation, pour ne pas mélanger le 24 h et le 72 h.</li>
<li>Le moment où le froid a été trop juste, et comment tu as fait.</li>
<li>Ce que tu as acheté et qui ne sert à rien, ce que tu aurais dû acheter plus tôt.</li>
<li>Comment tu tiens la chaîne du froid en plein service, quand la tour est ouverte toutes les trente secondes.</li>
</ul>
<p>Un plan du labo dessiné à la main, avec l'emplacement de chaque appareil, ferait le bonheur de ceux qui aménagent. Et toi, ton froid, c'est quoi, et où est-ce qu'il coince ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Garnitures, recettes & carte
  // ---------------------------------------------------------------------------
  {
    category: "recettes-et-carte",
    slug: "combien-de-pizzas-sur-la-carte",
    title: "Combien de pizzas sur votre carte ? Courte carte contre carte large",
    html: `<p>Huit pizzas ou quarante ? La carte courte promet des stocks simples, un coût matière tenu et un service rapide ; la carte large promet que chaque client trouve la sienne. Les deux marchent, on en voit des exemples partout. Ce fil est pour comparer ce que ça donne chez vous, en chiffres et en service.</p>
<p><strong>Ce qui se joue avec la longueur de la carte</strong></p>
<ul>
<li><strong>Les stocks</strong> : chaque référence de plus, c'est un ingrédient de plus à acheter, à stocker, à faire tourner, et parfois à jeter.</li>
<li><strong>La vitesse</strong> : une carte que l'équipe connaît par cœur va plus vite au garnissage, et se trompe moins.</li>
<li><strong>Le choix client</strong> : une carte longue rassure certains clients et en perd d'autres qui mettent cinq minutes à choisir.</li>
<li><strong>La marge</strong> : la répartition des ventes sur la carte dit où est l'argent. Souvent, une poignée de pizzas fait la grande majorité du chiffre.</li>
<li><strong>L'identité</strong> : une carte courte dit « on fait ça, et on le fait bien » ; une carte longue dit « il y en a pour tout le monde ».</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Le nombre de pizzas sur ta carte, et depuis combien de temps il n'a pas bougé.</li>
<li>Combien de références font la majorité de tes ventes, si tu regardes ta caisse.</li>
<li>Ce que tu as retiré de la carte, et si des clients l'ont réclamé.</li>
<li>Comment tu fais vivre la carte : pizza du mois, saison, suggestion du soir.</li>
<li>Le nombre d'ingrédients distincts que tu dois stocker pour tenir ta carte.</li>
</ul>
<p>Une chose qu'on entend souvent : les pizzas qu'on garde « parce qu'un habitué la prend » finissent par être plus nombreuses que celles qui se vendent. Est-ce que c'est votre cas aussi ? Et combien de pizzas, chez vous, c'est le bon nombre ?</p>`,
  },
  {
    category: "recettes-et-carte",
    slug: "la-pizza-signature",
    title: "La pizza signature : celle qui fait votre réputation",
    html: `<p>Il y a la Margherita, que tout le monde fait, et il y a celle pour laquelle on vient chez toi. Une pizza signature, c'est une recette, un nom, parfois une histoire, et une place à part sur la carte. Ce fil est pour raconter la vôtre : comment elle est née, ce qu'elle a changé, et comment vous la faites vivre.</p>
<p><strong>Ce qui fait une signature</strong></p>
<ul>
<li>Un <strong>produit</strong> qu'on ne trouve pas ailleurs dans le quartier : un fromage local, une charcuterie précise, un légume de saison qui revient chaque année.</li>
<li>Un <strong>nom</strong> qu'on retient et qu'on répète, souvent celui d'une personne, d'un lieu, d'une blague de comptoir.</li>
<li>Une <strong>histoire</strong> vraie : la pizza que ta grand-mère faisait, celle qu'un client a demandée et qui est restée, celle que tu as ratée avant de la réussir.</li>
<li>Une <strong>place</strong> sur la carte, sur la vitrine, sur les réseaux : la signature se voit avant de se goûter.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>La pizza, ses ingrédients (ou ceux que tu acceptes de dire), son nom.</li>
<li>Comment elle est née et depuis quand elle est sur la carte.</li>
<li>Sa part dans tes ventes, en ordre de grandeur : une pizza sur dix, une sur trois ?</li>
<li>Son prix par rapport au reste de la carte, et comment tu l'as fixé.</li>
<li>Ce qu'elle t'a apporté : des clients, des avis, des articles dans la presse locale, un concours.</li>
<li>Comment tu la protèges : recette gardée, ingrédient exclusif, ou au contraire tu la partages volontiers.</li>
</ul>
<p>Certains diront qu'il n'y a pas de signature, que c'est la pâte qui fait la réputation. C'est un point de vue qu'on aimerait lire aussi.</p>
<p>Alors, la tienne, c'est laquelle ? Et est-ce que tu l'avais prévue, ou est-ce qu'elle s'est imposée toute seule ?</p>`,
  },
  {
    category: "recettes-et-carte",
    slug: "fixer-le-prix-d-une-pizza-votre-methode",
    title: "Fixer le prix d'une pizza : votre méthode",
    html: `<p>Le prix d'une pizza, c'est le sujet qu'on évite en public et qu'on discute en privé. Il y a plusieurs façons de le fixer, et la plupart des pizzaiolos en combinent au moins deux sans toujours le dire. Ce fil est pour poser sa méthode sur la table, et voir celle des autres.</p>
<p><strong>Les méthodes qu'on entend</strong></p>
<ul>
<li><strong>Le coefficient sur le coût matière</strong> : on chiffre la pizza (pâton, sauce, fromage, garniture, carton), on multiplie par un coefficient. En restauration on entend souvent parler de 3 à 4, mais c'est une règle de pouce, pas une loi ; le bon coefficient dépend de tes charges.</li>
<li><strong>Le marché</strong> : on regarde les prix des pizzerias autour, et on se place au-dessus, au niveau, ou en dessous, selon ce qu'on veut dire.</li>
<li><strong>La valeur perçue</strong> : une pizza à la burrata et au jambon de Parme peut se vendre bien au-delà de son coefficient, une Margherita rarement.</li>
<li><strong>Le prix rond</strong> : 12 €, 12,50 €, 12,90 € ne racontent pas la même chose, et on ne le vend pas pareil au comptoir et en ligne.</li>
<li><strong>La gamme</strong> : l'écart entre la moins chère et la plus chère de la carte, et où on veut que le client se place.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ta méthode principale, et ce que tu ajustes ensuite à la main.</li>
<li>Le prix de ta Margherita et de ta pizza la plus chère, avec ta ville, pour situer.</li>
<li>La dernière fois que tu as augmenté tes prix : de combien, comment tu l'as annoncé, ce que les clients ont dit.</li>
<li>Est-ce que tu as un prix différent sur place, à emporter, en livraison, sur les plateformes ?</li>
<li>La pizza que tu vends trop peu cher et que tu gardes quand même.</li>
</ul>
<p>Pour chiffrer le coût matière, il y a un fil dédié dans <a href="/forum/gestion-et-rentabilite">Gestion & rentabilité</a>. Ici, on parle du prix de vente. Comment tu fixes les tiens ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Formation, reconversion & concours
  // ---------------------------------------------------------------------------
  {
    category: "formation-et-reconversion",
    slug: "reconversion-pizzaiolo-30-40-50-ans",
    title: "Reconversion pizzaiolo à 30, 40, 50 ans : vos parcours",
    html: `<p>Une bonne part des pizzaiolos qu'on rencontre n'ont pas commencé par là. Cuisinier, commercial, informaticien, chauffeur, cadre en bureau : le four est venu après, souvent après une envie longtemps repoussée. Ce fil est pour raconter ces parcours, avec ce qui a aidé et ce qui a fait peur.</p>
<p><strong>Les questions qui reviennent avant de sauter</strong></p>
<ul>
<li><strong>Apprendre où ?</strong> Une école, un stage chez un pizzaiolo, des mois de pratique à la maison, ou tout ça. Il n'existe pas de diplôme d'État de pizzaiolo : le métier s'apprend en le faisant, et chacun a trouvé sa façon.</li>
<li><strong>Vivre de quoi pendant la transition ?</strong> Les droits au chômage maintenus pendant la création, l'aide à la reprise d'entreprise, les économies, le conjoint qui tient le foyer : chaque situation est différente et se prépare.</li>
<li><strong>Le corps</strong> : quatre heures debout devant un four à 400 °C, le samedi soir, à 45 ans, ce n'est pas la même chose qu'à 25. Ceux qui ont franchi le pas en parlent franchement.</li>
<li><strong>La famille</strong> : les soirs et les week-ends travaillés, c'est une vie qui change pour tout le monde à la maison.</li>
<li><strong>Le statut</strong> : salarié chez quelqu'un d'abord pour apprendre, camion pour tester, boutique tout de suite ?</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ce que tu faisais avant, à quel âge tu as basculé, et ce qui a déclenché la décision.</li>
<li>Comment tu as appris, combien de temps ça a pris avant de te sentir prêt pour un service.</li>
<li>Comment tu as financé la transition.</li>
<li>Ce que ton ancien métier t'apporte au four : la gestion, le commerce, l'organisation.</li>
<li>Ce que tu dirais à quelqu'un de 45 ans qui y pense depuis dix ans.</li>
</ul>
<p>Un rappel : ici, on ne juge pas les parcours. Celui qui a mis huit ans à se décider a autant à dire que celui qui a tout plaqué en trois mois.</p>
<p>Tu viens d'où, et qu'est-ce qui t'a décidé ?</p>`,
  },
  {
    category: "formation-et-reconversion",
    slug: "formation-pizzaiolo-ecole-prix-ca-vaut-le-coup",
    title: "Formation pizzaiolo : quelle école, combien, est-ce que ça vaut le coup ?",
    html: `<p>Il y a des écoles de pizza partout en France, des formations de deux jours et des cursus de plusieurs semaines, des stages chez un pizzaiolo reconnu et des vidéos gratuites. Les prix vont de quelques centaines d'euros à plusieurs milliers. Et la question reste la même pour tout le monde : est-ce que ça vaut le coup, et laquelle ?</p>
<p><strong>Ce qu'on entend, dans les deux sens</strong></p>
<ul>
<li>Pour : on gagne des mois, on évite les erreurs de base, on repart avec un protocole qui tient, on rencontre des gens du métier.</li>
<li>Contre : on apprend sur un four et une farine qu'on n'aura pas, on repart avec une méthode et pas un métier, et le vrai apprentissage commence au premier samedi soir.</li>
<li>Entre les deux : la formation sert surtout à celui qui n'a jamais travaillé en cuisine ; pour un cuisinier, un stage chez un pizzaiolo suffit souvent.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>La formation que tu as suivie : durée, prix, format (école, stage, en ligne), sans forcément nommer si tu ne veux pas.</li>
<li>Ce que tu en as retiré de concret, et ce qui t'a manqué.</li>
<li>Comment tu l'as financée : compte personnel de formation, France Travail, opérateur de compétences, ou de ta poche.</li>
<li>Si tu n'as pas fait de formation : comment tu as appris, et si tu le regrettes.</li>
<li>Si tu formes toi-même des gens aujourd'hui : ce que tu leur apprends en priorité.</li>
</ul>
<p><strong>Une règle claire pour ce fil</strong></p>
<p>On parle de la formation qu'on a suivie, pas de celle qu'on vend. Les formateurs sont bienvenus pour répondre à une question précise et se présenter honnêtement ; les messages qui ressemblent à une plaquette sont retirés. Et un retour d'expérience négatif sur une école, s'il est factuel et poli, a sa place ici.</p>
<p>Quelle formation tu as faite, combien elle a coûté, et est-ce que tu la referais ?</p>`,
  },
  {
    category: "formation-et-reconversion",
    slug: "concours-championnats-ce-que-ca-apporte",
    title: "Concours et championnats : ce que ça apporte vraiment à une boutique",
    html: `<p>Championnat de France, sélections régionales, championnats du monde en Italie, concours organisés par des salons ou des fournisseurs : les occasions de se mesurer ne manquent pas. Une place sur un podium finit sur la vitrine et dans la presse locale. Mais entre le coût, le temps de préparation et les jours de fermeture, est-ce que ça rapporte à la boutique ? Ce fil est pour ceux qui y sont allés, et pour ceux qui hésitent.</p>
<p><strong>Ce qu'on entend</strong></p>
<ul>
<li>Le titre attire : un article dans le journal, des clients qui viennent « goûter la pizza championne », des avis qui le mentionnent pendant des mois.</li>
<li>La préparation fait progresser : on travaille une recette pendant des semaines, on la goûte cent fois, et toute la carte en profite.</li>
<li>Le réseau : on rencontre des pizzaiolos de toute la France, des fournisseurs, des formateurs, et ça reste.</li>
<li>Mais : l'inscription, le déplacement, les ingrédients, les jours de fermeture, et la déception possible. Et une pizza de concours n'est pas toujours une pizza qui se vend le samedi soir.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Le concours, la catégorie, l'année, le résultat, et ce que ça a coûté au total.</li>
<li>Ce que ça a changé dans la boutique dans les semaines qui ont suivi : fréquentation, presse, avis.</li>
<li>Est-ce que la pizza du concours est sur ta carte aujourd'hui, et si elle se vend.</li>
<li>Comment tu as préparé : seul, avec un coach, avec l'équipe.</li>
<li>Ce que tu dirais à quelqu'un qui hésite à s'inscrire pour la première fois.</li>
</ul>
<p>Et pour ceux qui n'y vont pas par choix : pourquoi, et est-ce que la réputation d'une boutique peut se faire sans ?</p>
<p>Tu as concouru ? Qu'est-ce que ça a vraiment apporté à ta boutique, en bien comme en moins bien ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Gestion, prix de revient & rentabilité
  // ---------------------------------------------------------------------------
  {
    category: "gestion-et-rentabilite",
    slug: "cout-matiere-pizza-calcul-et-ou-vous-situez",
    title: "Coût matière d'une pizza : comment vous le calculez, et où vous vous situez",
    html: `<p>Le coût matière, c'est ce que coûte une pizza en ingrédients et en emballage avant qu'on la vende. Tout le monde en a une idée, beaucoup l'ont calculé une fois à l'ouverture, moins l'ont recalculé depuis la dernière hausse de la mozzarella. Ce fil est pour comparer les méthodes et les ratios, sans tabou.</p>
<p><strong>Ce qu'on met dedans, et ce qu'on oublie</strong></p>
<ul>
<li>Le <strong>pâton</strong> : farine, eau, sel, levure, huile, au poids réel de ton pâton.</li>
<li>La <strong>base</strong> : sauce tomate ou crème, huile, origan.</li>
<li>Le <strong>fromage</strong>, au gramme réellement posé, pas au gramme théorique. C'est là que l'écart se creuse le plus.</li>
<li>La <strong>garniture</strong>, ingrédient par ingrédient, avec les pertes (parage, fin de bac).</li>
<li>Le <strong>carton</strong>, la serviette, le sachet, la boîte de sauce. Souvent oubliés, jamais négligeables.</li>
</ul>
<p>On a détaillé la méthode et les ordres de grandeur dans l'article <a href="/blog/cout-matiere-pizza-calcul-ratio-prix">Coût matière d'une pizza : calcul, ratio et prix</a>. Mais l'article donne une méthode ; ce fil doit donner des chiffres vécus.</p>
<p><strong>Où on se situe</strong></p>
<p>D'après ce qu'on entend sur le terrain, le ratio coût matière sur prix de vente hors taxes se situe pour la plupart entre un quart et un tiers, avec de vrais écarts selon la carte, le positionnement et la façon d'acheter. Ce n'est pas une norme, c'est une fourchette ; la tienne peut être ailleurs pour de bonnes raisons.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ta méthode : fiche technique par pizza, calcul global sur les achats du mois, ou les deux.</li>
<li>Ton ratio, en ordre de grandeur, pour ta Margherita et pour ta pizza la plus garnie.</li>
<li>À quelle fréquence tu recalcules, et ce qui te fait le faire.</li>
<li>L'ingrédient qui a le plus bougé cette année, et ce que tu as fait.</li>
<li>Comment tu pèses en service : à l'œil, à la balance, à la louche calibrée.</li>
</ul>
<p>Tu es à combien, comment tu le sais, et qu'est-ce qui te ferait bouger ?</p>`,
  },
  {
    category: "gestion-et-rentabilite",
    slug: "marge-charges-salaire-patron-pizzeria-rentable",
    title: "Marge, charges, salaire du patron : à quoi ressemble une pizzeria rentable ?",
    html: `<p>Une pizzeria qui a du monde n'est pas forcément une pizzeria qui gagne de l'argent, et tout le monde ici le sait. Ce qui reste à la fin du mois dépend de la structure de charges, et cette structure, on la connaît rarement en détail avant d'avoir fait un premier bilan. Ce fil est pour parler chiffres, en ordres de grandeur, entre gens qui les vivent.</p>
<p><strong>Les grands postes</strong></p>
<ul>
<li><strong>Le coût matière</strong>, qui a son fil dédié dans cette rubrique.</li>
<li><strong>Le personnel</strong>, salaires et charges, y compris le tien si tu es salarié de ta société.</li>
<li><strong>Le loyer et les charges du local</strong>.</li>
<li><strong>L'énergie</strong>, qui pèse plus lourd depuis quelques années, surtout avec un four électrique.</li>
<li><strong>Les emballages et les consommables</strong>.</li>
<li><strong>Les commissions</strong> des plateformes et les frais bancaires.</li>
<li><strong>Le reste</strong> : assurances, comptable, logiciels, téléphone, entretien, communication.</li>
</ul>
<p><strong>Ce qui reste</strong></p>
<p>L'excédent brut d'exploitation, ce que l'activité dégage avant les remboursements d'emprunt et les impôts, est souvent le chiffre que le comptable regarde en premier. Et il y a la question que personne ne pose à voix haute : combien se paie le patron, en salaire et en dividendes, pour combien d'heures par semaine ?</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton chiffre d'affaires annuel, en fourchette, et ton format (salle, emporter, livraison, camion).</li>
<li>La part de chaque grand poste, en pourcentage du chiffre, telle que tu la connais.</li>
<li>Ce que tu te verses, et ce que tu voudrais te verser.</li>
<li>Le poste qui t'a surpris à la première lecture de ton bilan.</li>
<li>Ce que tu as changé qui a le plus amélioré le résultat.</li>
</ul>
<p>Personne n'est obligé de donner ses chiffres exacts : des fourchettes et des pourcentages suffisent. Ce qui compte, c'est que quelqu'un qui ouvre puisse se dire « voilà à quoi ça ressemble ». À quoi ça ressemble, chez toi ?</p>`,
  },
  {
    category: "gestion-et-rentabilite",
    slug: "augmenter-panier-moyen-sans-augmenter-les-prix",
    title: "Augmenter le panier moyen sans augmenter les prix : ce qui marche chez vous",
    html: `<p>Le panier moyen, c'est ce qu'un client dépense à chaque commande. Il bouge sans toucher au prix des pizzas : une boisson proposée, un dessert visible, une formule qui tombe juste, un supplément qu'on n'oubliait pas de proposer. Ce fil est pour lister ce qui a marché chez vous, et ce qui n'a rien donné.</p>
<p><strong>Ce qu'on entend le plus</strong></p>
<ul>
<li><strong>La boisson proposée</strong> systématiquement, au comptoir comme au téléphone. Le geste le plus simple, et le plus oublié en plein rush.</li>
<li><strong>Le dessert</strong> qui se voit : tiramisu, panna cotta, dessert maison en vitrine ou sur la carte en ligne, pas en dernière ligne.</li>
<li><strong>La formule</strong> pizza + boisson + dessert à un prix qui rend le choix facile.</li>
<li><strong>Les suppléments</strong> nommés et à prix visible : burrata, œuf, pâte spéciale. Le client ne demande pas ce qu'il ne voit pas.</li>
<li><strong>Le format</strong> : une grande taille, une pizza à partager, le lot de deux pour le vendredi soir.</li>
<li><strong>Les produits d'épicerie</strong> : la bouteille d'huile, la sauce, la bière locale à emporter.</li>
</ul>
<p>On a rassemblé ce qu'on a observé dans l'article <a href="/blog/augmenter-panier-moyen-pizzeria">Augmenter le panier moyen d'une pizzeria</a>, mais c'est dans ce fil qu'on aimerait lire ce que ça donne pour de vrai.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton panier moyen, en ordre de grandeur, et s'il diffère entre le comptoir, le téléphone et la commande en ligne.</li>
<li>Le geste ou le produit qui l'a fait bouger, et de combien.</li>
<li>Ce que tu as essayé et abandonné : le dessert qui ne partait pas, la formule que personne ne comprenait.</li>
<li>Comment l'équipe s'y prend au comptoir sans que ça sonne forcé.</li>
</ul>
<p>Un point qu'on entend souvent : le panier est plus haut quand le client commande sans pression, seul devant son écran, que quand il y a la file derrière lui. Est-ce que c'est ce que tu observes ? Et chez toi, qu'est-ce qui marche ?</p>`,
  },
  {
    category: "gestion-et-rentabilite",
    slug: "recruter-et-garder-un-bon-pizzaiolo",
    title: "Recruter et garder un bon pizzaiolo : salaires, horaires, ambiance",
    html: `<p>Trouver un pizzaiolo qui tient le four un samedi soir, qui arrive à l'heure et qui reste plus d'une saison, c'est devenu l'un des sujets les plus durs du métier. Ce fil est pour parler de ce qui fait qu'on trouve, et de ce qui fait qu'on garde : la paie, les horaires, la façon de travailler ensemble.</p>
<p><strong>Ce qui se discute</strong></p>
<ul>
<li><strong>Le salaire</strong> : la convention collective des hôtels, cafés et restaurants fixe des minima par niveau ; la réalité du marché est souvent au-dessus pour quelqu'un d'expérimenté. Ce qui se pratique dans ta région vaut la peine d'être partagé.</li>
<li><strong>Les horaires</strong> : coupures ou journée continue, nombre de soirs par semaine, deux jours de repos consécutifs ou non. Beaucoup disent que c'est ce qui fait rester, plus que la paie.</li>
<li><strong>L'autonomie</strong> : un pizzaiolo qui a son mot à dire sur la pâte et sur la carte s'investit autrement.</li>
<li><strong>La formation</strong> : embaucher quelqu'un qui sait déjà, ou former un débutant motivé.</li>
<li><strong>L'ambiance</strong> : le respect en plein coup de feu, le repas d'équipe, la façon de gérer une erreur.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Comment tu as trouvé ton dernier pizzaiolo : annonce, bouche-à-oreille, école, un client.</li>
<li>Ce que tu proposes en salaire et en horaires, en ordre de grandeur, et ta région.</li>
<li>Ce que tu as changé pour que quelqu'un reste, et si ça a marché.</li>
<li>Ce que les candidats te demandent en premier en entretien.</li>
<li>Du côté salarié : ce qui te fait rester dans une boutique, et ce qui te fait partir.</li>
</ul>
<p>Pour publier une offre, c'est dans la section <a href="/forum/emploi">Emploi</a>, avec le formulaire prévu : elle y sera vue par ceux qui cherchent, et les CV y sont protégés. Ici, on parle de ce qui fait qu'un recrutement marche.</p>
<p>Alors, qu'est-ce qui fait qu'un bon pizzaiolo reste chez toi ?</p>`,
  },
  {
    category: "gestion-et-rentabilite",
    slug: "logiciel-de-caisse-en-pizzeria",
    title: "Logiciel de caisse en pizzeria : lequel vous utilisez, ce qui vous manque",
    html: `<p>La caisse est le logiciel qu'on utilise toute la journée et dont on ne parle jamais, sauf quand elle plante un samedi à 20 h. Entre la caisse sur tablette, la caisse classique, la caisse qui gère aussi les commandes en ligne et les plateformes, l'offre est large et les prix vont de l'abonnement modeste à l'installation à plusieurs milliers d'euros. Ce fil est pour comparer ce que vous utilisez, avec ses qualités et ses manques.</p>
<p><strong>Ce que la loi demande</strong></p>
<p>Depuis 2018, un commerçant assujetti à la TVA qui encaisse des particuliers avec un logiciel de caisse doit utiliser un logiciel sécurisé (inaltérabilité, sécurisation, conservation, archivage des données). La preuve de conformité a fait des allers-retours en 2025 et 2026 entre le certificat d'un organisme accrédité et l'attestation de l'éditeur ; aujourd'hui les deux sont admis, mais demande le document à ton éditeur et garde-le, parce que c'est ce que le contrôle réclame. Le point à jour est sur <a href="https://www.economie.gouv.fr/entreprises/gerer-son-entreprise-au-quotidien/gerer-sa-comptabilite-et-ses-demarches/ce-quil-faut-savoir-sur-la-certification-des-logiciels-de-caisse">economie.gouv.fr</a>, et ton comptable a le dernier mot.</p>
<p><strong>Ce qui fait la différence en pizzeria</strong></p>
<ul>
<li>La <strong>vitesse</strong> au comptoir : une pizza avec deux suppléments et une boisson en trois touches, pas en huit.</li>
<li>La <strong>gestion de l'emporter et de la livraison</strong> : horaire de retrait, adresse, livreur, état de la commande.</li>
<li>L'<strong>impression en cuisine</strong>, ou l'écran, et l'ordre dans lequel les commandes arrivent au four.</li>
<li>Les <strong>commandes en ligne et les plateformes</strong> qui arrivent dans la caisse au lieu d'être ressaisies.</li>
<li>Les <strong>rapports</strong> : ce qui se vend, à quelle heure, à quel prix moyen.</li>
<li>Le <strong>support</strong> un samedi soir, et ce qui se passe quand internet tombe.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ta caisse, depuis combien de temps, ce qu'elle te coûte par mois.</li>
<li>Ce qu'elle fait bien et ce qui te manque tous les jours.</li>
<li>Si tu as changé : pourquoi, et comment s'est passée la migration.</li>
</ul>
<p>Les éditeurs sont bienvenus pour répondre à une question précise, pas pour faire la démonstration. Alors, tu encaisses avec quoi, et qu'est-ce qui te manque ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Réglementation, hygiène & fiscalité
  // ---------------------------------------------------------------------------
  {
    category: "reglementation-et-hygiene",
    slug: "affichage-obligatoire-pizzeria-checklist",
    title: "Affichage obligatoire en pizzeria : la checklist",
    html: `<p>Il y a ce qu'on doit afficher, ce qu'on croit devoir afficher, et ce qu'on a oublié depuis le dernier passage du contrôle. Voici la liste telle qu'on la comprend, à confronter avec ce que vous avez vécu en contrôle. Le détail officiel est sur <a href="https://entreprendre.service-public.fr/vosdroits/F22387">entreprendre.service-public.fr</a>, et l'article <a href="/blog/affichage-obligatoire-pizzeria-carte-vitrine">Affichage obligatoire en pizzeria</a> reprend chaque point avec le texte de référence.</p>
<p><strong>Les prix</strong></p>
<ul>
<li>La carte avec les prix, toutes taxes et service compris, <strong>visible de l'extérieur</strong> pendant le service et à l'intérieur.</li>
<li>Pour les boissons, les prix des plus courantes affichés de la même façon, si tu en sers sur place.</li>
<li>Le prix sur le ticket doit être celui de la carte.</li>
</ul>
<p><strong>Ce qu'il y a dans l'assiette</strong></p>
<ul>
<li>Les <strong>14 allergènes</strong> à déclaration obligatoire : sur la carte, ou dans un document tenu à disposition et signalé.</li>
<li>L'<strong>origine des viandes</strong> : bovine, porcine, ovine, volaille, y compris dans les préparations et les produits transformés depuis 2024. Pour une pizzeria, ça concerne le jambon, le chorizo, la viande hachée, le poulet.</li>
<li>La mention <strong>« fait maison »</strong>, facultative, mais encadrée si tu l'utilises.</li>
</ul>
<p><strong>La salle, si tu en as une</strong></p>
<ul>
<li>L'interdiction de fumer et de vapoter, avec la signalétique réglementaire.</li>
<li>Si tu vends de l'alcool : la licence, et le panneau sur la protection des mineurs et la répression de l'ivresse publique.</li>
<li>L'information sur l'eau potable gratuite à la demande.</li>
<li>L'accessibilité, si tu as un registre public.</li>
</ul>
<p><strong>Ce qu'on entend en plus</strong></p>
<ul>
<li>Les horaires d'ouverture sur la porte, pas obligatoires, mais le contrôle regarde parfois la cohérence avec la carte extérieure.</li>
<li>La vidéosurveillance, si tu en as, avec son panneau.</li>
<li>Le minimum de paiement par carte, s'il y en a un, affiché clairement.</li>
</ul>
<p>Ce fil ne remplace ni la chambre des métiers, ni la CCI, ni ton comptable. Il sert à comparer ce que chacun a mis en place et ce que le contrôle a réellement regardé.</p>
<p>Qu'est-ce qu'on te reprochait lors de ton dernier contrôle, et qu'est-ce qui manque à cette liste ?</p>`,
  },
  {
    category: "reglementation-et-hygiene",
    slug: "haccp-plan-de-maitrise-sanitaire-registres",
    title: "HACCP et plan de maîtrise sanitaire : comment vous tenez vos registres",
    html: `<p>Le plan de maîtrise sanitaire, c'est le classeur qu'on doit pouvoir présenter à tout moment, et qu'on remplit entre deux services. Chaque pizzeria a trouvé sa façon de le tenir sans y passer ses nuits : papier, tableur, application, ou un mélange. Ce fil est pour comparer les organisations, pas pour redire la réglementation.</p>
<p><strong>Le cadre, en deux mots</strong></p>
<ul>
<li>Le PMS est obligatoire pour toute activité de restauration commerciale, avec ses bonnes pratiques d'hygiène, ses procédures fondées sur les principes HACCP et sa traçabilité.</li>
<li>Au moins une personne de l'établissement doit avoir suivi la <strong>formation à l'hygiène alimentaire de 14 heures</strong>, sauf expérience ou diplôme reconnu ; le détail est sur le site du <a href="https://agriculture.gouv.fr/restauration-quelles-obligations-en-matiere-de-formation-a-lhygiene-des-aliments">ministère de l'Agriculture</a>.</li>
<li>L'activité doit être déclarée auprès de la direction départementale en charge de la protection des populations.</li>
</ul>
<p><strong>Ce qu'on tient au quotidien</strong></p>
<ul>
<li>Les <strong>relevés de température</strong> des enceintes froides, une ou deux fois par jour.</li>
<li>La <strong>réception des marchandises</strong> : température, état, dates.</li>
<li>La <strong>traçabilité</strong> : étiquettes conservées, lots, DLC des produits ouverts.</li>
<li>Le <strong>plan de nettoyage</strong> : qui, quoi, quand, avec quel produit, signé.</li>
<li>Le <strong>refroidissement</strong> des préparations cuites, si tu en fais.</li>
<li>Les <strong>non-conformités</strong> et ce que tu as fait.</li>
<li>La <strong>lutte contre les nuisibles</strong>, avec le contrat ou les relevés.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton support : classeur papier, feuilles plastifiées, tableur, application, sondes connectées.</li>
<li>Combien de temps ça te prend par jour, honnêtement.</li>
<li>Le registre que tu as le plus de mal à tenir à jour, et ton astuce.</li>
<li>Ce que le dernier contrôle a demandé à voir en premier.</li>
<li>Comment tu formes l'équipe pour que ça continue quand tu n'es pas là.</li>
</ul>
<p>Un rappel : ce fil ne remplace pas la formation ni un conseil de professionnel de l'hygiène. Il sert à voir comment les autres font pour que ce soit tenable.</p>
<p>Ton PMS, tu le tiens comment, et qu'est-ce qui te prend le plus de temps ?</p>`,
  },
  {
    category: "reglementation-et-hygiene",
    slug: "tva-5-5-10-20-en-pizzeria",
    title: "TVA 5,5 %, 10 %, 20 % en pizzeria : ce qui s'applique à quoi",
    html: `<p>Trois taux de TVA cohabitent dans une pizzeria, et la frontière entre eux tient à une question simple en apparence : est-ce que ce qu'on vend est fait pour être mangé tout de suite ? Voici ce qu'on comprend des textes. Ton comptable a le dernier mot, et ce fil sert à confronter la règle avec ce que vous appliquez en caisse.</p>
<p><strong>10 %</strong></p>
<p>C'est le taux de la restauration : tout ce qui est vendu pour une <strong>consommation immédiate</strong>, sur place, à emporter ou en livraison. Une pizza chaude, sur place ou dans son carton, c'est 10 %. Une boisson sans alcool servie en salle, ou à emporter dans un gobelet ouvert, c'est 10 % aussi.</p>
<p><strong>5,5 %</strong></p>
<p>C'est le taux des produits alimentaires vendus pour une <strong>consommation différée</strong> : ce que le client emporte pour le manger plus tard. Une pizza vendue froide sous vide pour être réchauffée à la maison, une bouteille d'huile, un pot de sauce, une bouteille d'eau ou de soda fermée, une pizza surgelée : 5,5 %. Le tableau récapitulatif de l'administration, produit par produit et situation par situation, est sur le <a href="https://bofip.impots.gouv.fr/bofip/7204-PGP.html/identifiant=BOI-ANNX-000495-20240207">BOFiP</a>.</p>
<p><strong>20 %</strong></p>
<p>Les <strong>boissons alcoolisées</strong>, toujours, sur place comme à emporter. Et quelques produits qui restent au taux normal quelle que soit la situation, comme la confiserie et certains chocolats.</p>
<p><strong>Les cas qui font hésiter</strong></p>
<ul>
<li>Le <strong>menu</strong> pizza + bière : il faut ventiler, la pizza à 10 % et la bière à 20 %.</li>
<li>La <strong>canette</strong> vendue avec la pizza à emporter : fermée, elle relève en principe du 5,5 %, même si elle sera bue dans la foulée.</li>
<li>Le <strong>dessert</strong> emballé industriellement à emporter : selon le conditionnement, l'un ou l'autre.</li>
<li>Les <strong>plateformes</strong> : la TVA sur la vente reste la tienne ; la commission qu'elles te facturent porte sa propre TVA, récupérable.</li>
</ul>
<p>Ce qu'on entend souvent : la caisse est paramétrée à l'ouverture et plus personne n'y touche, alors que la carte a changé trois fois depuis. Un contrôle regarde ça.</p>
<p>Comment tu as paramétré ta caisse, et quel cas t'a fait appeler ton comptable ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Commande en ligne, livraison & plateformes
  // ---------------------------------------------------------------------------
  {
    category: "commande-en-ligne-et-livraison",
    slug: "commission-uber-eats-deliveroo-ce-qui-reste",
    title: "Commission Uber Eats / Deliveroo : combien il vous reste vraiment par pizza",
    html: `<p>Les plateformes amènent des commandes qu'on n'aurait pas eues, c'est vrai. Elles prennent une commission au passage, c'est vrai aussi. Ce qui reste vraiment par pizza, une fois la commission, la TVA sur la commission, les promotions et le carton comptés, chacun le calcule à sa façon, et beaucoup ne l'ont jamais posé sur le papier. Ce fil est pour le faire ensemble.</p>
<p><strong>Ce qui entre dans le calcul</strong></p>
<ul>
<li>La <strong>commission</strong>, prélevée sur le prix TTC de la commande, avec un taux qui dépend de la formule (livraison par la plateforme, retrait sur place) et du contrat. Les grilles publiques des plateformes situent la formule livraison autour d'un tiers du prix ; le taux réel est celui de ton contrat.</li>
<li>La <strong>TVA sur la commission</strong>, à 20 %, que tu récupères si tu es assujetti, mais qui pèse sur la trésorerie.</li>
<li>Les <strong>promotions</strong> que tu finances, et les frais de mise en avant.</li>
<li>Le <strong>prix affiché</strong> : beaucoup vendent plus cher sur la plateforme qu'au comptoir ; c'est un choix qui change tout le calcul.</li>
<li>Le <strong>coût matière</strong> et l'<strong>emballage</strong>, qui ne changent pas parce que la commande vient d'une application.</li>
<li>Les <strong>remboursements</strong> pour commande abîmée ou en retard, et qui les supporte.</li>
</ul>
<p>On a posé la méthode et un exemple chiffré dans l'article <a href="/blog/commission-uber-eats-cout-reel-pizza">Commission Uber Eats : le coût réel par pizza</a>. Ici, ce sont vos chiffres qu'on aimerait lire.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Le taux de ta commission, la formule, et depuis quand.</li>
<li>Ce qu'il te reste sur une pizza vendue à un prix donné, une fois tout compté.</li>
<li>La part des plateformes dans ton chiffre, et si elle a monté ou baissé.</li>
<li>Si tu majores tes prix sur les plateformes, et de combien.</li>
<li>Ce que tu fais pour que le client de plateforme devienne un client direct la fois suivante, si tu essaies.</li>
</ul>
<p>Personne ne juge ici ceux qui sont sur les plateformes ni ceux qui les ont quittées : chaque boutique a ses raisons. Mais le calcul, lui, est le même pour tout le monde. Il te reste combien, par pizza ?</p>`,
  },
  {
    category: "commande-en-ligne-et-livraison",
    slug: "livraison-en-propre-ou-par-plateforme",
    title: "Livraison en propre ou par plateforme : comment vous avez tranché",
    html: `<p>Livrer soi-même, c'est garder la marge, le client et la qualité du service ; c'est aussi un livreur à payer, un scooter à assurer, une zone à définir et les soirs où il pleut. Passer par une plateforme, c'est l'inverse point par point. Beaucoup font les deux. Ce fil est pour raconter comment vous avez tranché, et ce que ça donne.</p>
<p><strong>La livraison en propre</strong></p>
<ul>
<li><strong>Le livreur</strong> : salarié à temps partiel, extra, auto-entrepreneur (avec les précautions juridiques que ça demande), ou toi-même entre deux fournées.</li>
<li><strong>Le véhicule</strong> : scooter thermique ou électrique, vélo cargo, voiture ; l'assurance professionnelle qui va avec.</li>
<li><strong>La zone</strong> : jusqu'où on va, et à partir de quel montant de commande.</li>
<li><strong>Les frais de livraison</strong> facturés au client, ou pas.</li>
<li><strong>Le rythme</strong> : combien de livraisons par tournée, comment on groupe, ce qui se passe le samedi à 20 h 15 quand quatre commandes tombent en même temps.</li>
</ul>
<p><strong>La plateforme</strong></p>
<ul>
<li>Pas de livreur à gérer, une visibilité immédiate, des clients qu'on n'aurait pas eus.</li>
<li>Une commission, un client qui n'est pas le tien, et une qualité de livraison qu'on ne contrôle pas alors que l'avis, lui, porte ton nom.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton organisation actuelle, et celle que tu avais avant si tu as changé.</li>
<li>Ce que te coûte une livraison en propre, tout compris, en ordre de grandeur.</li>
<li>Combien de livraisons par soir il faut pour qu'un livreur salarié soit rentable, d'après toi.</li>
<li>Le rayon que tu couvres, et pourquoi pas plus loin.</li>
<li>Comment tu tiens la qualité de la pizza à l'arrivée : carton, sac isotherme, temps maximal.</li>
<li>Si tu as arrêté la livraison, ce que ça a changé.</li>
</ul>
<p>Tu livres comment, et qu'est-ce qui t'a fait choisir ?</p>`,
  },
  {
    category: "commande-en-ligne-et-livraison",
    slug: "le-telephone-qui-sonne-en-plein-service",
    title: "Le téléphone qui sonne en plein service : comment vous gérez ?",
    html: `<p>Il sonne toujours au mauvais moment : les mains dans la farine, trois pizzas au four, la file au comptoir. Répondre, c'est une commande de plus et un service qui ralentit ; ne pas répondre, c'est une commande qui part ailleurs. Chaque pizzeria a bricolé sa solution. Ce fil est pour les comparer.</p>
<p><strong>Ce qu'on voit sur le terrain</strong></p>
<ul>
<li><strong>Quelqu'un dédié</strong> au téléphone et au comptoir pendant le coup de feu, souvent un membre de la famille ou un extra du vendredi-samedi.</li>
<li><strong>Le casque</strong> ou l'oreillette, pour répondre sans lâcher la pelle.</li>
<li><strong>Le répondeur</strong> qui donne les horaires, l'adresse et renvoie vers la commande en ligne, plutôt que de laisser sonner.</li>
<li><strong>La commande en ligne</strong> poussée partout (carte, vitrine, fiche Google, réseaux) pour que le téléphone sonne moins.</li>
<li><strong>Un créneau</strong> : « on prend les commandes par téléphone jusqu'à 19 h 30, après c'est en ligne ou au comptoir ».</li>
<li><strong>La deuxième ligne</strong> ou le renvoi d'appel vers un portable quand la ligne est prise.</li>
<li>Certains ont abandonné les commandes par téléphone. Les clients ont râlé une semaine, puis se sont adaptés.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Combien d'appels tu reçois un samedi soir, en ordre de grandeur, et combien tu en rates.</li>
<li>Ta solution actuelle, et celle que tu as essayée avant.</li>
<li>Ce que le téléphone te coûte en pizzas ratées ou en service ralenti, d'après toi.</li>
<li>La part de tes commandes qui passent encore par le téléphone, et si elle baisse.</li>
<li>Comment tu prends la commande : sur un carnet, dans la caisse, sur un écran en cuisine.</li>
<li>Comment tu gères le client qui appelle pour demander si sa commande est prête.</li>
</ul>
<p>Le téléphone, c'est aussi la voix de la boutique : beaucoup de clients aiment appeler et parler à quelqu'un, et ce n'est pas rien. Comment tu tiens les deux, la voix et le four ?</p>`,
  },
  {
    category: "commande-en-ligne-et-livraison",
    slug: "site-internet-pizzeria-utile-ou-inutile",
    title: "Site internet de pizzeria : ce qu'il doit avoir, ce qui ne sert à rien",
    html: `<p>Un site de pizzeria, c'est souvent une page faite à l'ouverture et jamais rouverte depuis, avec des horaires d'avant les travaux et une carte d'il y a deux prix. Pourtant c'est là que tombe le client qui a cherché « pizzeria » dans sa rue à 19 h. Ce fil est pour lister ce qui compte vraiment, et ce qui fait joli sans rien apporter.</p>
<p><strong>Ce qui doit y être, d'après ce qu'on observe</strong></p>
<ul>
<li>Les <strong>horaires à jour</strong>, jour par jour, y compris les fermetures exceptionnelles. C'est la première chose cherchée.</li>
<li>La <strong>carte avec les prix</strong>, lisible sur un téléphone, pas une photo floue de la carte papier.</li>
<li>L'<strong>adresse</strong> avec un lien vers le plan, et le <strong>téléphone</strong> cliquable.</li>
<li>La <strong>commande en ligne</strong> ou au moins le retrait, si tu le proposes, accessible en un clic depuis la première page.</li>
<li>Des <strong>photos vraies</strong> de tes pizzas et de ta boutique. Une photo de banque d'images se repère tout de suite.</li>
<li>Une page qui <strong>charge vite</strong> sur mobile et un lien depuis la fiche Google.</li>
</ul>
<p><strong>Ce qui ne sert à rien, ou presque</strong></p>
<ul>
<li>La page « Notre histoire » en trois écrans, que personne ne lit avant de commander.</li>
<li>Le carrousel d'images qui défile, les animations, la musique.</li>
<li>La page « Actualités » avec un article de l'ouverture.</li>
<li>Le formulaire de contact, quand un téléphone et une adresse suffisent.</li>
<li>Le menu déroulant à six niveaux pour une carte de douze pizzas.</li>
</ul>
<p>Pour être clair sur d'où on parle : chez Forneria, on fait des sites et une commande en ligne sans commission pour les pizzerias. On lit ce fil pour savoir ce qui manque, y compris chez nous.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton site : fait par qui, avec quoi, à quel prix, et quand il a été mis à jour pour la dernière fois.</li>
<li>Ce que les clients y font vraiment, si tu regardes les statistiques.</li>
<li>La chose que tu as ajoutée et qui a changé quelque chose, et celle que tu as retirée sans que personne ne le remarque.</li>
<li>Si tu n'as pas de site : ce qui te retient, et ce que tu utilises à la place.</li>
</ul>
<p>Qu'est-ce qui manque à ton site aujourd'hui, et qu'est-ce que tu enlèverais ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Communication, réseaux & fidélisation
  // ---------------------------------------------------------------------------
  {
    category: "communication-et-clients",
    slug: "instagram-pizzeria-ce-qui-fait-venir",
    title: "Instagram pour une pizzeria : ce que vous postez, ce qui fait venir des clients",
    html: `<p>Une pizza, ça se photographie bien, et un four, ça se filme encore mieux. Instagram est le réseau le plus naturel pour une pizzeria, et pourtant beaucoup de comptes s'arrêtent après trois mois, faute de temps ou faute de voir ce que ça rapporte. Ce fil est pour comparer ce que vous postez, à quel rythme, et surtout ce qui a fait venir quelqu'un dans la boutique.</p>
<p><strong>Ce qu'on voit marcher, d'après ce qu'on entend</strong></p>
<ul>
<li>Le <strong>four en action</strong> : la flamme, la pizza qui gonfle, le geste de la pelle. Les vidéos courtes tournées au téléphone, sans montage, font souvent mieux que les photos léchées.</li>
<li>La <strong>pâte</strong> : le pétrin, le boulage, les bacs de pâtons. Les clients aiment voir que c'est fait ici.</li>
<li>Les <strong>gens</strong> : toi, l'équipe, un habitué qui accepte d'être pris en photo.</li>
<li>La <strong>pizza du moment</strong>, avec son nom et sa date de fin.</li>
<li>Les <strong>stories</strong> du jour : « on ouvre », « il reste des pâtons », « complet ce soir ». Moins travaillées, plus lues.</li>
<li>La <strong>localisation</strong> sur chaque publication et les hashtags de la ville, pour être trouvé par ceux qui sont à côté.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton rythme de publication, et qui s'en occupe.</li>
<li>La publication qui a le mieux marché, et si tu sais pourquoi.</li>
<li>Comment tu sais qu'un client vient d'Instagram : il te le dit, il montre la story, il commande la pizza du post.</li>
<li>Ce que tu as essayé et arrêté : les concours, les influenceurs locaux, la publicité payante.</li>
<li>Le temps que ça te prend par semaine, honnêtement.</li>
<li>Si tu n'y es pas : pourquoi, et est-ce que ça te manque.</li>
</ul>
<p>Un compte avec 400 abonnés du quartier qui viennent manger vaut plus qu'un compte avec 10 000 abonnés à l'autre bout du pays. Chez toi, qu'est-ce qui fait venir des clients ?</p>`,
  },
  {
    category: "communication-et-clients",
    slug: "avis-google-repondre-mauvais-obtenir-bons",
    title: "Avis Google : comment vous répondez aux mauvais, comment vous obtenez les bons",
    html: `<p>La fiche Google est souvent le premier contact entre un client et ta pizzeria, avant le site, avant la vitrine. La note, le nombre d'avis, et surtout la façon dont tu réponds : tout ça se lit en dix secondes à 19 h sur un téléphone. Ce fil est pour partager comment vous gérez les avis, les bons comme les mauvais.</p>
<p><strong>Répondre aux avis négatifs</strong></p>
<p>Ce qu'on entend le plus souvent de ceux qui s'en sortent bien :</p>
<ul>
<li>Répondre à tous, vite, et poliment, même quand l'avis est injuste. La réponse n'est pas pour celui qui l'a écrit, elle est pour les cent personnes qui la liront après.</li>
<li>Reconnaître ce qui est vrai, expliquer sans se justifier, proposer de revenir ou d'en parler.</li>
<li>Ne jamais répondre à chaud. Une réponse écrite à 23 h après le service se relit le lendemain matin.</li>
<li>Signaler à Google les avis manifestement faux ou hors sujet, sans en attendre trop.</li>
</ul>
<p><strong>Obtenir des avis positifs</strong></p>
<ul>
<li>Demander, simplement, au client content : au comptoir, sur le ticket, sur le carton, avec un QR code qui mène directement à la fiche.</li>
<li>Le bon moment : quand il dit merci, pas quand il attend sa commande depuis dix minutes.</li>
<li>Répondre aussi aux avis positifs, en quelques mots. Ça montre que quelqu'un lit.</li>
<li>Ne jamais acheter d'avis, ni en échanger contre une remise : c'est interdit, et ça se voit.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ta note et ton nombre d'avis, si tu veux les partager, et comment ils ont évolué.</li>
<li>Une réponse à un avis négatif dont tu es fier, ou que tu regrettes.</li>
<li>Ce qui a le mieux marché pour obtenir des avis, et à quel rythme ils arrivent.</li>
<li>Comment tu réagis à un avis qui parle d'un problème réel : ce que tu as changé dans la boutique.</li>
<li>Le faux avis, celui du concurrent ou de l'ex-salarié, et ce que tu as pu faire.</li>
</ul>
<p>Comment tu réponds, et comment tu obtiens les bons ?</p>`,
  },
  {
    category: "communication-et-clients",
    slug: "fideliser-sans-carte-de-fidelite",
    title: "Fidéliser sans carte de fidélité : vos trucs qui font revenir",
    html: `<p>La carte à tampons a fait son temps chez beaucoup, et pourtant les clients reviennent, parfois toutes les semaines depuis dix ans. Ce qui les fait revenir tient rarement à une remise : c'est le nom retenu, la pizza préparée « comme d'habitude », le geste du vendredi soir. Ce fil est pour lister ces gestes, les vôtres, ceux qui marchent sans programme ni application.</p>
<p><strong>Ce qu'on entend le plus</strong></p>
<ul>
<li><strong>Retenir</strong> le prénom, la commande habituelle, l'allergie du petit. Un « comme d'habitude ? » vaut toutes les cartes.</li>
<li><strong>Le petit plus</strong> qui n'est pas systématique : la part de dessert offerte, la boisson pour l'attente, la pizza enfant offerte le jour de son anniversaire.</li>
<li><strong>La pizza du mois</strong>, qui donne une raison de revenir voir.</li>
<li><strong>L'invitation</strong> : « on fait une soirée pour la nouvelle carte, passe ». Le client qui se sent chez lui revient.</li>
<li><strong>Le message</strong> quand on ferme pour les vacances et quand on rouvre, par SMS, sur les réseaux, sur la porte.</li>
<li><strong>La réparation</strong> : le client qui a eu un problème et qui a été bien traité revient plus sûrement que celui qui n'a jamais eu de problème.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton geste à toi, celui que les clients te rendent en revenant.</li>
<li>Si tu as eu une carte de fidélité et que tu l'as arrêtée : pourquoi, et ce que ça a changé.</li>
<li>Si tu en as une et qu'elle marche : comment, et à quel coût.</li>
<li>Comment tu mesures que quelqu'un revient : à la tête, à la caisse, au numéro de téléphone.</li>
<li>Ce que tu fais pour le client de plateforme, celui dont tu n'as ni le nom ni le numéro.</li>
</ul>
<p>Une chose qu'on entend dans beaucoup de boutiques qui tournent depuis longtemps : ce n'est pas la remise qui fidélise, c'est d'être reconnu. Est-ce que c'est ce que tu vis ? Et chez toi, qu'est-ce qui fait revenir ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Fournisseurs & bons plans
  // ---------------------------------------------------------------------------
  {
    category: "fournisseurs-et-bons-plans",
    slug: "fournisseurs-farine-tomate-mozzarella",
    title: "Vos fournisseurs de farine, tomate, mozzarella : qui livre bien, à quel prix",
    html: `<p>Trois produits font l'essentiel du coût matière et l'essentiel du goût : la farine, la tomate, la mozzarella. Qui les livre, à quel prix, avec quelle régularité, ça se sait dans chaque région et ça ne s'écrit nulle part. Ce fil est pour ça : les bonnes adresses, les prix constatés, et les mauvaises surprises.</p>
<p><strong>Ce qu'on aimerait lire, produit par produit</strong></p>
<ul>
<li><strong>Farine</strong> : le moulin ou le distributeur, la référence (avec le W et le T), le prix au sac ou au kilo, la régularité d'un lot à l'autre, le délai de livraison.</li>
<li><strong>Tomate</strong> : pelées, pulpe, concassée, la provenance, le format, le prix, et ce que tu en penses au goût.</li>
<li><strong>Mozzarella</strong> : fior di latte, bloc, cossettes, bufala ; la provenance, le prix au kilo, la tenue à la cuisson, la durée de conservation réelle.</li>
<li>Le <strong>reste</strong> qui pèse : huile, charcuterie, cartons, s'il y a une bonne adresse.</li>
</ul>
<p><strong>Ce qui fait un bon fournisseur, d'après ce qu'on entend</strong></p>
<ul>
<li>Il livre le jour dit, à l'heure dite, et prévient quand ce n'est pas possible.</li>
<li>Il ne change pas de référence sans le dire.</li>
<li>Il a un interlocuteur qui répond au téléphone.</li>
<li>Son prix bouge, mais il explique pourquoi.</li>
<li>Il accepte une petite commande sans faire la tête.</li>
</ul>
<p><strong>Les règles de ce fil</strong></p>
<p>On parle en tant que client. Un fournisseur peut se présenter en une ligne et répondre à une question qui lui est adressée ; il ne peut pas vanter sa gamme ni contacter les membres en privé, c'est la règle du forum et elle est appliquée. Un retour négatif sur un fournisseur est accepté s'il est factuel et poli : « livraisons en retard trois fois en janvier » oui, « des escrocs » non. Et les prix qu'on donne sont ceux qu'on paie, avec la date et la région, parce qu'ils changent.</p>
<p>Alors, qui te livre bien, et à quel prix ?</p>`,
  },
  {
    category: "fournisseurs-et-bons-plans",
    slug: "acheter-en-direct-ou-chez-le-grossiste",
    title: "Acheter en direct ou chez le grossiste : votre organisation",
    html: `<p>Il y a le grossiste où on va soi-même le mardi matin, le distributeur spécialisé qui livre le jeudi, le moulin en direct, le producteur du marché pour les légumes, et le supermarché du coin pour ce qui manque le samedi à 18 h. Chaque pizzeria a construit son mélange. Ce fil est pour comparer les organisations, avec ce qu'elles coûtent en argent et en temps.</p>
<p><strong>Les circuits qu'on voit</strong></p>
<ul>
<li><strong>Le grossiste en libre-service</strong> : on choisit, on voit, on paie, on charge. Souple, mais ça prend une demi-journée et un véhicule.</li>
<li><strong>Le distributeur livré</strong>, généraliste ou spécialisé en produits italiens : une commande, une livraison, un franco à atteindre.</li>
<li><strong>Le direct producteur</strong> : le moulin, le maraîcher, le fromager, le charcutier. Des produits qui font la différence, une logistique à organiser soi-même.</li>
<li><strong>Le groupement</strong> entre pizzerias voisines, pour atteindre des volumes et négocier. Rare, mais ceux qui le font en parlent avec enthousiasme.</li>
</ul>
<p><strong>Ce qui fait pencher</strong></p>
<ul>
<li>Le prix, évidemment, mais aussi le temps passé et le véhicule.</li>
<li>La régularité du produit et la sécurité d'approvisionnement.</li>
<li>Le minimum de commande, et ce qu'on fait quand on est en dessous.</li>
<li>Le stock qu'on peut tenir dans un petit local.</li>
<li>La relation : au bout de deux ans, un bon fournisseur t'appelle avant une hausse.</li>
</ul>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>Ton organisation : combien de fournisseurs, lesquels livrent, où tu vas toi-même, à quel rythme.</li>
<li>Ce que tu achètes en direct et pourquoi ces produits-là.</li>
<li>Le temps que les achats te prennent par semaine.</li>
<li>Ce que tu as changé dans ton circuit et ce que ça a donné sur le coût matière.</li>
<li>Le produit pour lequel tu n'as jamais trouvé mieux que le supermarché.</li>
</ul>
<p>Comment tu achètes, et qu'est-ce que tu changerais si tu avais une demi-journée de plus par semaine ?</p>`,
  },
  // ---------------------------------------------------------------------------
  // Petites annonces
  // ---------------------------------------------------------------------------
  {
    category: "petites-annonces",
    slug: "comment-poster-une-annonce",
    title: "Comment poster une annonce (matériel, fonds de commerce, recherche de poste)",
    pinned: true,
    html: `<p>Cette rubrique sert aux annonces entre professionnels : un four ou un pétrin à vendre, une pizzeria à céder, un pizzaiolo qui cherche une place. Pas d'intermédiaire, pas de frais, pas de commission. Pour que ça marche, une annonce doit dire ce qu'il faut pour que la personne en face décide de te contacter, ou pas. Voici le format attendu.</p>
<p><strong>Pour du matériel</strong></p>
<ul>
<li><strong>Le titre</strong> : ce que c'est, la marque et le modèle, la ville. « Four électrique deux chambres, marque X modèle Y, Nantes », pas « four à vendre ».</li>
<li><strong>Une photo</strong> au moins, prise par toi, de l'objet réel. Une annonce sans photo est déplacée en attente jusqu'à ce qu'elle en ait une.</li>
<li><strong>L'état</strong> : l'année, le nombre d'années de service, ce qui a été changé, ce qui ne marche pas. Le défaut que tu tais se découvre à la livraison et se règle mal.</li>
<li><strong>Le prix</strong>, ferme ou à débattre, mais un prix. « Faire offre » fait fuir.</li>
<li><strong>La localisation</strong>, et si tu peux livrer ou si l'acheteur vient chercher.</li>
</ul>
<p><strong>Pour un fonds de commerce</strong></p>
<ul>
<li>La ville, le type (salle, emporter, camion), la surface, le loyer et la durée du bail restante.</li>
<li>Le chiffre d'affaires, en fourchette au minimum, et le prix demandé.</li>
<li>Le matériel inclus, avec son âge.</li>
<li>La raison de la vente, dite simplement.</li>
</ul>
<p><strong>Pour une recherche de poste</strong></p>
<ul>
<li>Ton expérience : combien d'années, quel type de four, quel volume, quel style de pizza.</li>
<li>La zone géographique et le type de poste (temps plein, extra, saison).</li>
<li>Ta disponibilité.</li>
</ul>
<p><strong>Le contact</strong></p>
<p>Le contact passe par le forum : le bouton « Contacter » sur ton annonce ouvre une conversation privée. Ne mets ni ton numéro ni ton email en clair dans l'annonce, tu recevrais des appels de démarcheurs pendant des mois. Quand l'affaire est faite, édite l'annonce pour la marquer vendue, ou dis-le nous.</p>
<p><strong>Pour recruter</strong></p>
<p>Une offre d'emploi ne se poste pas ici mais dans la section <a href="/forum/emploi">Emploi</a>, qui a son formulaire : elle y est vue par ceux qui cherchent, les candidatures y arrivent proprement, et les CV y sont effacés au bout de 90 jours. Une offre postée ici est déplacée.</p>
<p><strong>Ce qui est refusé</strong></p>
<p>Les annonces de professionnels de la vente de matériel ou de fonds (revendeurs, agences), les annonces sans prix ni photo après rappel, les doublons, et tout ce qui n'est pas lié au métier. En cas de doute, demande dans <a href="/forum/la-pause">La pause</a>.</p>`,
  },
  // ---------------------------------------------------------------------------
  // La pause
  // ---------------------------------------------------------------------------
  {
    category: "la-pause",
    slug: "fin-de-service-le-fil-ou-on-souffle",
    title: "Fin de service : le fil où on souffle",
    html: `<p>Il est 22 h 30, ou minuit, le four refroidit, le sol est lavé ou pas encore, et il reste ce moment où on s'assoit enfin. Ce fil est pour ça. Pas de question technique, pas de chiffres, pas de réglementation : juste le service qui vient de se finir, et ce qu'on a envie d'en dire.</p>
<p>Le samedi où tout a marché comme sur des roulettes. Celui où le four a fait des siennes à 20 h. Le client qui a dit merci d'une façon qui a fait la soirée. Le pâton de trop, ou le pâton qui a manqué. L'équipe qui a tenu. La fatigue, la vraie, celle qu'on ne raconte pas à la maison parce qu'on n'a plus les mots.</p>
<p>Ce fil est fait pour être long, sans structure, et pour que chacun y passe quand il en a besoin. Il n'y a pas de sujet à respecter, pas de réponse attendue. On peut y écrire trois mots ou trois paragraphes.</p>
<p><strong>Quelques règles de comptoir, quand même</strong></p>
<ul>
<li>Ce qui se dit ici reste entre nous, mais le forum est public : pas de nom de client, pas de nom de salarié, pas de nom de concurrent.</li>
<li>On peut râler, on peut se plaindre, on peut être fatigué. On ne s'en prend pas aux autres membres, et on ne s'en prend pas à sa clientèle : celui qui te fait vivre le mérite, même à 22 h 30.</li>
<li>Si quelqu'un a l'air d'aller vraiment mal, on lui répond, et on lui répond gentiment. Le métier est dur et on le sait tous.</li>
</ul>
<p>Pour commencer, une question simple : ce soir, combien de pizzas, et comment ça s'est passé ?</p>`,
  },
  {
    category: "la-pause",
    slug: "votre-meilleure-anecdote-client",
    title: "Votre meilleure anecdote client",
    html: `<p>Tout pizzaiolo a une histoire qu'il raconte quand on lui demande son métier. Le client qui a commandé une pizza sans pâte, sans faire de blague. Celui qui est venu tous les vendredis pendant douze ans et qui a présenté sa fille le jour où elle a eu l'âge de commander seule. Celui qui a demandé une Hawaïenne sans ananas et l'a mangée en disant que c'était la meilleure. Ce fil est pour les rassembler.</p>
<p><strong>Ce qu'on aimerait lire</strong></p>
<ul>
<li>L'anecdote drôle, celle qu'on raconte au repas de famille.</li>
<li>L'anecdote touchante, celle qui rappelle pourquoi on fait ce métier.</li>
<li>La demande la plus étrange qu'on t'ait faite, et ce que tu as répondu.</li>
<li>Le client qui t'a appris quelque chose sur ta propre pizza.</li>
<li>La commande la plus grosse, la plus petite, la plus tardive, la plus loin.</li>
<li>Le compliment qui t'a fait la semaine.</li>
</ul>
<p><strong>Une seule règle</strong></p>
<p>On raconte avec tendresse. Le client de l'anecdote pourrait la lire un jour, et il doit pouvoir en rire avec nous, pas se sentir moqué. On change les prénoms, on ne donne aucun détail qui permette de reconnaître quelqu'un, et on garde en tête que la plupart de ces histoires sont drôles justement parce que les gens sont ce qu'ils sont, et que c'est eux qui font vivre la boutique.</p>
<p>Pour lancer : la nôtre, entendue dans une pizzeria de banlieue lyonnaise. Un client commande une Margherita par téléphone, arrive, la regarde, et demande très sérieusement s'il peut « avoir la même, mais avec les ingrédients ». Le pizzaiolo lui a expliqué la Margherita en trois phrases, avec le sourire. Le client la prend toutes les semaines depuis, et il la commande par son nom.</p>
<p>À toi : c'est quoi, ta meilleure anecdote client ?</p>`,
  },
];
