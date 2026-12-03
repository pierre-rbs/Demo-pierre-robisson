-- ----------------------------------------------------------------------------
-- Forneria — vitrine démo « La Planque » (Sainte-Maxime) : l’exemple de l’offre
-- SUR-MESURE (499 EUR HT), montré dans « Mes pages » et visitable sur
-- /la-planque.
--
-- Elle REMPLACE « Il Forno Nero », une pizzeria inventée. Un vrai
-- établissement porte mieux l’argument : le thème est dessiné d’après leurs
-- propres planches de carte — papier kraft, bois de western à l’encre,
-- bandeaux néon rose. Tout le contenu ci-dessous est public et vérifiable
-- (leur carte, leurs prix, leur adresse, leur titre de champion) : rien n’est
-- inventé, ni avis, ni note, ni récompense ajoutée.
--
-- Publiée mais NON INDEXABLE : is_demo la sort du sitemap plateforme et lui
-- pose un robots noindex (src/app/sitemap.ts, (storefront)/[slug]/layout.tsx).
-- Elle porte le nom d’un commerce réel qui n’a pas signé.
--
-- Toutes les apostrophes sont typographiques : une seule apostrophe ASCII
-- casserait ces littéraux (garde-fou dans le générateur).
-- ----------------------------------------------------------------------------

-- 1) Retrait d’Il Forno Nero — appliqué en local, jamais en prod : ce DELETE
--    remet les deux environnements dans le même état (menu_item et team_member
--    partent en cascade).
DELETE FROM pizzeria WHERE id = '00000000-0000-0000-0000-0000000000af';

