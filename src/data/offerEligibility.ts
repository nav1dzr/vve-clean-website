import { CARPET_ITEM_ORDER, CARPET_MIN_BOOKING_P, SIZE_KEYS, eotPropertySizeValid } from './pricing';
import { offerStatus } from './weeklyOffers';
import { ALL_OFFERS, type WeeklyOffer } from './offerRotation';
import { basketPriceP, offerBasket, type OfferBasket } from './offerBaskets';

export { offerBasket, type OfferBasket } from './offerBaskets';

export type OfferSchedule = NonNullable<Parameters<typeof offerStatus>[0]> & {
  offerId: string;
  usualP: number;
  proposedP: number;
};

export type OfferComparison = {
  status: ReturnType<typeof offerStatus>;
  preview: boolean;
  matches: boolean;
  winner: 'offer' | 'standard' | 'leaflet' | 'unavailable' | 'assessment';
  usualP: number | null;
  totalP: number | null;
  savingP: number;
  needsReview: boolean;
};

type Options =
  | { mode: 'preview'; leaflet?: boolean }
  | { mode: 'check'; at: Date; schedule: OfferSchedule | null; leaflet?: boolean };

function statusFor(offer: WeeklyOffer, options: Options): OfferComparison['status'] {
  if (options.mode !== 'check') return 'draft';
  const { at, schedule } = options;
  // An approval only covers the exact proposal and reference price reviewed.
  if (!schedule || schedule.offerId !== offer.id || schedule.approved !== true ||
      schedule.proposedP !== offer.proposedP || schedule.usualP !== offer.usualP ||
      typeof schedule.paused !== 'boolean' || !(at instanceof Date) || !Number.isFinite(at.valueOf())) return 'draft';
  return offerStatus(schedule, at);
}

function count(n: number) {
  return Number.isSafeInteger(n) && n >= 0;
}

function onlyKeys(input: object, allowed: readonly string[]) {
  return Object.keys(input).every(key => allowed.includes(key));
}

// Compare scope explicitly. A matching price alone does not prove eligibility.
function matchesBasket(basket: OfferBasket, expected: OfferBasket) {
  if (basket.kind === 'carpet' && expected.kind === 'carpet') {
    const { items, condition } = basket;
    if (!onlyKeys(basket, ['kind', 'items', 'condition']) || !items || Array.isArray(items) ||
        !onlyKeys(items, CARPET_ITEM_ORDER) || !Object.values(items).every(count) ||
        !['normal', 'heavy'].includes(condition)) return null;
    return condition === 'normal' && CARPET_ITEM_ORDER.every(key => (items[key] ?? 0) === (expected.items[key] ?? 0));
  }
  if (basket.kind === 'builders' && expected.kind === 'builders') return 'assessment';
  if (basket.kind !== 'moving' && basket.kind !== 'eot') return null;
  if (expected.kind !== 'moving' && expected.kind !== 'eot') return null;
  if (!SIZE_KEYS.includes(basket.size) || !count(basket.extraBathrooms) || !count(basket.extraWcs)) return null;
  const home = ['kind', 'size', 'extraBathrooms', 'extraWcs'];
  const sameHome = basket.size === expected.size && basket.extraBathrooms === expected.extraBathrooms &&
    basket.extraWcs === expected.extraWcs;
  if (basket.kind === 'moving' && expected.kind === 'moving') {
    if (!onlyKeys(basket, [...home, 'oven', 'fridge', 'carpetBundle']) ||
        [basket.oven, basket.fridge, basket.carpetBundle].some(x => x !== undefined && typeof x !== 'boolean')) return null;
    return sameHome && !basket.oven && !basket.fridge && Boolean(basket.carpetBundle) === Boolean(expected.carpetBundle);
  }
  if (basket.kind === 'eot' && expected.kind === 'eot') {
    if (!onlyKeys(basket, [...home, 'isHouse', 'package', 'tailoredAddOns', 'rooms', 'carpetRoomIds']) ||
        typeof basket.isHouse !== 'boolean' || !['complete', 'tailored'].includes(basket.package) ||
        !eotPropertySizeValid(basket.isHouse ? 'house' : 'flat', basket.size)) return null;
    // Floor-care selections need the full room editor and cannot be inferred here.
    if (basket.carpetRoomIds?.length) return 'assessment';
    const extras = basket.tailoredAddOns ?? {};
    const flags = ['microwaveInside', 'fridgeFreezerInside', 'dishwasherInside', 'washingMachineInside', 'cupboards'] as const;
    if (!onlyKeys(extras, [...flags, 'extraFridgeFreezers']) || !count(extras.extraFridgeFreezers ?? 0) ||
        flags.some(key => extras[key] !== undefined && typeof extras[key] !== 'boolean')) return null;
    return sameHome && basket.isHouse === expected.isHouse && basket.package === expected.package &&
      !extras.extraFridgeFreezers && flags.every(key => Boolean(extras[key]) === Boolean(expected.tailoredAddOns?.[key]));
  }
  return null;
}

/**
 * Display comparison only. No grant, checkout or persistence side effects.
 * A draft simulation cannot masquerade as an approved offer. Check mode requires
 * a trusted schedule and request time. Never accept those from a customer.
 */
export function compareOffer(id: string, basket: OfferBasket | null, options: Options): OfferComparison {
  const offer = ALL_OFFERS.find(row => row.id === id);
  const expected = offerBasket(id);
  const status = offer ? statusFor(offer, options) : 'draft';
  const preview = options.mode === 'preview';
  const unavailable: OfferComparison = {
    status, preview, winner: 'unavailable', matches: false, needsReview: true, usualP: null, totalP: null, savingP: 0,
  };
  if (!offer || !basket || !expected || (!preview && status !== 'active')) return unavailable;
  const scope = matchesBasket(basket, expected);
  if (scope === null) return unavailable;
  if (scope === 'assessment') return { ...unavailable, winner: 'assessment' };
  const usualP = basketPriceP(basket);
  if (usualP === null) return { ...unavailable, winner: 'assessment' };
  const bestP = basket.kind === 'carpet' && options.leaflet === true ? basketPriceP(basket, true) : usualP;
  if (bestP === null || !Number.isSafeInteger(usualP) || !Number.isSafeInteger(bestP) ||
      bestP <= 0 || offer.proposedP === null || !Number.isSafeInteger(offer.proposedP) ||
      offer.proposedP <= 0 || (basket.kind === 'carpet' && offer.proposedP < CARPET_MIN_BOOKING_P)) return unavailable;

  // The ordinary price already includes bundle savings. Never add a second
  // discount. Preserve an existing price on ties and flag any changed scope.
  const matches = scope && usualP === offer.usualP;
  const apply = matches && offer.proposedP < bestP;
  const totalP = apply ? offer.proposedP : Math.min(usualP, bestP);
  return {
    status, preview, winner: apply ? 'offer' : bestP < usualP ? 'leaflet' : 'standard',
    matches, usualP, totalP, savingP: usualP - totalP, needsReview: !matches,
  };
}
