import "server-only";
/**
 * Forneria — contenu de seed par cuisine : menu de démo (18 articles, produit
 * principal en type technique 'pizza') et équipe (4 membres). Server-only :
 * consommé uniquement à la création d'un établissement (create-pizzeria.ts),
 * inutile d'alourdir le bundle client avec 4 cartes complètes.
 * Contenu porté du prototype design (concepts.js).
 */
import { DEFAULT_MENU, DEFAULT_TEAM } from "./defaults";
import type { Cuisine } from "./cuisines";
import type { MenuItem, TeamMember } from "./types";

type CuisineContent = {
  team: TeamMember[];
  menu: Omit<MenuItem, "pizzeria_id">[];
};

const burger: CuisineContent = {
  team: [
    { id: "nico", name: "Nico Perrin", role: "Chef & fondateur", bio: "Ancien boucher, Nico choisit les pièces et règle le hachage chaque matin. Rien ne part sans son œil." },
    { id: "sarah", name: "Sarah Diallo", role: "À la plancha", bio: "Trois secondes de smash, un tour de spatule : Sarah donne cette croûte caramélisée qu'on vient chercher." },
    { id: "yanis", name: "Yanis Court", role: "Sauces & sides", bio: "Toutes les sauces sont de lui. Il change la recette du mois quand ça l'amuse — et ça marche à chaque fois." },
    { id: "lou", name: "Lou Ferrand", role: "Au comptoir", bio: "Elle connaît ton prénom et ta commande. Le service va vite, mais jamais à la va-vite." },
  ],
  menu: [
    { id: "classic", type: "pizza", name: "Classic Smash", ingredients: "Double steak smashé, cheddar affiné, oignons, pickles, sauce club", price: 12.5, badges: [{ label: "Best-seller", tone: "amber" }], dispo: true },
    { id: "cheese", type: "pizza", name: "Double Cheese", ingredients: "Deux steaks, double cheddar, oignons fondus, ketchup maison", price: 14, badges: [], dispo: true },
    { id: "bacon", type: "pizza", name: "Bacon Stack", ingredients: "Steak, bacon fumé croustillant, cheddar, sauce barbecue", price: 14.5, badges: [], dispo: true },
    { id: "chili", type: "pizza", name: "Chili Smash", ingredients: "Steak, jalapeños, cheddar, oignons frits, sauce piquante", price: 14, badges: [{ label: "Piquant", tone: "tomato" }], dispo: true },
    { id: "truffe", type: "pizza", name: "Truffe & Comté", ingredients: "Steak, comté 18 mois, champignons poêlés, mayo truffe", price: 17, was: 19, badges: [{ label: "Signature", tone: "amber" }], dispo: true },
    { id: "bleu", type: "pizza", name: "Bleu & Miel", ingredients: "Steak, bleu d'Auvergne, noix, miel de châtaignier, roquette", price: 16, badges: [{ label: "Nouveau", tone: "tomato" }], dispo: true },
    { id: "chicken", type: "pizza", name: "Crispy Chicken", ingredients: "Poulet fermier pané, coleslaw, cheddar, sauce ranch", price: 13.5, badges: [], dispo: true },
    { id: "veggie", type: "pizza", name: "Garden Smash", ingredients: "Galette pois chiches & betterave, chèvre, roquette, sauce herbes", price: 13, badges: [{ label: "Végé", tone: "basil" }], dispo: true },
    { id: "frites", type: "side", name: "Frites fraîches", ingredients: "Pommes de terre de Corrèze, double cuisson, fleur de sel", price: 4.5, badges: [{ label: "Maison", tone: "amber" }], dispo: true },
    { id: "onion", type: "side", name: "Onion rings", ingredients: "Oignons doux panés, sauce ranch", price: 5.5, badges: [], dispo: true },
    { id: "wings", type: "entree", name: "Wings marinées", ingredients: "Six ailes, marinade paprika fumé, sauce bleue", price: 7.5, badges: [{ label: "À partager", tone: "amber" }], dispo: true },
    { id: "cookie", type: "dessert", name: "Cookie tiède", ingredients: "Chocolat noir & noix de pécan, sorti du four", price: 4, badges: [{ label: "Maison", tone: "amber" }], dispo: true },
    { id: "brownie", type: "dessert", name: "Brownie fondant", ingredients: "Chocolat 70%, cœur coulant, glace vanille", price: 6, badges: [], dispo: true },
    { id: "milkshake", type: "dessert", name: "Milkshake", ingredients: "Glace artisanale vanille ou chocolat · 40cl", price: 6.5, badges: [], dispo: true },
    { id: "limonade", type: "boisson", name: "Limonade artisanale", ingredients: "Citron & gingembre · 33cl", price: 4, badges: [], dispo: true },
    { id: "colabio", type: "boisson", name: "Cola bio", ingredients: "Breuvage français · 33cl", price: 3.5, badges: [], dispo: true },
    { id: "biere", type: "boisson", name: "Bière blonde", ingredients: "Brasserie locale · 33cl", price: 5.5, badges: [], dispo: true },
    { id: "eau", type: "boisson", name: "Eau pétillante", ingredients: "Source française · 50cl", price: 3, badges: [], dispo: true },
  ],
};

