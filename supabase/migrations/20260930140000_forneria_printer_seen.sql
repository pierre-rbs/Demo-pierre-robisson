-- ============================================================================
-- FORNERIA — Le dernier signe de l'imprimante (guide « Relier ton imprimante »)
--
-- Chaque fois qu'une imprimante vient chercher ses bons — la Star (CloudPRNT),
-- l'Epson (Server Direct Print) ou le PC du comptoir (poste navigateur) —
-- Forneria note quand et par quel chemin. Le guide de Réglages › Caisse &
-- cuisine s'en sert pour dire, pendant la configuration, « ton imprimante
-- s'est connectée », et ensuite pour afficher si elle est toujours là.
--
-- Écriture au plus toutes les 30 s par imprimante (print-jobs.ts,
-- markPrinterSeen) : les sondages toutes les 4-5 s ne réécrivent pas la ligne.
-- ============================================================================

alter table public.pizzeria
  add column if not exists printer_seen_at timestamptz,
  add column if not exists printer_seen_via text
    check (printer_seen_via is null or printer_seen_via in ('navigateur', 'epson', 'star'));
