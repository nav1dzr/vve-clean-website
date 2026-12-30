import { calculateEotQuote, computePrice, type EotQuoteInput, type MoveInQuoteInput } from './pricing';
import { computeCarpetPrice } from './carpetPricing';

export type OfferBasket =
  | { kind: 'carpet'; items: Record<string, number>; condition: 'normal' | 'heavy' }
  | ({ kind: 'eot' } & EotQuoteInput)
  | ({ kind: 'moving'; oven?: boolean; fridge?: boolean; carpetBundle?: boolean } & MoveInQuoteInput)
  | { kind: 'builders' };

// Return a fresh editable basket each time. A new proposal requires an explicit
// mapping, even if its price happens to equal an existing package.
export function offerBasket(id: string): OfferBasket | null {
  const home = { size: 'bed2', extraBathrooms: 0, extraWcs: 0 } as const;
  const complete = { kind: 'eot', ...home, isHouse: false, package: 'complete' } as const;
  const tailored = { ...complete, package: 'tailored' } as const;
  const move = { kind: 'moving', ...home } as const;
  const carpet = (items: Record<string, number>): OfferBasket => ({ kind: 'carpet', items, condition: 'normal' });
  switch (id) {
    case 'bedrooms-hall': return carpet({ bedroom: 2, hallway: 1 });
    case 'two-sofas': return carpet({ sofa_2: 1, sofa_3: 1 });
    case 'lounge': return carpet({ sofa_3: 1, living_room: 1 });
    case 'mattresses': return carpet({ mattress_double: 2 });
    case 'moving': return move;
    case 'complete-flat': return complete;
    case 'fridge': return { ...tailored, tailoredAddOns: { fridgeFreezerInside: true } };
    case 'builders': return { kind: 'builders' };
    case 'w2-chair': return carpet({ sofa_3: 1, armchair: 1 });
    case 'w2-stairs': return carpet({ living_room: 1, stairs: 1, landing: 1, hallway: 1 });
    case 'w2-studio': return { ...complete, size: 'studio' };
    case 'w2-pair': return carpet({ sofa_2: 1, bedroom: 2 });
    case 'w2-moving': return { ...move, size: 'bed1' };
    case 'w3-bedrooms': return carpet({ bedroom: 3 });
    case 'w3-complete': return { ...complete, size: 'bed3' };
    case 'w3-pair': return carpet({ sofa_3: 1, bedroom: 3 });
    case 'w3-moving': return { ...move, carpetBundle: true };
    case 'w4-living': return carpet({ living_room: 1, hallway: 1, landing: 1 });
    case 'w4-storage': return { ...tailored, tailoredAddOns: { cupboards: true } };
    case 'w4-pair': return carpet({ sofa_2: 1, living_room: 1 });
    case 'w4-moving': return { ...move, size: 'bed3', extraBathrooms: 1 };
    case 'w4-bedrooms': return carpet({ bedroom: 4 });
    default: return null;
  }
}

// Reuse checkout's pricing for Move-in appliances and the single property upgrade.
export function basketPriceP(basket: OfferBasket, leaflet = false): number | null {
  switch (basket.kind) {
    case 'carpet': {
      const result = computeCarpetPrice(basket.items, basket.condition, 1, leaflet ? 'LEAFLET20' : undefined);
      return result.isPhotoQuote ? null : Math.round(result.finalTotal * 100);
    }
    case 'moving': {
      const pounds = computePrice({
        service: 'deep', deepService: 'move_in', deepSize: basket.size,
        deepBaths: basket.extraBathrooms + 1, deepWcs: basket.extraWcs,
        addOnCounts: {
          oven: basket.oven ? 1 : 0, fridge: basket.fridge ? 1 : 0,
          carpet_bundle: basket.carpetBundle ? 1 : 0,
        },
      });
      return pounds === null ? null : Math.round(pounds * 100);
    }
    case 'eot': return calculateEotQuote(basket).totalP;
    case 'builders': return null;
  }
}

export function usualPriceP(id: string): number | null {
  const basket = offerBasket(id);
  return basket && basketPriceP(basket);
}