const tacos: CuisineContent = {
  team: [
    { id: "rosa", name: "Rosa Mendez", role: "Cheffe & fondatrice", bio: "Née à Puebla, Rosa a ramené les recettes de sa grand-mère et la presse à tortillas qui va avec." },
    { id: "diego", name: "Diego Salas", role: "À la plancha", bio: "Il retourne la viande sans jamais la regarder. Vingt ans de plancha, ça se voit au poignet." },
    { id: "ana", name: "Ana Ruiz", role: "Salsas & marinades", bio: "Sept salsas au frais, une nouvelle chaque semaine. Demande-lui laquelle pique vraiment." },
    { id: "tom", name: "Tom Andrieu", role: "En salle", bio: "Il traduit la carte, conseille l'accord, et resservira toujours des totopos." },
  ],
  menu: [
    { id: "pastor", type: "pizza", name: "Al Pastor", ingredients: "Porc mariné achiote, ananas grillé, oignon rouge, coriandre", price: 9.5, badges: [{ label: "Best-seller", tone: "amber" }], dispo: true },
    { id: "carnitas", type: "pizza", name: "Carnitas", ingredients: "Épaule de porc confite 6h, salsa verde, oignon, citron vert", price: 9.5, badges: [], dispo: true },
    { id: "asada", type: "pizza", name: "Carne Asada", ingredients: "Bœuf grillé à la plancha, guacamole, salsa roja, coriandre", price: 10.5, badges: [], dispo: true },
    { id: "pollo", type: "pizza", name: "Pollo Adobo", ingredients: "Poulet mariné adobo, crème citronnée, chou rouge", price: 9, badges: [], dispo: true },
    { id: "birria", type: "pizza", name: "Birria", ingredients: "Bœuf mijoté aux piments, fromage fondu, consommé à tremper", price: 12.5, was: 14, badges: [{ label: "Signature", tone: "amber" }], dispo: true },
    { id: "camaron", type: "pizza", name: "Camarón", ingredients: "Crevettes grillées, chipotle, avocat, salsa mangue", price: 12, badges: [{ label: "Nouveau", tone: "tomato" }], dispo: true },
    { id: "diablo", type: "pizza", name: "Diablo", ingredients: "Bœuf, habanero, oignons brûlés, salsa macha", price: 11, badges: [{ label: "Piquant", tone: "tomato" }], dispo: true },
    { id: "nopal", type: "pizza", name: "Nopal & Haricots", ingredients: "Cactus grillé, haricots noirs, feta, salsa verde", price: 9, badges: [{ label: "Végé", tone: "basil" }], dispo: true },
    { id: "guac", type: "entree", name: "Guacamole & totopos", ingredients: "Avocat écrasé minute, citron vert, chips de maïs maison", price: 7, badges: [{ label: "À partager", tone: "amber" }], dispo: true },
    { id: "quesadilla", type: "entree", name: "Quesadilla", ingredients: "Tortilla de blé, fromage fondu, champignons, épinards", price: 7.5, badges: [], dispo: true },
    { id: "elote", type: "side", name: "Elote", ingredients: "Maïs grillé, crème, cotija, piment en poudre, citron vert", price: 5.5, badges: [], dispo: true },
    { id: "churros", type: "dessert", name: "Churros", ingredients: "Frits minute, sucre cannelle, sauce chocolat", price: 6, badges: [{ label: "Maison", tone: "amber" }], dispo: true },
    { id: "flan", type: "dessert", name: "Flan napolitano", ingredients: "Flan à la vanille, caramel coulant", price: 5.5, badges: [], dispo: true },
    { id: "paleta", type: "dessert", name: "Paleta", ingredients: "Glace bâtonnet fruits frais · mangue ou fraise", price: 4, badges: [], dispo: true },
    { id: "horchata", type: "boisson", name: "Horchata", ingredients: "Riz, cannelle, lait d'amande · 33cl", price: 4.5, badges: [], dispo: true },
    { id: "jamaica", type: "boisson", name: "Agua de Jamaica", ingredients: "Infusion d'hibiscus glacée · 33cl", price: 4, badges: [], dispo: true },
    { id: "michelada", type: "boisson", name: "Michelada", ingredients: "Bière, citron vert, épices, bord salé · 33cl", price: 6, badges: [], dispo: true },
    { id: "eaugaz", type: "boisson", name: "Eau pétillante", ingredients: "Citron vert frais · 50cl", price: 3, badges: [], dispo: true },
  ],
};

