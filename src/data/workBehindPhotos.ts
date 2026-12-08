export interface WbStill { src: string; srcSet?: string; alt: string; caption?: string }

const BASE = '/images/work-behind';
const carpetLane = `${BASE}/carpet-lane`;
export const CARPET_OPENING_PHOTO = {
  src: `${carpetLane}-1080.webp`,
  srcSet: `${carpetLane}-480.webp 480w, ${carpetLane}-720.webp 720w, ${carpetLane}-1080.webp 1080w`,
  alt: 'An extraction tool part-way across a patterned carpet: the lane behind it is clean green, the carpet either side still dull grey with soil',
  caption: 'One pass of hot-water extraction. The green lane is cleaned; the grey either side is still waiting.',
} satisfies WbStill;
export const SOFA_OPENING_PHOTO = {
  src: '/sofa_upholstery/web/gallery/sofa-gallery-10.webp',
  alt: 'An extraction tool part-way across a blue velvet seat cushion; the strip it has passed over is visibly lighter and brighter',
  caption: 'Blue velvet seat, part-way through. The lighter strip is where the tool has already been.',
} satisfies WbStill;
/** The concept's own job photographs, used until a CRM selection replaces them. */
export const WB_PHOTO = {
  heroWide: { src: `${BASE}/hero-action.webp`, alt: 'A VVE Clean technician in uniform pushing an extraction tool across a blue bedroom carpet, leaving clean stripes', caption: 'Our team deep-cleaning a bedroom carpet.' },
  heroPhone: `${BASE}/hero-action-phone.webp`,
  blueBefore: { src: `${BASE}/blue-before.webp`, alt: 'The blue bedroom carpet before cleaning, dull and patchy with debris and dark soiling' },
  blueDuring: { src: `${BASE}/blue-during.webp`, alt: 'Close-up of the extraction tool on the blue carpet, spraying and lifting water' },
  blueAfter: { src: `${BASE}/blue-after.webp`, alt: 'The same blue carpet after cleaning, deep and even in colour with sunlight across it' },
  wasteWater: { src: `${BASE}/waste-water.webp`, alt: "Looking down into the extraction machine's tank, full of grey waste water" },
  jobStairs: { src: `${BASE}/job-stairs.webp`, alt: 'A VVE Clean technician cleaning a stair carpet with a hand tool', caption: 'Stair carpet, one tread at a time.' },
  jobSofa: { src: `${BASE}/job-sofa-hose.webp`, alt: 'A VVE Clean technician kneeling with the extraction hose beside a sofa with its cushions removed', caption: 'Cushions off before the extraction starts.' },
  jobOven: { src: `${BASE}/job-oven.webp`, alt: 'An oven interior, racks and door glass after cleaning', caption: 'The oven is in the price of every move-out clean.' },
  jobOffice: { src: `${BASE}/job-office.webp`, alt: 'An office with a dark blue carpet after cleaning', caption: 'Office carpet after hot-water extraction.' },
  van: { src: `${BASE}/van.webp`, alt: 'The VVE Clean van with extraction machine, vacuums and sprayers laid out beside it' },
} satisfies Record<string, WbStill | string>;

export const WB_PAIRS = {
  carpet: { title: 'Bedroom carpet', body: 'Heavy staining through the middle of the room, lifted by extraction.',
    before: { src: `${BASE}/brown-before.webp`, alt: 'Brown bedroom carpet before cleaning, heavily stained' },
    after: { src: `${BASE}/brown-after.webp`, alt: 'The same brown carpet after cleaning' } },
  sofa: { title: 'Corner sofa', body: 'A dark patch worn into the middle seat. The fabric is checked before treatment.',
    before: { src: `${BASE}/sofa-before.webp`, alt: 'Grey corner sofa before cleaning with a dark patch on the seat' },
    after: { src: `${BASE}/sofa-after.webp`, alt: 'The same grey corner sofa after cleaning' } },
  oven: { title: 'Oven', body: 'Baked-on residue on the door and racks. Cleaning does not repair scratches or wear.',
    before: { src: `${BASE}/oven-before.webp`, alt: 'Oven door and racks before cleaning with baked-on residue' },
    after: { src: `${BASE}/oven-after.webp`, alt: 'The same oven after cleaning' } },
  office: { title: 'Office carpet', body: 'An office carpet we cleaned.',
    before: { src: `${BASE}/office-before.webp`, alt: 'Blue office carpet before cleaning, with dark traffic marks and spill stains' },
    after: { src: `${BASE}/office-after.webp`, alt: 'The same office carpet after hot-water extraction' } },
  shower: { title: 'Shower screen', body: 'Staining along the seal, then the same bath and screen after cleaning.',
    before: { src: `${BASE}/shower-before.webp`, alt: 'Shower screen seal before cleaning with staining along the edge' },
    after: { src: `${BASE}/shower-after.webp`, alt: 'The same shower and bath area after cleaning' } },
};

export const MOVE_IN_PHOTOS = [
  { key: 'movein-kitchen-photo', src: '/images/work-behind/movein-kitchen-640.webp', alt: 'A black kitchen sink and drainer after cleaning', caption: 'Kitchen' },
  { key: 'movein-bathroom-photo', src: '/images/work-behind/eot-shower.webp', alt: 'A curved shower screen and fittings over a bath after cleaning', caption: 'Bathroom' },
  { key: 'movein-carpet-photo', src: '/images/work-behind/carpet-lane-480.webp', alt: 'An extraction tool leaving a clean lane across a soiled carpet', caption: 'Carpets, if you add them' },
];

export const HOME_COMPARISONS = {
  carpet: { sharedKey: 'builtin-carpet-carpet-brown', topic: 'carpet' },
  sofa: { sharedKey: 'builtin-sofa-upholstery-sofa-ba-corner', topic: 'sofa' },
  oven: { sharedKey: 'builtin-end-of-tenancy-eot-oven', topic: 'end-of-tenancy' },
  shower: { sharedKey: 'builtin-end-of-tenancy-eot-shower', topic: 'end-of-tenancy' },
  office: { sharedKey: 'builtin-carpet-carpet-office', topic: 'carpet' },
} as const;
