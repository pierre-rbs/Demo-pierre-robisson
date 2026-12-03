-- Forneria — chaque trame d'appel porte un objectif : une trame = un objectif
-- (obligatoire à la création, la validation vit dans les server actions).
-- Le corps passe par ailleurs en HTML (éditeur riche TipTap) — colonne body
-- inchangée, les corps en texte brut sont convertis à l'affichage.
alter table public.prospect_script
  add column objective text not null default '';
