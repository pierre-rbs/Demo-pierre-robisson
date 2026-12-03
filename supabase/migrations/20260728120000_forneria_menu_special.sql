-- « Pizza du moment » : fenêtre de visibilité d'un article temporaire.
-- NULL/NULL = article permanent ; les deux dates vont toujours ensemble.
-- Dates en « jour local pizzeria » (pizzeria.timezone), bornes incluses :
-- l'article vit jusqu'à la fin de journée locale de special_until, puis
-- disparaît de la vitrine — filtrage à l'affichage, pas de cron.
alter table menu_item
  add column special_from date,
  add column special_until date,
  add constraint menu_item_special_window check (
    (special_from is null and special_until is null)
    or (special_from is not null and special_until is not null and special_from <= special_until)
  );
