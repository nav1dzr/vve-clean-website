import { OFFERS } from './weeklyOffers';
import { usualPriceP } from './offerBaskets';
import { computeCarpetPrice, EOT_EXTRA_BATH_P, penceToDisplay } from './pricing';

// Owner's 8 December 2026 review, VVE-Weekly-Offers-Research-20261208.
// Weeks are draft groups, not calendar dates or authority to schedule them.
// All monetary fields are pence. Standard comparisons come from the catalogue.
export const WEEKS = [1, 2, 3, 4] as const;
export type Week = typeof WEEKS[number];
export type WeeklyOffer = typeof OFFERS[number] & {
  week: Week;
  benefit?: string;
  review?: 'assessment' | 'restricted';
};
type Entry = Pick<WeeklyOffer, 'id' | 'group' | 'title' | 'basket' | 'terms'>;
function fixed(week: Week, id: string, group: Entry['group'], proposedP: number,
  title: string, basket: string, terms: string): WeeklyOffer {
  return { week, id, group, proposedP, title, basket, note: basket, terms, usualP: usualPriceP(id) };
}
function checked(week: Week, id: string, group: Entry['group'], benefit: string,
  title: string, basket: string, terms: string): WeeklyOffer {
  return { week, id, group, benefit, title, basket, note: basket, terms, usualP: null,
    proposedP: null, review: group === 'After builders' ? 'assessment' : 'restricted' };
}

// A corner sofa requires photo approval. Only show the proposed entry price
// while both the catalogue reference and the December saving still agree.
const cornerReference = checkedReference('w3-corner')?.priceP;
const cornerBenefit = cornerReference === 17500
  ? 'From ' + penceToDisplay(cornerReference - 2000) : 'Price under review';
