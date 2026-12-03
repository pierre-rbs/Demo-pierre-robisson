-- Forneria — chiffres du calcul « ce que ça donne chez toi » de la lettre de
-- prospection, saisis sur la carte CRM. Nullable : l'app retombe sur les
-- moyennes du secteur (35 commandes/soir, 22 soirs/mois, 1 client sur 2 en
-- ligne, +3,30 € de panier) quand l'admin n'a rien renseigné.
alter table public.prospect
  add column letter_orders_per_night integer,
  add column letter_nights_per_month integer,
  add column letter_online_ratio integer,
  add column letter_basket_uplift numeric(6,2);
