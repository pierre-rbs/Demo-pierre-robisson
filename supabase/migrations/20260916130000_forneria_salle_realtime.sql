-- Forneria — la salle en temps réel.
--
-- Deux iPads peuvent travailler la même table : le serveur qui prend la
-- commande au fond, la caisse qui présente l'addition au comptoir. Sans
-- diffusion, chacun regarde un ticket figé et la dernière écriture écrase
-- silencieusement celle de l'autre.
--
-- Une table n'est diffusée que si elle appartient à la publication
-- `supabase_realtime` : l'abonnement du navigateur, lui, ne dit rien quand la
-- table manque — il reste simplement muet. C'est le piège qu'on écarte ici, et
-- c'est pourquoi cette migration existe séparément de la précédente.
--
-- Les policies de lecture posées par 20260916120000 continuent de s'appliquer :
-- Realtime les évalue avant d'émettre, un salarié d'un autre établissement ne
-- reçoit rien.

alter publication supabase_realtime add table public.room_ticket;
alter publication supabase_realtime add table public.room_ticket_line;
alter publication supabase_realtime add table public.room_table;
