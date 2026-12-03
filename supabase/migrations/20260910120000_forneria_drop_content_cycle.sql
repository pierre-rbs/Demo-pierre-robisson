-- Forneria — le cycle de post social piloté par email s'arrête.
--
-- La table portait l'état d'un DIALOGUE : un créneau, trois angles envoyés par
-- email, deux clics de Pierre. Ce dialogue n'a plus lieu — les posts s'écrivent
-- en session avec la skill `post-social`, et le visuel, l'export et la
-- programmation se font dans /dashboard/contenu.
--
-- Rien ne référence content_proposal : la FK allait dans l'autre sens
-- (content_proposal.post_id → content_post.id, on delete set null). Le drop
-- emporte les deux index et le trigger updated_at ; la fonction
-- update_updated_at_column() est partagée par tout le schéma et reste.

drop table if exists public.content_proposal cascade;
