-- Forneria — journal des coûts : la lecture de la fiche Google (ses horaires)
-- à la création d'un site, quand un lien de fiche est donné et qu'aucun
-- horaire n'est déjà connu. Une recherche SerpAPI, deux si le lien ne porte
-- pas l'identifiant de la fiche.
alter table public.platform_cost drop constraint if exists platform_cost_kind_check;
alter table public.platform_cost add constraint platform_cost_kind_check
  check (kind in (
    'letter', 'menu-item-image', 'platform-drink', 'platform-supplement',
    'menu-import', 'google-photos', 'content-assist', 'lead-enrich', 'blog-cover',
    'menu-item-3d', 'phone-call', 'phone-number', 'sms',
    'forum-embedding', 'forum-summary', 'forum-answer', 'forum-moderation',
    'dashboard-assistant', 'google-place'
  ));
