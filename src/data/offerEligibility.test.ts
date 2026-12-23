import { describe, expect, it } from 'vitest';
import { compareOffer, offerBasket, type OfferBasket, type OfferSchedule } from './offerEligibility';
import { ALL_OFFERS } from './offerRotation';
import { usualPriceP } from './offerBaskets';

const preview = { mode: 'preview' } as const;
const hall = { kind: 'carpet', items: { bedroom: 2, hallway: 1 }, condition: 'normal' } as const;
const flat = { kind: 'eot', size: 'bed2', extraBathrooms: 0, extraWcs: 0, isHouse: false, package: 'tailored' } as const;

describe('weekly package comparison', () => {
  it('recalculates all 21 exact quotes with the same reference price as the catalogue', () => {
    expect(ALL_OFFERS.filter(o => o.proposedP !== null)).toHaveLength(21);
    for (const offer of ALL_OFFERS) {
      if (offer.proposedP === null) continue;
      const comparison = compareOffer(offer.id, offerBasket(offer.id), preview);
      expect(comparison, offer.id).toEqual({
        status: 'draft', preview: true, matches: true, winner: 'offer', needsReview: false,
        usualP: offer.usualP, totalP: offer.proposedP, savingP: offer.usualP! - offer.proposedP,
      });
    }
  });

  it('reproduces weeks two to four with the normal bundle, stairs, appliance and property prices', () => {
    const normal = {
      'w2-chair': 14000, 'w2-stairs': 14500, 'w2-studio': 22000, 'w2-pair': 16000, 'w2-moving': 19900,
      'w3-bedrooms': 14000, 'w3-complete': 40900, 'w3-pair': 23500, 'w3-moving': 34900,
      'w4-living': 9500, 'w4-storage': 29400, 'w4-pair': 13000, 'w4-moving': 33900, 'w4-bedrooms': 19000,
    };
    for (const [id, pence] of Object.entries(normal)) expect(usualPriceP(id), id).toBe(pence);
  });

  it('keeps conditional benefits and assessments out of fixed-price comparisons', () => {
    const conditional = ALL_OFFERS.filter(o => o.proposedP === null);
    expect(conditional).toHaveLength(11);
    for (const { id } of conditional) {
      expect(usualPriceP(id)).toBeNull();
      expect(compareOffer(id, offerBasket(id), preview)).toMatchObject({
        matches: false, totalP: null, needsReview: true, savingP: 0,
      });
    }
  });

  it('requires the exact Move-in carpet upgrade and rejects bathroom or storage substitutions', () => {
    const move = { kind: 'moving', size: 'bed2', extraBathrooms: 0, extraWcs: 0 } as const;
    expect(compareOffer('w3-moving', { ...move, carpetBundle: true }, preview)).toMatchObject({
      totalP: 31900, usualP: 34900, savingP: 3000, matches: true,
    });
    expect(compareOffer('w3-moving', move, preview)).toMatchObject({ matches: false, totalP: 24900 });
    expect(compareOffer('w4-moving', { ...move, size: 'bed3', extraWcs: 1 }, preview)).toMatchObject({
      matches: false, totalP: 32400,
    });
    expect(compareOffer('w4-storage', offerBasket('fridge'), preview)).toMatchObject({ matches: false, totalP: 28400 });
    expect(compareOffer('fridge', offerBasket('w4-storage'), preview)).toMatchObject({ matches: false, totalP: 29400 });
  });

  it('starts with a fresh basket, even after an edit', () => {
    const basket = offerBasket('bedrooms-hall');
    if (basket?.kind !== 'carpet') throw Error('Expected room choices');
    basket.items.bedroom++;
    expect(offerBasket('bedrooms-hall')).toEqual(hall);
    expect(compareOffer('bedrooms-hall', basket, preview)).toMatchObject({
      winner: 'standard', totalP: 16500, needsReview: true, matches: false, savingP: 0,
    });
  });

  it('prices the bundle before comparing, with no stacking', () => {
    expect(compareOffer('bedrooms-hall', hall, preview)).toMatchObject({
      winner: 'offer', usualP: 11500, totalP: 10000, savingP: 1500,
    });
    // Leaflet also returns £100. Preserve the existing deal.
    expect(compareOffer('bedrooms-hall', hall, { ...preview, leaflet: true })).toMatchObject({
      winner: 'leaflet', totalP: 10000, savingP: 1500,
    });
    expect(compareOffer('two-sofas', offerBasket('two-sofas'), { ...preview, leaflet: true })).toMatchObject({
      winner: 'leaflet', usualP: 16500, totalP: 13200, savingP: 3300,
    });
    expect(compareOffer('moving', offerBasket('moving'), { ...preview, leaflet: true }).winner).toBe('offer');
  });

  it('retains the leaflet on all 12 eligible packages including the two tied prices', () => {
    const eligible = ALL_OFFERS.filter(row => offerBasket(row.id)?.kind === 'carpet');
    expect(eligible).toHaveLength(12);
    const ties: string[] = [];
    for (const offer of eligible) {
      const comparison = compareOffer(offer.id, offerBasket(offer.id), { ...preview, leaflet: true });
      expect(comparison.winner, offer.id).toBe('leaflet');
      expect(comparison.totalP).toBeLessThanOrEqual(offer.proposedP!);
      if (comparison.totalP === offer.proposedP) ties.push(offer.id);
    }
    expect(ties).toEqual(['bedrooms-hall', 'w4-living']);
  });

  it('preserves the visit minimum and never applies an ordinary offer to a heavy estimate', () => {
    const one = { ...hall, items: { bedroom: 1 } };
    expect(compareOffer('bedrooms-hall', one, { ...preview, leaflet: true })).toMatchObject({
      winner: 'standard', totalP: 8500, savingP: 0, needsReview: true,
    });
    expect(compareOffer('bedrooms-hall', { ...hall, condition: 'heavy' }, preview)).toMatchObject({
      winner: 'standard', totalP: 14000, matches: false, needsReview: true,
    });
    expect(compareOffer('bedrooms-hall', { ...hall, items: { ...hall.items, landing: 0 } }, preview).matches).toBe(true);
  });

  it('cannot substitute other work with an identical value, even at the same item count', () => {
    const other = { ...hall, items: { bedroom: 1, stairs: 1, hallway: 1 } };
    expect(compareOffer('bedrooms-hall', other, preview)).toMatchObject({
      matches: false, winner: 'standard', usualP: 11500, needsReview: true,
    });
  });

  it('requires an exact property, package, fridge and extras selection', () => {
    const alternatives: OfferBasket[] = [
      flat, { ...flat, isHouse: true }, { ...flat, size: 'bed1' }, { ...flat, extraBathrooms: 1 },
      { ...flat, extraWcs: 1 }, { ...flat, package: 'complete' },
      { ...flat, tailoredAddOns: { dishwasherInside: true } },
      { ...flat, tailoredAddOns: { fridgeFreezerInside: true, extraFridgeFreezers: 1 } },
    ];
    for (const basket of alternatives) {
      expect(compareOffer('fridge', basket, preview)).toMatchObject({
        matches: false, winner: 'standard', needsReview: true, savingP: 0,
      });
    }
    expect(compareOffer('complete-flat', { ...flat, package: 'complete', carpetRoomIds: ['bedroom'] }, preview).totalP).toBeNull();
  });

  it('keeps appliance extras chargeable and WCs separate on an amended Move-in job', () => {
    const move = { kind: 'moving', size: 'bed2', extraBathrooms: 0, extraWcs: 0 } as const;
    expect(compareOffer('moving', { ...move, oven: true, fridge: true }, preview)).toMatchObject({
      winner: 'standard', matches: false, totalP: 30900, needsReview: true,
    });
    expect(compareOffer('moving', { ...move, extraWcs: 1 }, preview).totalP).toBe(26400);
  });

  it('does not infer a figure for an assessed job or photo quote', () => {
    const assessment = { winner: 'assessment', totalP: null, usualP: null, savingP: 0, needsReview: true };
    expect(compareOffer('builders', offerBasket('builders'), preview)).toMatchObject(assessment);
    expect(compareOffer('bedrooms-hall', { ...hall, items: { ...hall.items, rug: 1 } }, preview)).toMatchObject(assessment);
  });

  it('rejects unrecognised, empty, mismatched and malformed selections', () => {
    const unavailable = { winner: 'unavailable', totalP: null, matches: false, needsReview: true };
    expect(offerBasket('missing')).toBeNull();
    expect(compareOffer('missing', hall, preview)).toMatchObject(unavailable);
    expect(compareOffer('bedrooms-hall', flat, preview)).toMatchObject(unavailable);
    expect(compareOffer('bedrooms-hall', null, preview)).toMatchObject(unavailable);
    for (const items of [{}, { ...hall.items, invented: 1 }, ...[-1, 0.5, Infinity, NaN].map(bedroom => ({ bedroom }))]) {
      expect(compareOffer('bedrooms-hall', { ...hall, items }, preview)).toMatchObject(unavailable);
    }
    expect(compareOffer('fridge', { ...flat, extraBathrooms: -1 }, preview)).toMatchObject(unavailable);
    expect(compareOffer('fridge', { ...flat, isHouse: true, size: 'studio' }, preview)).toMatchObject(unavailable);
  });
});