const asiatique: CuisineContent = {
  team: [
    { id: "mei", name: "Mei Chen", role: "Cheffe & fondatrice", bio: "Formée à Taipei, Mei tient le wok et le bouillon. Elle goûte tout, tout le temps." },
    { id: "hoa", name: "Hoa Tran", role: "Bouillons & braisés", bio: "Ses bouillons partent à 6h du matin et mijotent douze heures. C'est non négociable." },
    { id: "kenji", name: "Kenji Sato", role: "Au wok", bio: "Feu vif, geste sec : il sort un plat toutes les quatre-vingt-dix secondes sans jamais le brûler." },
    { id: "lise", name: "Lise Nguyen", role: "En salle", bio: "Elle t'explique la carte, ajuste le piquant et sait ce que tu as pris la dernière fois." },
  ],
  menu: [
    { id: "pad", type: "pizza", name: "Pad Thaï poulet", ingredients: "Nouilles de riz, poulet, cacahuètes, tamarin, citron vert", price: 13.5, badges: [{ label: "Best-seller", tone: "amber" }], dispo: true },
    { id: "boeufwok", type: "pizza", name: "Bœuf sauté au wok", ingredients: "Bœuf, nouilles fraîches, pak choï, sauce soja & gingembre", price: 14.5, badges: [], dispo: true },
    { id: "ramen", type: "pizza", name: "Ramen shoyu", ingredients: "Bouillon 12h, porc braisé, œuf mollet, nori, ciboule", price: 15, badges: [], dispo: true },
    { id: "riz", type: "pizza", name: "Riz sauté maison", ingredients: "Riz jasmin, œuf, crevettes, petits légumes, huile de sésame", price: 12.5, badges: [], dispo: true },
    { id: "canard", type: "pizza", name: "Canard laqué", ingredients: "Canard laqué maison, crêpes fines, concombre, sauce hoisin", price: 18.5, was: 21, badges: [{ label: "Signature", tone: "amber" }], dispo: true },
    { id: "bibimbap", type: "pizza", name: "Bibimbap", ingredients: "Riz, légumes marinés, bœuf, œuf, gochujang", price: 15.5, badges: [{ label: "Nouveau", tone: "tomato" }], dispo: true },
    { id: "sichuan", type: "pizza", name: "Poulet Sichuan", ingredients: "Poulet croustillant, piments séchés, poivre de Sichuan", price: 14.5, badges: [{ label: "Piquant", tone: "tomato" }], dispo: true },
    { id: "tofu", type: "pizza", name: "Tofu croustillant", ingredients: "Tofu doré, brocolis, champignons noirs, sauce sésame", price: 12.5, badges: [{ label: "Végé", tone: "basil" }], dispo: true },
    { id: "bao", type: "entree", name: "Bao porc braisé", ingredients: "Pain vapeur, porc braisé, cacahuètes, coriandre · 2 pièces", price: 7.5, badges: [{ label: "Maison", tone: "amber" }], dispo: true },
    { id: "gyoza", type: "entree", name: "Gyoza", ingredients: "Raviolis grillés porc & chou, sauce ponzu · 5 pièces", price: 7, badges: [], dispo: true },
    { id: "edamame", type: "entree", name: "Edamame", ingredients: "Fèves de soja vapeur, sel de mer", price: 5, badges: [], dispo: true },
    { id: "mochi", type: "dessert", name: "Mochi glacés", ingredients: "Trois pièces · matcha, mangue, sésame noir", price: 6, badges: [], dispo: true },
    { id: "perdu", type: "dessert", name: "Pain perdu au lait de coco", ingredients: "Brioche caramélisée, coco, ananas rôti", price: 6.5, badges: [{ label: "Maison", tone: "amber" }], dispo: true },
    { id: "litchi", type: "dessert", name: "Litchis & gingembre", ingredients: "Litchis frais, sirop léger au gingembre", price: 5, badges: [], dispo: true },
    { id: "thevert", type: "boisson", name: "Thé vert glacé", ingredients: "Sencha infusé à froid · 33cl", price: 4, badges: [], dispo: true },
    { id: "bubble", type: "boisson", name: "Bubble tea", ingredients: "Thé noir, lait, perles de tapioca · 40cl", price: 5.5, badges: [], dispo: true },
    { id: "bieresa", type: "boisson", name: "Bière asiatique", ingredients: "Blonde légère · 33cl", price: 5, badges: [], dispo: true },
    { id: "eauasie", type: "boisson", name: "Eau pétillante", ingredients: "Yuzu frais · 50cl", price: 3.5, badges: [], dispo: true },
  ],
};

