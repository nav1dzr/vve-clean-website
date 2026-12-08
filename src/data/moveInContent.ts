import { computeCarpetPrice } from './carpetPricing';
import { PROPERTY_CARPET_BUNDLE_SCOPE } from '../../shared/carpetBundleScope.js';
import { CARPET_ITEM_PRICES_P, EOT_CARPET_BUNDLE_P, MOVEIN_BASE_PRICES_P } from './pricing';

// Move-in content shared by the Move-in and Pricing pages. The checklist is the
// owner-approved wording (7 December 2026); oven and fridge interiors stay paid
// extras. The worked example is computed from the live catalogue, never typed.

/** Worked example: a 2-bedroom move-in with the carpet bundle and a 3-seater sofa. */
export const MOVE_IN_EXAMPLE = {
  clean: MOVEIN_BASE_PRICES_P.bed2,
  carpets: EOT_CARPET_BUNDLE_P.bed2,
  carpetScope: PROPERTY_CARPET_BUNDLE_SCOPE.bed2,
  sofa: CARPET_ITEM_PRICES_P.sofa_3,
};
export const MOVE_IN_EXAMPLE_TOTAL_P = MOVE_IN_EXAMPLE.clean + MOVE_IN_EXAMPLE.carpets + MOVE_IN_EXAMPLE.sofa;
/** The same carpets booked as a carpet clean on their own, through the carpet engine. */
export const MOVE_IN_CARPETS_ALONE_P = Math.round(computeCarpetPrice({ bedroom: 2, hallway: 1 }, 'normal').finalTotal * 100);

export const MOVE_IN_INCLUDED = [
  'Inside empty cupboards, drawers and wardrobes',
  'Kitchen and bathroom surfaces cleaned and descaled',
  'Accessible internal windows, frames and sills',
  'Skirting boards, doors, handles, switches and sockets',
  'Floors vacuumed and mopped',
  'Products and equipment supplied',
];