describe('request-time guard', () => {
  // Synthetic fixture only. No dates are set on the proposals.
  const week: OfferSchedule = {
    offerId: 'bedrooms-hall', approved: true, paused: false, start: '2027-03-26', end: '2027-04-01',
    proposedP: 10000, usualP: 11500,
  };
  function check(at: string, schedule: OfferSchedule | null = week) {
    return compareOffer('bedrooms-hall', hall, { mode: 'check', at: new Date(at), schedule });
  }

  it('requires approval of this exact proposal and a valid request time', () => {
    for (const schedule of [
      null, { ...week, approved: false }, { ...week, offerId: 'lounge' }, { ...week, proposedP: 9999 },
      { ...week, usualP: 12500 }, { ...week, end: '2027-02-29' },
    ]) {
      expect(check('2027-03-28T00:00Z', schedule)).toMatchObject({
        status: 'draft', preview: false, winner: 'unavailable', totalP: null, needsReview: true,
      });
    }
    expect(check('invalid').winner).toBe('unavailable');
    expect(check('2027-03-28T00:00Z', { ...week, paused: true })).toMatchObject({ status: 'paused', totalP: null });
  });

  it('handles a UK week spanning the spring clock change, closing without substituting a higher price', () => {
    expect(check('2027-03-25T23:59:59Z')).toMatchObject({ status: 'upcoming', totalP: null });
    expect(check('2027-03-26T00:00:00Z')).toMatchObject({ status: 'active', totalP: 10000 });
    expect(check('2027-04-01T22:59:59Z')).toMatchObject({ status: 'active', totalP: 10000 });
    expect(check('2027-04-01T23:00:00Z')).toMatchObject({ status: 'expired', totalP: null, needsReview: true });
    const fall = { ...week, start: '2027-10-29', end: '2027-11-04' };
    expect(check('2027-10-28T23:00:00Z', fall).winner).toBe('offer');
    expect(check('2027-11-04T23:59:59Z', fall).winner).toBe('offer');
    expect(check('2027-11-05T00:00:00Z', fall).winner).toBe('unavailable');
  });
});