export const ALL_OFFERS: readonly WeeklyOffer[] = [
  ...OFFERS.map((offer): WeeklyOffer => offer.id === 'builders' ? {
    ...offer, week: 1, review: 'assessment', benefit: 'Carpet included',
    terms: 'The assessed renovation clean must reach £500 before extras. Send a photo so we can check the size and fibre. The carpet clean can be worth up to £50. We’ll agree an alternative first if it costs more.',
  } : { ...offer, week: 1 }),

  fixed(2,'w2-chair','Sofas',12500,'A sofa and an armchair','One three-seater fabric sofa and one armchair',
    'Standard sizes. We check the fabric before cleaning.'),
  fixed(2,'w2-stairs','Carpets',13000,'From the hall to the landing','A living room, one flight of stairs, a landing and a hallway',
    'For a standard living room. Through lounges and additional flights are separate.'),
  fixed(2,'w2-studio','End of tenancy',20500,'Studio handover','One studio flat with one full bathroom, Complete clean',
    'The flat must be vacant. Carpet extraction and additional bathrooms are separate.'),
  checked(2,'w2-bath','End of tenancy','£20 extra','Half price on a second bathroom','One additional full bathroom in the same flat or house',
    'The first bathroom is included. A separate WC doesn’t qualify. We’ll check the layout and confirm the total.'),
  fixed(2,'w2-pair','Sofas',14500,'Two bedrooms and a sofa','One two-seater fabric sofa and two bedroom carpets',
    'Two standard bedrooms at the same property. We’ll check fabric suitability.'),
  checked(2,'w2-builders','After builders','£25 off £400+','After the renovation','One assessed clean costing at least £400',
    'The discount applies once to the agreed cleaning work. We’ll confirm the scope and price in writing.'),
  fixed(2,'w2-moving','Move-in',18500,'A one-bedroom move-in','One bedroom and one full bathroom',
    'Standard move-in clean. Oven and fridge interiors and extra bathrooms cost more.'),
  checked(2,'w2-return','After builders','£40 off visit two','The final sparkle','Two visits to the same refurbishment, each quoted at £250 or more',
    'The first visit must be completed and paid for. The second must be within 30 days of the first, after the trades have finished.'),

  checked(3,'w3-corner','Sofas',cornerBenefit,'A corner sofa and a chair','One entry-size corner sofa and one armchair',
    'Send a photo so we can check size and fabric. Larger modular sofas need an individual quote.'),
  fixed(3,'w3-bedrooms','Carpets',12500,'Three bedroom carpets','Three standard bedrooms at one address',
    'This covers bedrooms. Halls, stairs and living rooms cost extra.'),
  fixed(3,'w3-complete','End of tenancy',37900,'Three-bedroom handover','Vacant three-bedroom flat, one bathroom, Complete clean',
    'Extra bathrooms, separate WCs and optional work are priced separately.'),
  checked(3,'w3-credit','End of tenancy','£15 off £100+','Carpets at checkout','Add at least £100 of eligible carpet cleaning to the same tenancy clean',
    'We check the £100 threshold after any carpet package savings and apply the £15 credit once.'),
  fixed(3,'w3-pair','Sofas',21000,'Three seats and three rooms','One three-seater fabric sofa and three bedroom carpets',
    'For standard bedrooms. We’ll check the fabric before cleaning.'),
  checked(3,'w3-builders','After builders','£50 off £750+','Large refurbishment handover','An assessed clean of at least £750 after the trades leave',
    'We’ll confirm the work in writing. The saving applies once to the agreed cleaning work.'),
  fixed(3,'w3-moving','Move-in',31900,'Move in with clean carpets','Two bedrooms, one bathroom and carpet extraction in both bedrooms and the hall',
    'Includes one whole-property carpet upgrade for this layout. Oven and fridge interiors are extra.'),
  checked(3,'w3-return','Sofas','£15 off £150+','Coming back to VVE','Returning customers spending at least £150 on carpet or upholstery cleaning',
    'One use per returning customer during the trial. The £150 must be met after ordinary bundle savings.'),

  checked(4,'w4-weekday','Sofas','£85','A weekday sofa clean','One three-seater fabric sofa in a selected weekday slot',
    'Available only in selected slots. We’ll confirm the date, size and fabric first.'),
  fixed(4,'w4-living','Carpets',8500,'Living room, hall and landing','One standard living room, one hallway and one landing',
    'The stairs are separate. Through lounges need a different price.'),
  fixed(4,'w4-storage','End of tenancy',25900,'Inside the cupboards','Two-bedroom flat, one bathroom, Tailored clean including cupboard, drawer and wardrobe interiors',
    'Please empty all storage before the visit. Appliance interiors are separate.'),
  checked(4,'w4-agency','End of tenancy','£20 off £300+','First agency handover','A letting agency’s first tenancy clean of at least £300',
    'Once per agency. We’ll check the booking history and eligible cleaning total before confirming.'),
  fixed(4,'w4-pair','Sofas',11500,'Sofa and living-room carpet','One two-seater fabric sofa and one standard living-room carpet',
    'At the same address. Through lounges and specialist fabrics need a separate quote.'),
  checked(4,'w4-builders','After builders','£20 off £249+','A single-room renovation','One renovated room or extension with an assessed clean of £249 or more',
    'We’ll check the condition first. Heavier work needs an agreed scope.'),
  fixed(4,'w4-moving','Move-in',30900,'Three beds, two bathrooms','Three-bedroom property with two full bathrooms',
    'The second full bathroom is included. Appliances and other extras are quoted separately.'),
  fixed(4,'w4-bedrooms','Carpets',17000,'Four bedroom carpets','Four standard bedrooms at one address',
    'You can choose just these rooms in a larger home. Other areas are priced separately.'),
];

// Compare like with like. Threshold credits never imply a fixed final bill.
export function checkedReference(id: string) {
  if (id === 'w2-bath') return { label: 'Usual extra bathroom', priceP: EOT_EXTRA_BATH_P };
  const items: Record<string,number> | null = id === 'w3-corner' ? {sofa_corner:1, armchair:1}
    : id === 'w4-weekday' ? {sofa_3:1} : null;
  return items && {label: id === 'w3-corner' ? 'Usual starting price' : 'Usual visit',
    priceP: Math.round(computeCarpetPrice(items,'normal').finalTotal * 100)};
}
