/**
 * Forneria — checklist de mise en place des ventes en ligne : les gestes
 * hors-produit qui amènent du trafic vers la commande en ligne. Progression
 * cochée à la main par le pizzaiolo (jsonb pizzeria.growth_checklist,
 * écritures : actions/growth.ts). Module pur, partagé client/serveur.
 */

export type GrowthStepId = "google_maps" | "flyer_comptoir";

export type GrowthStep = {
  id: GrowthStepId;
  title: string;
  why: string;
  /** Lien externe d'aide (ouvert dans un nouvel onglet). */
  href?: string;
  hrefLabel?: string;
};

export const GROWTH_STEPS: GrowthStep[] = [
  {
    id: "google_maps",
    title: "Ajoute ton site à ta fiche Google Maps",
    why: "C'est là que tes clients te cherchent déjà. Ton site en lien sur la fiche (et dans le bouton « Commander ») amène des commandes sans pub — le geste le plus rentable de cette liste.",
    href: "https://business.google.com/",
    hrefLabel: "Ouvrir Google Business Profile",
  },
  {
    id: "flyer_comptoir",
    title: "Pose ton QR code au comptoir",
    why: "Le client qui attend sa commande scanne le QR code du chevalet : la prochaine fois, il commande en ligne — et en ligne, desserts et boissons sont proposés à chaque commande.",
  },
];

export const isGrowthStepId = (v: string): v is GrowthStepId => GROWTH_STEPS.some((s) => s.id === v);
