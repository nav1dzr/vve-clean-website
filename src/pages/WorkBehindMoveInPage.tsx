import { BookingProvider } from '../context/BookingContext';
import QuoteCalculator from '../components/QuoteCalculator';
import { WbDock, WbFooter, WbHeader, WbLink, WbPage, WB_PHONE_DISPLAY, WB_PHONE_HREF } from '../components/workbehind/WbChrome';
import { HIGH_PRIORITY } from '../components/workbehind/wbMedia';
import { GOOGLE_RATING_ARIA_LABEL, GOOGLE_RATING_LABEL, HAS_VERIFIED_RATING } from '../data/googleRating';
import { GOOGLE_READ_REVIEWS_LINK } from '../components/GoogleBrand';
import { BOOKING_REQUEST_NOTE, CONDITIONAL_DEPOSIT_NOTE, VAT_NOTE } from '../data/businessPolicy';
import { computeCarpetPrice } from '../data/carpetPricing';
import { PROPERTY_CARPET_BUNDLE_SCOPE } from '../../shared/carpetBundleScope.js';
import {
  ADDON_PRICES_P, CARPET_ITEM_PRICES_P, CARPET_MIN_BOOKING_P, EOT_CARPET_ADDON_PRICES_P, EOT_CARPET_BUNDLE_P,
  MOVEIN_BASE_PRICES_P, MOVEIN_EXTRA_BATH_P, MOVEIN_EXTRA_WC_P, penceToDisplay as gbp,
} from '../data/pricing';

import '../styles/wb-services.css';

// Move-in Cleaning London in "The Work Behind" design (new page; the homepage
// "Moving in" card used to open the general booking selector). The quote is
// the existing move-in branch of the property-clean calculator, locked with
// mode="move-in": same prices, carpet bundle, sofa extras and booking handoff.
// The worked example below is computed from the live catalogue, never typed.

const SIZES = [
  ['Studio', MOVEIN_BASE_PRICES_P.studio],
  ['1 bedroom', MOVEIN_BASE_PRICES_P.bed1],
  ['2 bedrooms', MOVEIN_BASE_PRICES_P.bed2],
  ['3 bedrooms', MOVEIN_BASE_PRICES_P.bed3],
  ['4+ bedrooms', MOVEIN_BASE_PRICES_P.bed4],
] as const;

// Worked example: a 2-bedroom move-in with the carpet bundle and a 3-seater sofa.
const EXAMPLE = {
  clean: MOVEIN_BASE_PRICES_P.bed2,
  carpets: EOT_CARPET_BUNDLE_P.bed2,
  carpetScope: PROPERTY_CARPET_BUNDLE_SCOPE.bed2,
  sofa: CARPET_ITEM_PRICES_P.sofa_3,
};
const EXAMPLE_TOTAL = EXAMPLE.clean + EXAMPLE.carpets + EXAMPLE.sofa;
// The same carpets booked as a carpet clean on their own, through the carpet engine.
const CARPETS_ALONE_P = Math.round(computeCarpetPrice({ bedroom: 2, hallway: 1 }, 'normal').finalTotal * 100);

// DRAFT scope for owner approval: no move-in inclusion list exists in the
// catalogue yet. Built from the End of Tenancy inclusions, minus the appliance
// interiors that move-in prices as extras. Shown with a "to confirm" marker.
const DRAFT_INCLUDED = [
  'Inside empty cupboards, drawers and wardrobes',
  'Kitchen and bathroom surfaces cleaned and descaled',
  'Accessible internal windows, frames and sills',
  'Skirting boards, doors, handles, switches and sockets',
  'Floors vacuumed and mopped',
  'Products and equipment supplied',
];
const EXTRAS = [
  ['Inside the oven', gbp(ADDON_PRICES_P.oven)],
  ['Inside the fridge or freezer', gbp(ADDON_PRICES_P.fridge)],
  ['Carpets: bedrooms and hallway', `from ${gbp(EOT_CARPET_BUNDLE_P.studio)}`],
  ['Sofa', `from ${gbp(CARPET_ITEM_PRICES_P.sofa_2)}`],
  ['Mattress', `from ${gbp(CARPET_ITEM_PRICES_P.mattress_single)}`],
  ['Exterior windows', gbp(ADDON_PRICES_P.ext_windows)],
  ['Wall marks and scuffs', `${gbp(ADDON_PRICES_P.wall_marks)} a wall`],
  ['Key collection or return', gbp(ADDON_PRICES_P.key_collect)],
] as const;
const PHOTOS = [
  { src: '/images/work-behind/movein-kitchen-640.webp', alt: 'A black kitchen sink and drainer after cleaning', caption: 'Kitchen' },
  { src: '/images/work-behind/eot-shower.webp', alt: 'A curved shower screen and fittings over a bath after cleaning', caption: 'Bathroom' },
  { src: '/images/work-behind/carpet-lane-480.webp', alt: 'An extraction tool leaving a clean lane across a soiled carpet', caption: 'Carpets, if you add them' },
];
const SCHEMA = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.vveclean.co.uk' },
        { '@type': 'ListItem', position: 2, name: 'Move-in Cleaning London', item: 'https://www.vveclean.co.uk/move-in-cleaning-london' },
      ],
    },
    {
      '@type': 'Service',
      name: 'Move-in Cleaning London',
      description: 'A deep clean of a vacant home before you move in, across East and North London, with optional carpet, sofa and appliance cleaning.',
      provider: { '@type': 'LocalBusiness', name: 'VVE Clean', url: 'https://www.vveclean.co.uk', telephone: '+442080502233' },
      areaServed: 'London',
      url: 'https://www.vveclean.co.uk/move-in-cleaning-london',
      offers: SIZES.map(([label, pence]) => ({ '@type': 'Offer', name: `Move-in clean, ${label.toLowerCase()}`, price: String(pence / 100), priceCurrency: 'GBP' })),
    },
  ],
});

