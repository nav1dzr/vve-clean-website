// Each opening offers a practical starting point. These are possible visits,
// never evidence of a previous job, a building type or unrestricted coverage.
export const localRoutes = {
  tenancy: { to: '/end-of-tenancy-cleaning-london#quote', label: 'Price a move-out clean' },
  carpet: { to: '/carpet-cleaning-london#quote-start', label: 'Choose carpet areas' },
  sofa: { to: '/sofa-cleaning-london#quote-start', label: 'Choose a sofa size' },
  combined: { to: '/carpet-cleaning-london#quote-start', label: 'Price carpets and sofas' },
  move: { to: '/move-in-cleaning-london#quote-start', label: 'Price a move-in clean' },
  office: { to: '/commercial#enquiry', label: 'Request a site visit' },
};

type Guide = {
  scene: 'terraces' | 'mixed' | 'flats';
  lead: string;
  focus: keyof typeof localRoutes;
};

export const AREA_GUIDES: Record<string, Guide> = {
  islington: { scene: 'terraces', lead: 'Handing back the keys? Compare a full clean, including the oven, with a shorter list from your inventory.', focus: 'tenancy' },
  stratford: { scene: 'flats', lead: 'Moving out of a flat? Add a separate WC and carpet cleaning room by room to your handover quote.', focus: 'tenancy' },
  hackney: { scene: 'mixed', lead: 'Just the bedrooms or the whole flat? Price each carpeted room and see what the hallway adds.', focus: 'carpet' },
  shoreditch: { scene: 'mixed', lead: 'Choose rooms for a home clean. For a studio or office, tell us your floor area and when the space is free.', focus: 'office' },
  walthamstow: { scene: 'terraces', lead: 'Cleaning upstairs too? Count bedrooms, stair flights and landings in one carpet visit.', focus: 'carpet' },
  'bethnal-green': { scene: 'mixed', lead: 'Moving in before the furniture arrives? Choose your rooms, then add the oven or fridge if needed.', focus: 'move' },
  dalston: { scene: 'mixed', lead: 'Start with the number of seats. Add an armchair or a bedroom carpet to the same visit.', focus: 'sofa' },
  'stoke-newington': { scene: 'terraces', lead: 'The sofa and the stairs can share a visit. See their combined price before choosing a date.', focus: 'combined' },
  bow: { scene: 'terraces', lead: 'Only a few items left on the checkout list? Pick the tasks you need or price the whole property.', focus: 'tenancy' },
  'finsbury-park': { scene: 'mixed', lead: 'In a shared house? Price the bedroom carpets on their own or include the communal stairs and landing.', focus: 'carpet' },
  angel: { scene: 'terraces', lead: 'Working around a key handover? Use the inventory to choose what needs cleaning before the agent arrives.', focus: 'tenancy' },
  camden: { scene: 'terraces', lead: 'Choose your rooms for a clean in NW1. For another postcode, check availability with us first.', focus: 'move' },
  tottenham: { scene: 'mixed', lead: 'Combine carpets and upholstery in one visit. Add each room and the seats you’d like cleaned.', focus: 'combined' },
  'canary-wharf': { scene: 'flats', lead: 'Get a price for your flat or arrange an office visit around reception hours and lift access.', focus: 'office' },
};