-- 2) La vitrine.
INSERT INTO pizzeria (
  id, owner_id, slug, cuisine, name, tagline, intro, address, phone, email,
  schedule, modes, reservation, pages, brand_color, secondary_color, accent_color,
  hero_from, hero_mid, hero_to, roundness, site_theme, is_demo
)
VALUES (
  '00000000-0000-0000-0000-0000000000b0',
  NULL,
  'la-planque',
  'pizzeria',
  'La Planque',
  '1er Champion de France de pizza contemporaine 2026',
  'Ici, nous travaillons en direct avec les producteurs. Ici, nous ne cuisinons que des produits frais. Ici, nous aimons les choses bien faites — des pizzas napolitaines contemporaines, une pâte travaillée 48 h minimum.',
  '24 rue d’Alsace, 83120 Sainte-Maxime',
  '09 86 43 65 30',
  'laplanque.saintemaxime@gmail.com',
  '{"lun":{"closed":false,"slots":[["18:30","22:30"]]},"mar":{"closed":false,"slots":[["18:30","22:30"]]},"mer":{"closed":false,"slots":[["18:30","22:30"]]},"jeu":{"closed":false,"slots":[["18:30","22:30"]]},"ven":{"closed":false,"slots":[["18:30","22:30"]]},"sam":{"closed":false,"slots":[["18:30","22:30"]]},"dim":{"closed":false,"slots":[["18:30","22:30"]]}}'::jsonb,
  '{"emporter":true,"place":true,"livraison":false}'::jsonb,
  '{"enabled":true,"seats":40,"duration":90,"maxParty":8,"lead":60,"interval":30,"services":[{"name":"Soir","start":"18:30","end":"22:30"}]}'::jsonb,
  '{"global":{"footerText":"Le savoir-faire de la pizza est italien, les produits sont pour la plupart français."},"accueil":{"heroCta":"Pizza Social Club","menuEyebrow":"Pizza Social Club","menuTitle":"Notre carte"},"concept":{"enabled":true,"eyebrow":"Ici, on aime les choses bien faites","title":"La pizza napolitaine contemporaine","intro":"Nous travaillons en direct avec les producteurs, et nous ne cuisinons que des produits frais.","s1Eyebrow":"La pâte","s1Title":"48 heures, minimum","s1p1":"Nos pizzas sont faites avec les meilleures farines, que nous travaillons durant 48 heures minimum pour obtenir une pâte légère et aérée, par sa haute hydratation et sa pré-fermentation.","s1p2":"Le savoir-faire de la pizza est italien, les produits sont pour la plupart français, mais aussi italiens. Avec les meilleurs gages de qualité."},"equipe":{"enabled":true,"eyebrow":"Le champion","title":"Vous êtes ici chez le champion de France","intro":"Une fierté pour La Planque et pour Sainte-Maxime."}}'::jsonb,
  '#ff2e9a',
  '#c9932f',
  '#2a211a',
  '#5c3a1e',
  '#2a1a10',
  '#100a06',
  'net',
  '{"font":"caractere","sections":{"topbar":"centree","hero":"plein-ecran","menu":"liste","footer":"minimal"},"tokens":{"--cream-100":"#c9a578","--cream-50":"#f6e8cf","--cream-200":"#b8946a","--surface-card":"rgba(255,255,255,0.22)","--card-bg":"rgba(255,255,255,0.22)","--card-border":"1px solid rgba(42,33,26,0.45)","--card-radius":"4px","--card-shadow":"none","--card-shadow-hover":"0 0 0 2px #ff2e9a","--card-image-fallback":"radial-gradient(circle at 38% 32%, #ff2e9a 0%, #5c3a1e 55%, #100a06 100%)","--ink-900":"#1c1712","--ink-800":"#2a211a","--ink-700":"#3e3126","--text-strong":"#1c1712","--text-body":"#2a211a","--text-muted":"#c4176e","--text-subtle":"#7a6550","--text-link":"#c4176e","--border-hair":"rgba(42,33,26,0.28)","--border-strong":"rgba(42,33,26,0.55)","--page-max":"1140px","--menu-pad-t":"74px","--page-pad-b":"92px","--eyebrow-color":"#ff2e9a","--eyebrow-size":"20px","--eyebrow-tracking":"0.2em","--hero-eyebrow-color":"#ff2e9a","--hero-title-case":"none","--hero-title-weight":"400","--hero-title-size":"clamp(52px, 7.6vw, 108px)","--hero-title-color":"#f6e8cf","--hero-text-color":"rgba(246,232,207,0.92)","--hero-shape":"radial-gradient(circle at 70% 25%, #5c3a1e 0%, #2a1a10 45%, #100a06 100%)","--hero-veil-flat":"linear-gradient(to top, rgba(16,10,6,0.78) 0%, rgba(16,10,6,0.2) 55%, transparent 100%)","--hero-veil-photo":"linear-gradient(to top, rgba(16,10,6,0.9) 0%, rgba(16,10,6,0.55) 55%, rgba(16,10,6,0.35) 100%)","--pageheader-shape":"radial-gradient(circle at 70% 20%, #5c3a1e 0%, #2a1a10 48%, #100a06 100%)","--section-title-case":"none","--section-title-size":"clamp(40px, 4.6vw, 62px)","--group-title-size":"30px","--topbar-bg":"rgba(201,165,120,0.93)","--topbar-blur":"blur(8px)","--topbar-border":"2px solid #2a211a","--topbar-name-case":"none","--topbar-name-size":"30px","--footer-bg":"#17120e","--footer-color":"#f6e8cf","--footer-text-color":"#b9a894","--footer-title-color":"#ff2e9a","--footer-rule":"1px solid rgba(246,232,207,0.16)","--menu-item-size":"26px"},"css":"/* Papier kraft — le fond de page est un style inline, d’où le !important. */\n& { background-image: radial-gradient(ellipse at 18% 10%, rgba(255,243,216,0.55), transparent 55%), radial-gradient(ellipse at 84% 76%, rgba(118,82,46,0.34), transparent 60%), radial-gradient(circle at 52% 42%, rgba(158,108,58,0.16), transparent 66%), repeating-linear-gradient(103deg, rgba(120,84,48,0.055) 0 2px, transparent 2px 5px), repeating-linear-gradient(17deg, rgba(255,235,200,0.05) 0 3px, transparent 3px 7px) !important; background-attachment: fixed !important; }\n/* Le nom de la maison en bois de western (Rye chargée dans app/layout.tsx). */\nh1 { font-family: var(--font-rye), Georgia, serif !important; letter-spacing: 0.005em !important; }\n/* Titres de groupe en néon rose, comme les bandeaux de leurs planches. */\nmain > section > h3 { color: #ff2e9a !important; text-shadow: 0 0 1px rgba(255,255,255,0.9), 0 0 7px rgba(255,46,154,0.85), 0 0 16px rgba(255,46,154,0.45) !important; }"}'::jsonb,
  true
)
ON CONFLICT (id) DO NOTHING;