function Rating() {
  return HAS_VERIFIED_RATING
    ? <a className="wb-rating" href={GOOGLE_READ_REVIEWS_LINK} target="_blank" rel="noopener noreferrer" aria-label={GOOGLE_RATING_ARIA_LABEL}>{GOOGLE_RATING_LABEL}</a>
    : null;
}

export default function WorkBehindMoveInPage() {
  return (
    <BookingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SCHEMA }} />
      <WbPage>
        <WbHeader ctaHref="#quote-start" />
        <main id="main-content">
          <section className="wbs-open wbs-open--movein" aria-labelledby="wbs-mi-title">
            <div className="wb-w wbs-open__grid">
              <div className="wbs-open__text">
                <h1 id="wbs-mi-title" className="wbo-h1"><span className="wbo-kick">Move-in cleaning London</span> Clean before the boxes arrive.</h1>
                <p className="wbo-price wbs-ink-price">Studio {gbp(MOVEIN_BASE_PRICES_P.studio)} · 2 bedrooms {gbp(MOVEIN_BASE_PRICES_P.bed2)}</p>
                <ul className="wbs-strip" aria-label="Rooms from our property cleans">
                  {PHOTOS.map((photo, index) => <li key={photo.src}><img src={photo.src} alt={photo.alt} {...(index === 0 ? HIGH_PRIORITY : {})} decoding="async" /><span>{photo.caption}</span></li>)}
                </ul>
                <div className="wbs-receipt" role="group" aria-labelledby="wbs-mi-example">
                  <p className="wbs-receipt__h" id="wbs-mi-example">Example: a 2-bedroom flat</p>
                  <table>
                    <tbody>
                      <tr><th scope="row">Move-in clean, 1 bathroom</th><td>{gbp(EXAMPLE.clean)}</td></tr>
                      <tr><th scope="row">Carpets: {EXAMPLE.carpetScope.toLowerCase()}</th><td>{gbp(EXAMPLE.carpets)}</td></tr>
                      <tr><th scope="row">3-seater sofa</th><td>{gbp(EXAMPLE.sofa)}</td></tr>
                    </tbody>
                    <tfoot><tr><th scope="row">Total</th><td>{gbp(EXAMPLE_TOTAL)}</td></tr></tfoot>
                  </table>
                  <p className="wbs-receipt__note">Carpets added to a move-in clean use property-clean rates: {gbp(EOT_CARPET_ADDON_PRICES_P.bedroom)} a bedroom and {gbp(EOT_CARPET_ADDON_PRICES_P.hallway)} the hallway. Booked as a carpet clean on its own, the same rooms come to {gbp(CARPETS_ALONE_P)}. A sofa keeps its usual price, and the {gbp(CARPET_MIN_BOOKING_P)} carpet and sofa minimum does not apply.</p>
                </div>
                <div className="wb-acts"><WbLink className="wb-btn" href="#quote-start">Get my price</WbLink><Rating /></div>
              </div>
            </div>
          </section>

          <section className="wb-sec" id="included" aria-labelledby="wbs-mi-included">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wbs-mi-included">What the clean covers <span className="wbs-confirm-tag">Wording to confirm</span></h2>
                <p className="wb-sub">Priced for a normally maintained, vacant property with one bathroom. Extra bathroom +{gbp(MOVEIN_EXTRA_BATH_P)}, extra WC +{gbp(MOVEIN_EXTRA_WC_P)}. {VAT_NOTE}</p>
                <ul className="wbo-ticks wbs-included">{DRAFT_INCLUDED.map(item => <li key={item}>{item}</li>)}</ul>
              </div>
              <div>
                <h3 className="wbs-h3">Add in the calculator</h3>
                <ul className="wbs-extras">{EXTRAS.map(([name, price]) => <li key={name}><span>{name}</span><span>{price}</span></li>)}</ul>
                <table className="wbs-sizes">
                  <caption className="wbs-h3">Move-in prices</caption>
                  <tbody>{SIZES.map(([label, pence]) => <tr key={label}><th scope="row">{label}</th><td>{gbp(pence)}</td></tr>)}</tbody>
                </table>
              </div>
            </div>
          </section>

          <div className="wb-legacy"><QuoteCalculator mode="move-in" /></div>

          <section className="wb-sec wb-sec--carpet" aria-labelledby="wbs-mi-steps">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-mi-steps">From request to confirmed visit</h2>
              <ol className="wb-steps">
                <li><b>1</b><h3>Send your request</h3><p>Choose your property, extras and a time. No payment is taken.</p></li>
                <li><b>2</b><h3>We agree the job</h3><p>We confirm the work, price and arrival time with you.</p></li>
                <li><b>3</b><h3>We confirm by email</h3><p>{CONDITIONAL_DEPOSIT_NOTE}</p></li>
              </ol>
              <p className="wb-sub" style={{ marginTop: 32 }}>{BOOKING_REQUEST_NOTE}</p>
              <div className="wb-acts"><WbLink className="wb-btn" href="#quote-start">Get my price</WbLink></div>
              <a className="wb-last__tel" href={WB_PHONE_HREF}>{WB_PHONE_DISPLAY}</a>
            </div>
          </section>
        </main>
        <WbFooter />
        {/* The calculator opens on a priced 2-bedroom default, so the dock offers the price, then steps aside for the quote's own request button. */}
        <WbDock quoteHref="#quote-start" watch="#quote" />
      </WbPage>
    </BookingProvider>
  );
}
