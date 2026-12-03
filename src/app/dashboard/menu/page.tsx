import { requireSection } from "@/lib/forneria/section-gate";
import { MenuClient } from "@/components/forneria/dashboard/MenuClient";
import { isPlatformAdmin } from "@/lib/forneria/platform-admin";
import { getActiveMenuImport, getAiBackgrounds, getGooglePhotosOverview, getMenu, getPlatformDrinks, getPlatformSupplements } from "@/lib/forneria/queries";

export default async function DashMenuPage() {
  const { config } = await requireSection("menu");
  const admin = await isPlatformAdmin();
  // Photos Google : outil de préparation des sites, réservé à l'admin
  // plateforme — les pizzaiolos photographient leurs pizzas directement.
  const [menu, menuImport, googlePhotos, aiBackgrounds, platformDrinks, platformSupplements] = await Promise.all([
    getMenu(config.id),
    getActiveMenuImport(config.id),
    admin ? getGooglePhotosOverview(config.id) : { fetch: null, pendingCount: 0, skippedCount: 0 },
    // Fonds de référence IA : seul l'admin voit (et gère) le bloc dans la fiche.
    admin ? getAiBackgrounds(config.cuisine) : {},
    // Bibliothèque de boissons (partagée entre toutes les cuisines) +
    // catalogue de suppléments (filtré par la cuisine) : tous les rôles,
    // les pickers de la fiche en ont besoin.
    getPlatformDrinks(),
    getPlatformSupplements(config.cuisine),
  ]);
  return (
    <MenuClient
      menu={menu}
      pizzeriaId={config.id}
      menuImport={menuImport}
      isPlatformAdmin={admin}
      aiBackgrounds={aiBackgrounds}
      platformDrinks={platformDrinks}
      platformSupplements={platformSupplements}
      cuisine={config.cuisine}
      googleMapsUrl={config.googleMapsUrl ?? null}
      googlePhotoFetch={googlePhotos.fetch}
      pendingGooglePhotos={googlePhotos.pendingCount}
      skippedGooglePhotos={googlePhotos.skippedCount}
      tour={config.onboardingTour ?? null}
      timezone={config.timezone ?? null}
    />
  );
}
