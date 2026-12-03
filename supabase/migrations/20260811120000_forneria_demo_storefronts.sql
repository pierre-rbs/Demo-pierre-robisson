-- ----------------------------------------------------------------------------
-- Seed — vitrines démo des 4 verticales non-pizza (sans propriétaire, publiées)
-- Smash Club (burger) · La Taquería (tacos) · Bao & Wok (asiatique) · Racines (sain)
-- Contenus générés depuis CUISINE_CONTENT / CUISINE_META (src/lib/forneria/) :
-- mêmes menus et équipes que ceux seedés à la création d'un resto de la cuisine.
-- Les landings /burger /tacos /asiatique /healthy pointent leur CTA « Voir une
-- démo » vers ces slugs. Ids déterministes dans la lignée de bella-napoli (…aa).
-- NB : si un tenant occupe déjà un de ces slugs, l'insert échoue volontairement
-- (contrainte d'unicité) plutôt que de squatter en silence.
-- ----------------------------------------------------------------------------

-- Démo Smash Club (burger)
-- Démo Smash Club (burger)
INSERT INTO pizzeria (id, owner_id, slug, cuisine, name, tagline, intro, address, phone, email, schedule, pages)
VALUES (
  '00000000-0000-0000-0000-0000000000ab',
  NULL,
  'smash-club',
  'burger',
  'Smash Club',
  'Smash burgers · viande du boucher',
  'Bœuf haché du jour, pain brioché toasté au beurre, sauce maison. On smashe à la commande — croustillant dehors, juteux dedans.',
  '8 quai de la Fosse, Nantes',
  '02 40 00 00 00',
  'salut@smash-club.fr',
  '{"lun":{"closed":true,"slots":[]},"mar":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"mer":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"jeu":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"ven":{"closed":false,"slots":[["11:30","14:00"],["18:30","23:00"]]},"sam":{"closed":false,"slots":[["18:30","23:00"]]},"dim":{"closed":false,"slots":[["18:30","22:30"]]}}'::jsonb,
  '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_item (pizzeria_id, name, type, ingredients, price, was, badges, position, dispo) VALUES
('00000000-0000-0000-0000-0000000000ab','Classic Smash','pizza','Double steak smashé, cheddar affiné, oignons, pickles, sauce club',12.5,NULL,'[{"label":"Best-seller","tone":"amber"}]',1,true),
('00000000-0000-0000-0000-0000000000ab','Double Cheese','pizza','Deux steaks, double cheddar, oignons fondus, ketchup maison',14,NULL,'[]',2,true),
('00000000-0000-0000-0000-0000000000ab','Bacon Stack','pizza','Steak, bacon fumé croustillant, cheddar, sauce barbecue',14.5,NULL,'[]',3,true),
('00000000-0000-0000-0000-0000000000ab','Chili Smash','pizza','Steak, jalapeños, cheddar, oignons frits, sauce piquante',14,NULL,'[{"label":"Piquant","tone":"tomato"}]',4,true),
('00000000-0000-0000-0000-0000000000ab','Truffe & Comté','pizza','Steak, comté 18 mois, champignons poêlés, mayo truffe',17,19,'[{"label":"Signature","tone":"amber"}]',5,true),
('00000000-0000-0000-0000-0000000000ab','Bleu & Miel','pizza','Steak, bleu d''Auvergne, noix, miel de châtaignier, roquette',16,NULL,'[{"label":"Nouveau","tone":"tomato"}]',6,true),
('00000000-0000-0000-0000-0000000000ab','Crispy Chicken','pizza','Poulet fermier pané, coleslaw, cheddar, sauce ranch',13.5,NULL,'[]',7,true),
('00000000-0000-0000-0000-0000000000ab','Garden Smash','pizza','Galette pois chiches & betterave, chèvre, roquette, sauce herbes',13,NULL,'[{"label":"Végé","tone":"basil"}]',8,true),
('00000000-0000-0000-0000-0000000000ab','Frites fraîches','side','Pommes de terre de Corrèze, double cuisson, fleur de sel',4.5,NULL,'[{"label":"Maison","tone":"amber"}]',9,true),
('00000000-0000-0000-0000-0000000000ab','Onion rings','side','Oignons doux panés, sauce ranch',5.5,NULL,'[]',10,true),
('00000000-0000-0000-0000-0000000000ab','Wings marinées','entree','Six ailes, marinade paprika fumé, sauce bleue',7.5,NULL,'[{"label":"À partager","tone":"amber"}]',11,true),
('00000000-0000-0000-0000-0000000000ab','Cookie tiède','dessert','Chocolat noir & noix de pécan, sorti du four',4,NULL,'[{"label":"Maison","tone":"amber"}]',12,true),
('00000000-0000-0000-0000-0000000000ab','Brownie fondant','dessert','Chocolat 70%, cœur coulant, glace vanille',6,NULL,'[]',13,true),
('00000000-0000-0000-0000-0000000000ab','Milkshake','dessert','Glace artisanale vanille ou chocolat · 40cl',6.5,NULL,'[]',14,true),
('00000000-0000-0000-0000-0000000000ab','Limonade artisanale','boisson','Citron & gingembre · 33cl',4,NULL,'[]',15,true),
('00000000-0000-0000-0000-0000000000ab','Cola bio','boisson','Breuvage français · 33cl',3.5,NULL,'[]',16,true),
('00000000-0000-0000-0000-0000000000ab','Bière blonde','boisson','Brasserie locale · 33cl',5.5,NULL,'[]',17,true),
('00000000-0000-0000-0000-0000000000ab','Eau pétillante','boisson','Source française · 50cl',3,NULL,'[]',18,true);

INSERT INTO team_member (pizzeria_id, name, role, bio, position) VALUES
('00000000-0000-0000-0000-0000000000ab','Nico Perrin','Chef & fondateur','Ancien boucher, Nico choisit les pièces et règle le hachage chaque matin. Rien ne part sans son œil.',1),
('00000000-0000-0000-0000-0000000000ab','Sarah Diallo','À la plancha','Trois secondes de smash, un tour de spatule : Sarah donne cette croûte caramélisée qu''on vient chercher.',2),
('00000000-0000-0000-0000-0000000000ab','Yanis Court','Sauces & sides','Toutes les sauces sont de lui. Il change la recette du mois quand ça l''amuse — et ça marche à chaque fois.',3),
('00000000-0000-0000-0000-0000000000ab','Lou Ferrand','Au comptoir','Elle connaît ton prénom et ta commande. Le service va vite, mais jamais à la va-vite.',4);

-- Démo La Taquería (tacos)
INSERT INTO pizzeria (id, owner_id, slug, cuisine, name, tagline, intro, address, phone, email, schedule, pages)
VALUES (
  '00000000-0000-0000-0000-0000000000ac',
  NULL,
  'la-taqueria',
  'tacos',
  'La Taquería',
  'Tortillas de maïs · plancha',
  'Tortillas pressées le matin, viandes marinées la veille, salsas préparées du jour. Tu commandes, on fait chanter la plancha.',
  '23 cours Julien, Marseille',
  '04 91 00 00 00',
  'hola@la-taqueria.fr',
  '{"lun":{"closed":true,"slots":[]},"mar":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"mer":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"jeu":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"ven":{"closed":false,"slots":[["11:30","14:00"],["18:30","23:00"]]},"sam":{"closed":false,"slots":[["18:30","23:00"]]},"dim":{"closed":false,"slots":[["18:30","22:30"]]}}'::jsonb,
  '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_item (pizzeria_id, name, type, ingredients, price, was, badges, position, dispo) VALUES
('00000000-0000-0000-0000-0000000000ac','Al Pastor','pizza','Porc mariné achiote, ananas grillé, oignon rouge, coriandre',9.5,NULL,'[{"label":"Best-seller","tone":"amber"}]',1,true),
('00000000-0000-0000-0000-0000000000ac','Carnitas','pizza','Épaule de porc confite 6h, salsa verde, oignon, citron vert',9.5,NULL,'[]',2,true),
('00000000-0000-0000-0000-0000000000ac','Carne Asada','pizza','Bœuf grillé à la plancha, guacamole, salsa roja, coriandre',10.5,NULL,'[]',3,true),
('00000000-0000-0000-0000-0000000000ac','Pollo Adobo','pizza','Poulet mariné adobo, crème citronnée, chou rouge',9,NULL,'[]',4,true),
('00000000-0000-0000-0000-0000000000ac','Birria','pizza','Bœuf mijoté aux piments, fromage fondu, consommé à tremper',12.5,14,'[{"label":"Signature","tone":"amber"}]',5,true),
('00000000-0000-0000-0000-0000000000ac','Camarón','pizza','Crevettes grillées, chipotle, avocat, salsa mangue',12,NULL,'[{"label":"Nouveau","tone":"tomato"}]',6,true),
('00000000-0000-0000-0000-0000000000ac','Diablo','pizza','Bœuf, habanero, oignons brûlés, salsa macha',11,NULL,'[{"label":"Piquant","tone":"tomato"}]',7,true),
('00000000-0000-0000-0000-0000000000ac','Nopal & Haricots','pizza','Cactus grillé, haricots noirs, feta, salsa verde',9,NULL,'[{"label":"Végé","tone":"basil"}]',8,true),
('00000000-0000-0000-0000-0000000000ac','Guacamole & totopos','entree','Avocat écrasé minute, citron vert, chips de maïs maison',7,NULL,'[{"label":"À partager","tone":"amber"}]',9,true),
('00000000-0000-0000-0000-0000000000ac','Quesadilla','entree','Tortilla de blé, fromage fondu, champignons, épinards',7.5,NULL,'[]',10,true),
('00000000-0000-0000-0000-0000000000ac','Elote','side','Maïs grillé, crème, cotija, piment en poudre, citron vert',5.5,NULL,'[]',11,true),
('00000000-0000-0000-0000-0000000000ac','Churros','dessert','Frits minute, sucre cannelle, sauce chocolat',6,NULL,'[{"label":"Maison","tone":"amber"}]',12,true),
('00000000-0000-0000-0000-0000000000ac','Flan napolitano','dessert','Flan à la vanille, caramel coulant',5.5,NULL,'[]',13,true),
('00000000-0000-0000-0000-0000000000ac','Paleta','dessert','Glace bâtonnet fruits frais · mangue ou fraise',4,NULL,'[]',14,true),
('00000000-0000-0000-0000-0000000000ac','Horchata','boisson','Riz, cannelle, lait d''amande · 33cl',4.5,NULL,'[]',15,true),
('00000000-0000-0000-0000-0000000000ac','Agua de Jamaica','boisson','Infusion d''hibiscus glacée · 33cl',4,NULL,'[]',16,true),
('00000000-0000-0000-0000-0000000000ac','Michelada','boisson','Bière, citron vert, épices, bord salé · 33cl',6,NULL,'[]',17,true),
('00000000-0000-0000-0000-0000000000ac','Eau pétillante','boisson','Citron vert frais · 50cl',3,NULL,'[]',18,true);

INSERT INTO team_member (pizzeria_id, name, role, bio, position) VALUES
('00000000-0000-0000-0000-0000000000ac','Rosa Mendez','Cheffe & fondatrice','Née à Puebla, Rosa a ramené les recettes de sa grand-mère et la presse à tortillas qui va avec.',1),
('00000000-0000-0000-0000-0000000000ac','Diego Salas','À la plancha','Il retourne la viande sans jamais la regarder. Vingt ans de plancha, ça se voit au poignet.',2),
('00000000-0000-0000-0000-0000000000ac','Ana Ruiz','Salsas & marinades','Sept salsas au frais, une nouvelle chaque semaine. Demande-lui laquelle pique vraiment.',3),
('00000000-0000-0000-0000-0000000000ac','Tom Andrieu','En salle','Il traduit la carte, conseille l''accord, et resservira toujours des totopos.',4);

-- Démo Bao & Wok (asiatique)
INSERT INTO pizzeria (id, owner_id, slug, cuisine, name, tagline, intro, address, phone, email, schedule, pages)
VALUES (
  '00000000-0000-0000-0000-0000000000ad',
  NULL,
  'bao-wok',
  'asiatique',
  'Bao & Wok',
  'Wok minute · bao vapeur',
  'Wok à feu vif, bouillons mijotés douze heures, bao pliés à la main. Tout part chaud, tout part vite.',
  '5 rue de la Platière, Lyon',
  '04 78 00 00 00',
  'bonjour@bao-wok.fr',
  '{"lun":{"closed":true,"slots":[]},"mar":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"mer":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"jeu":{"closed":false,"slots":[["11:30","14:00"],["18:30","22:30"]]},"ven":{"closed":false,"slots":[["11:30","14:00"],["18:30","23:00"]]},"sam":{"closed":false,"slots":[["18:30","23:00"]]},"dim":{"closed":false,"slots":[["18:30","22:30"]]}}'::jsonb,
  '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_item (pizzeria_id, name, type, ingredients, price, was, badges, position, dispo) VALUES
('00000000-0000-0000-0000-0000000000ad','Pad Thaï poulet','pizza','Nouilles de riz, poulet, cacahuètes, tamarin, citron vert',13.5,NULL,'[{"label":"Best-seller","tone":"amber"}]',1,true),
('00000000-0000-0000-0000-0000000000ad','Bœuf sauté au wok','pizza','Bœuf, nouilles fraîches, pak choï, sauce soja & gingembre',14.5,NULL,'[]',2,true),
('00000000-0000-0000-0000-0000000000ad','Ramen shoyu','pizza','Bouillon 12h, porc braisé, œuf mollet, nori, ciboule',15,NULL,'[]',3,true),
('00000000-0000-0000-0000-0000000000ad','Riz sauté maison','pizza','Riz jasmin, œuf, crevettes, petits légumes, huile de sésame',12.5,NULL,'[]',4,true),
('00000000-0000-0000-0000-0000000000ad','Canard laqué','pizza','Canard laqué maison, crêpes fines, concombre, sauce hoisin',18.5,21,'[{"label":"Signature","tone":"amber"}]',5,true),
('00000000-0000-0000-0000-0000000000ad','Bibimbap','pizza','Riz, légumes marinés, bœuf, œuf, gochujang',15.5,NULL,'[{"label":"Nouveau","tone":"tomato"}]',6,true),
('00000000-0000-0000-0000-0000000000ad','Poulet Sichuan','pizza','Poulet croustillant, piments séchés, poivre de Sichuan',14.5,NULL,'[{"label":"Piquant","tone":"tomato"}]',7,true),
('00000000-0000-0000-0000-0000000000ad','Tofu croustillant','pizza','Tofu doré, brocolis, champignons noirs, sauce sésame',12.5,NULL,'[{"label":"Végé","tone":"basil"}]',8,true),
('00000000-0000-0000-0000-0000000000ad','Bao porc braisé','entree','Pain vapeur, porc braisé, cacahuètes, coriandre · 2 pièces',7.5,NULL,'[{"label":"Maison","tone":"amber"}]',9,true),
('00000000-0000-0000-0000-0000000000ad','Gyoza','entree','Raviolis grillés porc & chou, sauce ponzu · 5 pièces',7,NULL,'[]',10,true),
('00000000-0000-0000-0000-0000000000ad','Edamame','entree','Fèves de soja vapeur, sel de mer',5,NULL,'[]',11,true),
('00000000-0000-0000-0000-0000000000ad','Mochi glacés','dessert','Trois pièces · matcha, mangue, sésame noir',6,NULL,'[]',12,true),
('00000000-0000-0000-0000-0000000000ad','Pain perdu au lait de coco','dessert','Brioche caramélisée, coco, ananas rôti',6.5,NULL,'[{"label":"Maison","tone":"amber"}]',13,true),
('00000000-0000-0000-0000-0000000000ad','Litchis & gingembre','dessert','Litchis frais, sirop léger au gingembre',5,NULL,'[]',14,true),
('00000000-0000-0000-0000-0000000000ad','Thé vert glacé','boisson','Sencha infusé à froid · 33cl',4,NULL,'[]',15,true),
('00000000-0000-0000-0000-0000000000ad','Bubble tea','boisson','Thé noir, lait, perles de tapioca · 40cl',5.5,NULL,'[]',16,true),
('00000000-0000-0000-0000-0000000000ad','Bière asiatique','boisson','Blonde légère · 33cl',5,NULL,'[]',17,true),
('00000000-0000-0000-0000-0000000000ad','Eau pétillante','boisson','Yuzu frais · 50cl',3.5,NULL,'[]',18,true);

INSERT INTO team_member (pizzeria_id, name, role, bio, position) VALUES
('00000000-0000-0000-0000-0000000000ad','Mei Chen','Cheffe & fondatrice','Formée à Taipei, Mei tient le wok et le bouillon. Elle goûte tout, tout le temps.',1),
('00000000-0000-0000-0000-0000000000ad','Hoa Tran','Bouillons & braisés','Ses bouillons partent à 6h du matin et mijotent douze heures. C''est non négociable.',2),
('00000000-0000-0000-0000-0000000000ad','Kenji Sato','Au wok','Feu vif, geste sec : il sort un plat toutes les quatre-vingt-dix secondes sans jamais le brûler.',3),
('00000000-0000-0000-0000-0000000000ad','Lise Nguyen','En salle','Elle t''explique la carte, ajuste le piquant et sait ce que tu as pris la dernière fois.',4);

-- Démo Racines (sain)
INSERT INTO pizzeria (id, owner_id, slug, cuisine, name, tagline, intro, address, phone, email, schedule, pages)
VALUES (
  '00000000-0000-0000-0000-0000000000ae',
  NULL,
  'racines',
  'sain',
  'Racines',
  'Bowls de saison · fait maison',
  'Légumes du marché, céréales complètes, protéines bien choisies. Des assiettes qui tiennent au corps sans te plomber l''après-midi.',
  '12 rue Sainte-Catherine, Bordeaux',
  '05 56 00 00 00',
  'bonjour@racines-cantine.fr',
  '{"lun":{"closed":false,"slots":[["11:30","14:30"]]},"mar":{"closed":false,"slots":[["11:30","14:30"]]},"mer":{"closed":false,"slots":[["11:30","14:30"]]},"jeu":{"closed":false,"slots":[["11:30","14:30"]]},"ven":{"closed":false,"slots":[["11:30","14:30"]]},"sam":{"closed":false,"slots":[["11:30","14:30"]]},"dim":{"closed":true,"slots":[]}}'::jsonb,
  '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_item (pizzeria_id, name, type, ingredients, price, was, badges, position, dispo) VALUES
('00000000-0000-0000-0000-0000000000ae','Bowl saumon & avocat','pizza','Riz complet, saumon mariné, avocat, edamame, sésame, sauce yuzu',14.5,NULL,'[{"label":"Best-seller","tone":"amber"}]',1,true),
('00000000-0000-0000-0000-0000000000ae','Bowl poulet rôti','pizza','Quinoa, poulet fermier, patate douce, kale, sauce tahini',13.5,NULL,'[]',2,true),
('00000000-0000-0000-0000-0000000000ae','César revisitée','pizza','Sucrine, poulet grillé, parmesan, croûtons complets, sauce légère',13,NULL,'[]',3,true),
('00000000-0000-0000-0000-0000000000ae','Poke thon','pizza','Riz vinaigré, thon frais, mangue, concombre, oignon frit',15,NULL,'[]',4,true),
('00000000-0000-0000-0000-0000000000ae','Bowl Racines','pizza','Lentilles vertes, légumes rôtis du moment, œuf mollet, herbes fraîches',13.5,15,'[{"label":"Signature","tone":"amber"}]',5,true),
('00000000-0000-0000-0000-0000000000ae','Falafel & houmous','pizza','Falafels maison, houmous, boulgour, crudités, sauce citron-menthe',12.5,NULL,'[{"label":"Nouveau","tone":"tomato"}]',6,true),
('00000000-0000-0000-0000-0000000000ae','Buddha bowl','pizza','Quinoa, pois chiches rôtis, betterave, avocat, graines de courge',12.5,NULL,'[{"label":"Végan","tone":"basil"}]',7,true),
('00000000-0000-0000-0000-0000000000ae','Velouté du jour','pizza','Légumes de saison, huile de noisette, pain complet grillé',8.5,NULL,'[{"label":"Végan","tone":"basil"}]',8,true),
('00000000-0000-0000-0000-0000000000ae','Houmous & crudités','entree','Pois chiches, tahini, bâtonnets de légumes croquants',6,NULL,'[]',9,true),
('00000000-0000-0000-0000-0000000000ae','Petite salade verte','side','Jeunes pousses, graines torréfiées, vinaigrette maison',4.5,NULL,'[]',10,true),
('00000000-0000-0000-0000-0000000000ae','Pain au levain','side','Boulanger bio du quartier, beurre demi-sel',3,NULL,'[]',11,true),
('00000000-0000-0000-0000-0000000000ae','Pudding de chia','dessert','Lait de coco, fruits rouges, éclats d''amande',5.5,NULL,'[{"label":"Maison","tone":"amber"}]',12,true),
('00000000-0000-0000-0000-0000000000ae','Yaourt grec & granola','dessert','Granola maison, miel de montagne, fruits frais',5,NULL,'[]',13,true),
('00000000-0000-0000-0000-0000000000ae','Energy balls','dessert','Dattes, cacao, amandes · 3 pièces',4,NULL,'[]',14,true),
('00000000-0000-0000-0000-0000000000ae','Jus vert pressé','boisson','Pomme, épinard, concombre, citron · 25cl',5.5,NULL,'[]',15,true),
('00000000-0000-0000-0000-0000000000ae','Kombucha','boisson','Fermenté artisanal, gingembre · 33cl',4.5,NULL,'[]',16,true),
('00000000-0000-0000-0000-0000000000ae','Infusion glacée','boisson','Menthe & verveine, sans sucre · 33cl',3.5,NULL,'[]',17,true),
('00000000-0000-0000-0000-0000000000ae','Eau de source','boisson','Plate ou pétillante · 50cl',2.5,NULL,'[]',18,true);

INSERT INTO team_member (pizzeria_id, name, role, bio, position) VALUES
('00000000-0000-0000-0000-0000000000ae','Camille Astier','Cheffe & fondatrice','Elle dessine la carte au rythme du marché : la moitié des bowls change quatre fois par an.',1),
('00000000-0000-0000-0000-0000000000ae','Yohan Prat','En cuisine','Rôtis, marinades, sauces : il travaille les légumes comme d''autres travaillent la viande.',2),
('00000000-0000-0000-0000-0000000000ae','Nour Benkacem','Pâtisserie & granola','Ses douceurs sont peu sucrées et pourtant on en reprend. Le granola part avant midi.',3),
('00000000-0000-0000-0000-0000000000ae','Pauline Vidal','En salle','Elle connaît les allergies de chacun et t''oriente vers le bowl du jour sans jamais se tromper.',4);