-- 3) Leur carte : Pizza Social Club, Let’s get the party started, Highway to
--    Beer et les softs de l’Apéro Jacky.
INSERT INTO menu_item (pizzeria_id, name, type, ingredients, price, badges, position, dispo) VALUES
('00000000-0000-0000-0000-0000000000b0','Petite Marie(nara)','pizza','Tomates San Marzano DOP, ail frais, origan, basilic frais.',10,'[]',1,true),
('00000000-0000-0000-0000-0000000000b0','Marguerite est belle','pizza','Tomates San Marzano DOP, basilic frais, mozzarella fior di latte, parmigiano reggiano AOP, huile d’olive.',13,'[]',2,true),
('00000000-0000-0000-0000-0000000000b0','Dancing Queen','pizza','Tomates San Marzano DOP, mozzarella fior di latte, jambon blanc, champignons frais.',15,'[]',3,true),
('00000000-0000-0000-0000-0000000000b0','Anchoisocial','pizza','Tomates San Marzano DOP, mozzarella fior di latte, anchois, olives noires de Nyons BIO AOP, origan, basilic frais.',16,'[]',4,true),
('00000000-0000-0000-0000-0000000000b0','Red Hot Chili Peppers','pizza','Tomates San Marzano DOP, mozzarella fior di latte, spianata piccante (charcuterie piquante italienne), oignons caramélisés, poivre frais.',17,'[{"label":"Piquant","tone":"tomato"}]',5,true),
('00000000-0000-0000-0000-0000000000b0','Speck is on fire','pizza','Speck, mozzarella fior di latte, provola fumée, oignons caramélisés, moutarde d’abricot.',17,'[]',6,true),
('00000000-0000-0000-0000-0000000000b0','I’m in love with the Tonno','pizza','Mozzarella fior di latte, parmigiano reggiano AOP, thon blanc germon, stracciatella, tomates cerises, basilic frais, poivre frais.',18,'[]',7,true),
('00000000-0000-0000-0000-0000000000b0','Vegedream','pizza','Pesto de courgettes fait maison, provola fumée, courgettes rôties, tomates cerises, burrata DOP, basilic frais, noix de cajou.',19,'[{"label":"Végé","tone":"basil"}]',8,true),
('00000000-0000-0000-0000-0000000000b0','Focaccia','entree','Pâte à pizza coupée, origan, huile d’olive, fleur de sel.',6,'[]',9,true),
('00000000-0000-0000-0000-0000000000b0','Focaccia truffe','entree','Focaccia cuite avec la crème de truffe et copeaux de truffe fraîche de saison.',11,'[]',10,true),
('00000000-0000-0000-0000-0000000000b0','Burrata Love','entree','Une belle burrata crémeuse de 125 g et un déluge de tomates cerises.',12,'[]',11,true),
('00000000-0000-0000-0000-0000000000b0','Burrata pistache','entree','Une belle burrata crémeuse de 125 g, un déluge de tomates cerises, du pesto de pistache maison et des pistaches concassées.',15,'[]',12,true),
('00000000-0000-0000-0000-0000000000b0','Burrata truffe','entree','Une belle burrata crémeuse à la truffe de 125 g, un déluge de tomates cerises et des copeaux de truffe fraîche de saison.',19,'[]',13,true),
('00000000-0000-0000-0000-0000000000b0','Stracciatella à la truffe','entree','De la stracciatella truffée crémeuse (cœur de la burrata) et des copeaux de truffe, accompagnée de focaccia.',20,'[]',14,true),
('00000000-0000-0000-0000-0000000000b0','La Planche','entree','Assortiment de charcuterie et de fromage coupé finement par nos soins, focaccia.',25,'[{"label":"Idéal pour 2","tone":"amber"}]',15,true),
('00000000-0000-0000-0000-0000000000b0','La Planque 4 %','boisson','Bière du Golfe (Sainte-Maxime) — blonde filtrée, goût de citron. 33 cl.',8,'[{"label":"Bio","tone":"basil"}]',16,true),
('00000000-0000-0000-0000-0000000000b0','Psychotrop’ 9 %','boisson','Bière du Golfe (Sainte-Maxime) — triple hallucinante, puissante et triplement musclée. 33 cl.',8,'[{"label":"Bio","tone":"basil"}]',17,true),
('00000000-0000-0000-0000-0000000000b0','Egerie 5 %','boisson','Bière du Golfe (Sainte-Maxime) — couleur miel et sable, fraîcheur et style envoûtant. 33 cl.',8,'[{"label":"Bio","tone":"basil"}]',18,true),
('00000000-0000-0000-0000-0000000000b0','La Barrac 7 %','boisson','Bière de la Rade (Toulon) — quatre variétés de houblons, arômes de litchi, mangue et agrumes. 33 cl.',8,'[]',19,true),
('00000000-0000-0000-0000-0000000000b0','Nonne New England 5,4 %','boisson','Brasseurs Savoyards (Haute-Savoie) — robe trouble, aspect laiteux amené par les flocons d’avoine. 33 cl.',8,'[{"label":"Bio","tone":"basil"}]',20,true),
('00000000-0000-0000-0000-0000000000b0','La Josette 6,5 %','boisson','Bière Dracénoise (Draguignan) — robe ambrée, une agréable douceur en bouche. 33 cl.',8,'[]',21,true),
('00000000-0000-0000-0000-0000000000b0','Eau minérale','boisson','Plate ou gazeuse. 1 L.',7,'[]',22,true),
('00000000-0000-0000-0000-0000000000b0','Sirop','boisson','Grenadine, fraise, menthe, citron, pêche. 33 cl.',3,'[]',23,true),
('00000000-0000-0000-0000-0000000000b0','Jus de fruits','boisson','Orange, ananas, passion, pomme. 33 cl.',4,'[]',24,true),
('00000000-0000-0000-0000-0000000000b0','Sodas','boisson','Perrier, Coca, Coca Zero, Ice Tea, Schweppes Tonic, Orangina. 33 cl.',5,'[]',25,true),
('00000000-0000-0000-0000-0000000000b0','Limonade artisanale','boisson','33 cl.',6,'[]',26,true),
('00000000-0000-0000-0000-0000000000b0','Ginger beer','boisson','33 cl.',6,'[]',27,true);

INSERT INTO team_member (pizzeria_id, name, role, bio, position) VALUES
('00000000-0000-0000-0000-0000000000b0','Axel Pau-Cros','Pizzaiolo · Champion de France 2026','1er Champion de France de pizza contemporaine. Un trophée qui est le résultat de passion, de travail et d’amour du produit, porté là où tout a commencé : à Sainte-Maxime.',1);

-- 4) La carte prospect, rattachée à la vitrine : la démo entre directement au
--    stade « démo créée » du kanban.
INSERT INTO public.prospect (name, city, address, phone, email, stage, pizzeria_id, notes)
VALUES (
  'La Planque',
  'Sainte-Maxime',
  '24 rue d’Alsace, 83120 Sainte-Maxime',
  '09 86 43 65 30',
  'laplanque.saintemaxime@gmail.com',
  'demo_creee',
  '00000000-0000-0000-0000-0000000000b0',
  'Champion de France de pizza contemporaine 2026 (Axel Pau-Cros). Vitrine sur-mesure dessinée d’après leurs planches de carte : kraft, western, néon rose. Sert aussi d’exemple du sur-mesure dans « Mes pages ».'
)
ON CONFLICT DO NOTHING;
