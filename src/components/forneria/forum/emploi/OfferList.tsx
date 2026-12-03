/**
 * Forneria — la grille des offres (serveur). Chaque carte porte ses
 * data-attributes : OfferFilters (client) masque celles qui ne correspondent
 * pas, sans requête ni re-rendu serveur.
 */
import { OfferCard, type OfferCardData } from "./OfferCard";

export function OfferList({ offers }: { offers: OfferCardData[] }) {
  return (
    <div className="jobs-grid" data-jobs-list>
      {offers.map((offer) => (
        <OfferCard key={offer.slug} offer={offer} />
      ))}
    </div>
  );
}
