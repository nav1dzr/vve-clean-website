// Local area landing page data — 15 areas, each carrying only facts that are
// actually true today:
//
//   - `postcodes` are drawn ONLY from COVERAGE_POSTCODES (../../shared/
//     pricingCatalogue.js — the single canonical coverage list also used to
//     price every booking). An area with no code in that list gets an empty
//     array rather than a guessed postcode — see Highgate below.
//   - `neighbourAreas` are drawn ONLY from the names already published in
//     Areas.tsx / AreaMarquee.tsx (existing site-wide coverage lists).
//   - `jobNotes` are true, one-line job notes ("three-bed terrace, E17, end
//     of tenancy") with no invented outcome. Empty until the owner supplies
//     one — never fabricated to fill the slot.
//
// Reviews and tagged job photos are NOT stored here: AreaProofSection matches
// them dynamically against REVIEWS (../data/reviews) and the gallery/carpet
// manifests via matchesArea (../lib/areaMatch), so a new tagged review or
// photo becomes visible the moment it's added — no code change needed.
//
// See docs/LOCATION_PAGES_ASSESSMENT.md for why these pages previously
// weren't published, and its addendum for why they are now.

export interface AreaInfo {
  slug: string;
  name: string;
  postcodes: string[];
  neighbourAreas: string[];
  jobNotes?: string[];
  /** Practical advice, never a claim of a past job or a local restriction. */
  planningNote?: string;
  coverageConfirmed?: boolean;
}

export const AREAS: AreaInfo[] = [
  {
    slug: 'islington',
    planningNote: 'If you’re moving out, tell us when the keys are due back and which appliances the inventory covers. We can check the cleaning list before you choose a date.',
    name: 'Islington',
    postcodes: ['N1', 'N5', 'N7'],
    neighbourAreas: ['Angel', 'Highbury', 'Holloway', 'Finsbury Park'],
  },
  {
    slug: 'stratford',
    planningNote: 'If your flat has a separate WC, select it separately from the bathrooms. For a managed building, let us know if a lift or loading space needs booking.',
    name: 'Stratford',
    postcodes: ['E15', 'E20'],
    neighbourAreas: ['Bow', 'Hackney Wick', 'Leyton', 'Homerton'],
  },
  {
    slug: 'hackney',
    planningNote: 'Cleaning carpets after a move? Count the bedrooms, living rooms and hallways separately. Tell us about any furniture still in place so we can plan access.',
    name: 'Hackney',
    postcodes: ['E8', 'E9'],
    neighbourAreas: ['Dalston', 'London Fields', 'Homerton', 'Clapton'],
  },
  {
    slug: 'shoreditch',
    planningNote: 'For a workplace, send the floor area and the hours we can get in. For a home, choose the rooms and extras you need in the price calculator.',
    name: 'Shoreditch',
    postcodes: ['E1', 'E2'],
    neighbourAreas: ['Hoxton', 'Old Street', 'Bethnal Green', 'Whitechapel'],
  },
  {
    slug: 'walthamstow',
    planningNote: 'For stairs and landings, count each flight and each landing separately. If the layout is unusual, a photo helps us check the price before the visit.',
    name: 'Walthamstow',
    postcodes: ['E17'],
    neighbourAreas: ['Leyton', 'Tottenham', 'Clapton'],
  },
  {
    slug: 'bethnal-green',
    planningNote: 'For a move-in clean, let us know whether the cupboards will be empty. Select inside the oven and fridge separately if you need those cleaned too.',
    name: 'Bethnal Green',
    postcodes: ['E2'],
    neighbourAreas: ['Shoreditch', 'Whitechapel', 'London Fields', 'Hackney'],
  },
  {
    slug: 'dalston',
    planningNote: 'For a sofa clean, choose the closest seat count. Send a photo of any chaise, removable sections or delicate fabric so we can check the treatment.',
    name: 'Dalston',
    postcodes: ['E8'],
    neighbourAreas: ['Hackney', 'Stoke Newington', 'London Fields', 'Hoxton'],
  },
  {
    slug: 'stoke-newington',
    planningNote: 'Carpets and fabric upholstery can share a visit. Choose both in the calculator to see your combined price and the single visit minimum.',
    name: 'Stoke Newington',
    postcodes: ['N16'],
    neighbourAreas: ['Dalston', 'Clapton', 'Finsbury Park'],
  },
  {
    slug: 'bow',
    planningNote: 'If you’re handing back a rented flat, check the inventory for appliance interiors. Compare the Complete and Tailored options before adding extras.',
    name: 'Bow',
    postcodes: ['E3'],
    neighbourAreas: ['Mile End', 'Hackney Wick', 'Poplar', 'Stratford'],
  },
  {
    slug: 'finsbury-park',
    planningNote: 'For a shared property, list which private rooms and shared spaces you need cleaned. Include the stair flights and any key collection arrangements.',
    name: 'Finsbury Park',
    postcodes: ['N4'],
    neighbourAreas: ['Stoke Newington', 'Highbury', 'Crouch End', 'Holloway'],
  },
  {
    slug: 'angel',
    planningNote: 'If an agent is providing the keys, tell us when we can collect and return them. Share any checkout deadline before we confirm the visit.',
    name: 'Angel',
    postcodes: ['N1'],
    neighbourAreas: ['Islington', 'Highbury', 'Old Street'],
  },
  {
    slug: 'camden',
    planningNote: 'For a property outside NW1, send your full postcode first. If a parking permit or timed loading bay is available, let us know when you request a visit.',
    name: 'Camden',
    postcodes: ['NW1'],
    neighbourAreas: ['Islington', 'Holloway'],
  },
  {
    slug: 'highgate',
    planningNote: 'Send the full postcode, the service and the size of the job. We’ll check travel and access before suggesting a date or agreeing a price.',
    name: 'Highgate',
    // Highgate's own postcode (N6) isn't in the canonical coverage list
    // today — left empty rather than asserting coverage of a code that
    // hasn't actually been confirmed. The page still stands on its real
    // neighbouring covered areas below.
    postcodes: [],
    coverageConfirmed: false,
    neighbourAreas: ['Crouch End', 'Camden', 'Holloway'],
  },
  {
    slug: 'tottenham',
    planningNote: 'For a combined carpet and sofa clean, list the rooms and seats. Let us know which item has a mark and send a photo if you can.',
    name: 'Tottenham',
    postcodes: ['N15', 'N17'],
    neighbourAreas: ['Walthamstow', 'Wood Green'],
  },
  {
    slug: 'canary-wharf',
    planningNote: 'For a flat or office, tell us if reception needs advance notice. If there’s a goods lift or loading bay, let us know about any booking times.',
    name: 'Canary Wharf',
    postcodes: ['E14'],
    neighbourAreas: ['Poplar', 'Limehouse'],
  },
];

export const AREAS_BY_SLUG: Record<string, AreaInfo> = Object.fromEntries(
  AREAS.map((area) => [area.slug, area]),
);
