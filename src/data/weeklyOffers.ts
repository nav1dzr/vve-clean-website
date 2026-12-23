import { calculateEotQuote, calculateMoveInQuote, computeCarpetPrice } from './pricing';

// Owner's private 8 December proposals. This file cannot grant a discount.
// No dates are authorised and the server never accepts prices from this UI.
export const OFFER_GROUPS = ['All offers', 'Carpets', 'Sofas', 'End of tenancy', 'Move-in', 'After builders'] as const;
export type OfferGroup = typeof OFFER_GROUPS[number];
type Offer = {
  id: string;
  group: Exclude<OfferGroup, 'All offers'>;
  title: string;
  note: string;
  basket: string;
  terms: string;
  usualP: number | null;
  proposedP: number | null;
};
function carpet(items: Record<string, number>) {
  return Math.round(computeCarpetPrice(items, 'normal').finalTotal * 100);
}
const home = { size: 'bed2', isHouse: false, extraBathrooms: 0, extraWcs: 0 } as const;
const tailored = calculateEotQuote({ ...home, package: 'tailored', tailoredAddOns: { fridgeFreezerInside: true } }).totalP;
const fridgeIncluded = calculateEotQuote({ ...home, package: 'tailored' }).totalP;

export const OFFERS: readonly Offer[] = [
  { id:'bedrooms-hall', group:'Carpets', title:'Two bedrooms & a hallway',
    note:'A fresh start underfoot, from the hall to the bedrooms.',
    basket:'2 bedroom carpets and 1 hallway', terms:'Standard rooms in normal condition. Stairs and large lounges are separate.',
    usualP:carpet({bedroom:2,hallway:1}), proposedP:10000 },
  { id:'two-sofas', group:'Sofas', title:'Both sofas in one visit',
    note:'One two-seater and one three-seater, cleaned together.',
    basket:'1 two-seater and 1 three-seater fabric sofa', terms:'Standard fabric seating, subject to fabric checks. Corner sofas are separate.',
    usualP:carpet({sofa_2:1,sofa_3:1}), proposedP:14500 },
  { id:'complete-flat', group:'End of tenancy', title:'Two-bedroom handover',
    note:'Our Complete clean, including the inside of the oven and cupboards.',
    basket:'2-bedroom flat, 1 bathroom, Complete package', terms:'Vacant flat in normal condition. Additional bathrooms, WCs and carpet extraction cost extra.',
    usualP:calculateEotQuote({...home,package:'complete'}).totalP, proposedP:31900 },
  { id:'fridge', group:'End of tenancy', title:'Fridge ready for handover',
    note:'Include a standard fridge/freezer interior with a Tailored clean.',
    basket:'2-bedroom flat, 1 bathroom, Tailored clean with 1 fridge/freezer interior', terms:'Two-bedroom example. Appliance must be empty, defrosted and accessible.',
    usualP:tailored, proposedP:fridgeIncluded },
  { id:'lounge', group:'Sofas', title:'The living room pair',
    note:'One three-seater and the carpet beneath it.',
    basket:'1 three-seater fabric sofa and 1 living-room carpet', terms:'Standard living room and regular fabric sofa. Through lounges and specialist fabrics need a separate quote.',
    usualP:carpet({sofa_3:1,living_room:1}), proposedP:14000 },
  { id:'builders', group:'After builders', title:'One bedroom carpet included',
    note:'With an assessed after-builders clean of £500 or more.',
    basket:'After-builders assessment plus 1 standard bedroom carpet', terms:'The cleaning scope must qualify before adding the carpet. Subject to room size, condition and fabric suitability. We confirm the price in writing.',
    usualP:null, proposedP:null },
  { id:'moving', group:'Move-in', title:'Before the boxes arrive',
    note:'A two-bedroom move-in clean with one bathroom.',
    basket:'2 bedrooms and 1 bathroom, move-in deep clean', terms:'An empty, normally maintained property. Oven and fridge interiors are optional extras.',
    usualP:calculateMoveInQuote(home).totalP, proposedP:22900 },
  { id:'mattresses', group:'Sofas', title:'Two double mattresses',
    note:'Clean both double mattresses in the same visit.',
    basket:'2 double mattresses', terms:'Standard doubles with suitable fabric. Confirm the sides to be cleaned before booking.',
    usualP:carpet({mattress_double:2}), proposedP:9500 },
];

export function savingP(offer: Offer) {
  if (offer.usualP === null || offer.proposedP === null) return 0;
  return Math.max(0, offer.usualP - offer.proposedP);
}

// A trial cannot open unless it has an explicitly approved window. Inclusive
// UK calendar dates avoid one-hour errors around the two daylight saving changes.
const london = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', year:'numeric', month:'2-digit', day:'2-digit',
});
function validDate(day: string) {
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10) === day;
}
export function offerStatus(window: {start:string; end:string; approved:boolean; paused:boolean} | null, at: Date) {
  if (!window?.approved || !validDate(window.start) || !validDate(window.end) || window.start > window.end) return 'draft';
  if (window.paused) return 'paused';
  const parts = london.formatToParts(at);
  const today = ['year','month','day'].map(key => parts.find(p => p.type === key)?.value).join('-');
  return today < window.start ? 'upcoming' : today > window.end ? 'expired' : 'active';
}