const sain: CuisineContent = {
  team: [
    { id: "camille", name: "Camille Astier", role: "Cheffe & fondatrice", bio: "Elle dessine la carte au rythme du marché : la moitié des bowls change quatre fois par an." },
    { id: "yohan", name: "Yohan Prat", role: "En cuisine", bio: "Rôtis, marinades, sauces : il travaille les légumes comme d'autres travaillent la viande." },
    { id: "nour", name: "Nour Benkacem", role: "Pâtisserie & granola", bio: "Ses douceurs sont peu sucrées et pourtant on en reprend. Le granola part avant midi." },
    { id: "pauline", name: "Pauline Vidal", role: "En salle", bio: "Elle connaît les allergies de chacun et t'oriente vers le bowl du jour sans jamais se tromper." },
  ],
  menu: [
    { id: "saumon", type: "pizza", name: "Bowl saumon & avocat", ingredients: "Riz complet, saumon mariné, avocat, edamame, sésame, sauce yuzu", price: 14.5, badges: [{ label: "Best-seller", tone: "amber" }], dispo: true },
    { id: "poulet", type: "pizza", name: "Bowl poulet rôti", ingredients: "Quinoa, poulet fermier, patate douce, kale, sauce tahini", price: 13.5, badges: [], dispo: true },
    { id: "cesar", type: "pizza", name: "César revisitée", ingredients: "Sucrine, poulet grillé, parmesan, croûtons complets, sauce légère", price: 13, badges: [], dispo: true },
    { id: "pokethon", type: "pizza", name: "Poke thon", ingredients: "Riz vinaigré, thon frais, mangue, concombre, oignon frit", price: 15, badges: [], dispo: true },
    { id: "racines", type: "pizza", name: "Bowl Racines", ingredients: "Lentilles vertes, légumes rôtis du moment, œuf mollet, herbes fraîches", price: 13.5, was: 15, badges: [{ label: "Signature", tone: "amber" }], dispo: true },
    { id: "falafel", type: "pizza", name: "Falafel & houmous", ingredients: "Falafels maison, houmous, boulgour, crudités, sauce citron-menthe", price: 12.5, badges: [{ label: "Nouveau", tone: "tomato" }], dispo: true },
    { id: "buddha", type: "pizza", name: "Buddha bowl", ingredients: "Quinoa, pois chiches rôtis, betterave, avocat, graines de courge", price: 12.5, badges: [{ label: "Végan", tone: "basil" }], dispo: true },
    { id: "soupe", type: "pizza", name: "Velouté du jour", ingredients: "Légumes de saison, huile de noisette, pain complet grillé", price: 8.5, badges: [{ label: "Végan", tone: "basil" }], dispo: true },
    { id: "houmous", type: "entree", name: "Houmous & crudités", ingredients: "Pois chiches, tahini, bâtonnets de légumes croquants", price: 6, badges: [], dispo: true },
    { id: "salademix", type: "side", name: "Petite salade verte", ingredients: "Jeunes pousses, graines torréfiées, vinaigrette maison", price: 4.5, badges: [], dispo: true },
    { id: "pain", type: "side", name: "Pain au levain", ingredients: "Boulanger bio du quartier, beurre demi-sel", price: 3, badges: [], dispo: true },
    { id: "chia", type: "dessert", name: "Pudding de chia", ingredients: "Lait de coco, fruits rouges, éclats d'amande", price: 5.5, badges: [{ label: "Maison", tone: "amber" }], dispo: true },
    { id: "yaourt", type: "dessert", name: "Yaourt grec & granola", ingredients: "Granola maison, miel de montagne, fruits frais", price: 5, badges: [], dispo: true },
    { id: "energy", type: "dessert", name: "Energy balls", ingredients: "Dattes, cacao, amandes · 3 pièces", price: 4, badges: [], dispo: true },
    { id: "jusvert", type: "boisson", name: "Jus vert pressé", ingredients: "Pomme, épinard, concombre, citron · 25cl", price: 5.5, badges: [], dispo: true },
    { id: "kombucha", type: "boisson", name: "Kombucha", ingredients: "Fermenté artisanal, gingembre · 33cl", price: 4.5, badges: [], dispo: true },
    { id: "infusion", type: "boisson", name: "Infusion glacée", ingredients: "Menthe & verveine, sans sucre · 33cl", price: 3.5, badges: [], dispo: true },
    { id: "eausain", type: "boisson", name: "Eau de source", ingredients: "Plate ou pétillante · 50cl", price: 2.5, badges: [], dispo: true },
  ],
};

export const CUISINE_CONTENT: Record<Cuisine, CuisineContent> = {
  pizzeria: { team: DEFAULT_TEAM, menu: DEFAULT_MENU },
  burger,
  tacos,
  asiatique,
  sain,
};
