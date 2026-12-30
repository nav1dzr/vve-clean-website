import { Link } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import FaqSchema from '../components/FaqSchema';
import { WbDock, WbFooter, WbHeader, WbPage } from '../components/workbehind/WbChrome';
import { BUILDERS_BUDGET_GUIDE, BUILDERS_GUIDE_HREF, BUILDERS_QUOTE_HREF, formatBuildersRange } from '../../shared/afterBuildersGuide.js';
import { CONDITIONAL_DEPOSIT_NOTE, VAT_NOTE } from '../data/businessPolicy';
import { PRICING_FAQS } from '../data/pricingContent';
import { COMMERCIAL_RATES } from '../data/commercialContent';
import { MOVE_IN_CARPETS_ALONE_P, MOVE_IN_EXAMPLE, MOVE_IN_EXAMPLE_TOTAL_P, MOVE_IN_INCLUDED } from '../data/moveInContent';
import {
  ADDON_PRICES_P, CARPET_BUNDLE_BANDS, CARPET_ITEM_PRICES_P, CARPET_MIN_BOOKING_P, COMMERCIAL_REGULAR_MIN_CHARGE_P,
  EOT_BASE_PRICES_P, EOT_CARPET_BUNDLE_P, EOT_EXTRA_BATH_P, EOT_EXTRA_WC_P, EOT_GUARANTEE_HOURS, EOT_TAILORED_START_PRICES_P,
  GARDEN_SERVICES_FROM_P, GARDEN_SERVICES_MIN_P, MOVEIN_BASE_PRICES_P, MOVEIN_EXTRA_BATH_P, MOVEIN_EXTRA_WC_P,
  PRESSURE_WASHING_FROM_P, STAIRS_EXTRA_P, STAIRS_FIRST_P, WINDOW_CLEANING_FROM_P, WINDOW_CLEANING_MIN_P, WINDOW_CLEANING_SCOPE,
  calculateEotCarpetPackage, calculateEotQuote, computeCarpetPrice, penceToDisplay as gbp,
} from '../data/pricing';
import '../styles/wb-services.css';

// Pricing in "The Work Behind" design: one page a customer can use on a
// phone. A service picker at the top (sticky while scrolling), then one
// section per service with the minimum beside the prices, what is included,
// the paid extras, a worked example and a direct link to the right
// calculator. Every amount is read from the live catalogue; every example is
// computed by the same pricing functions the calculators use.

const SIZES = [['studio', 'Studio'], ['bed1', '1 bedroom'], ['bed2', '2 bedrooms'], ['bed3', '3 bedrooms'], ['bed4', '4 bedrooms']] as const;
const MIN = gbp(CARPET_MIN_BOOKING_P);

// Worked examples, each from the calculators' own functions.
const EOT_WC_EXAMPLE = calculateEotQuote({ size: 'bed2', package: 'complete', isHouse: false, extraBathrooms: 0, extraWcs: 1, rooms: [], carpetRoomIds: [] });
const CARPET_ROOM_ALONE = computeCarpetPrice({ bedroom: 1 }, 'normal');
const SOFA_ALONE = computeCarpetPrice({ sofa_2: 1 }, 'normal');
const EOT_CARPET_ROOMS = ['bedroom', 'living_room', 'hallway'].map(addonKey => ({ id: addonKey, addonKey, floor: '' }));
const EOT_CARPET_EXAMPLE = calculateEotCarpetPackage(EOT_CARPET_ROOMS, EOT_CARPET_ROOMS.map(room => room.id));
const BANDS = [...CARPET_BUNDLE_BANDS].filter(band => band.amountP > 0).sort((a, b) => a.minItems - b.minItems);
const FLAT = BUILDERS_BUDGET_GUIDE[0];

const SERVICES = [
  { id: 'eot', name: 'End of tenancy', hint: `Studio from ${gbp(EOT_BASE_PRICES_P.studio)}` },
  { id: 'move-in', name: 'Move-in', hint: `Studio ${gbp(MOVEIN_BASE_PRICES_P.studio)}` },
  { id: 'carpets', name: 'Carpets', hint: `Bedroom ${gbp(CARPET_ITEM_PRICES_P.bedroom)} · ${MIN} minimum` },
  { id: 'sofas', name: 'Sofas', hint: `2-seater ${gbp(CARPET_ITEM_PRICES_P.sofa_2)} · ${MIN} minimum` },
  { id: 'after-builders', name: 'After builders', hint: 'Written quote' },
  { id: 'commercial', name: 'Commercial', hint: `From ${gbp(COMMERCIAL_REGULAR_MIN_CHARGE_P)} a visit` },
  { id: 'other', name: 'Windows and outside', hint: `Windows from ${gbp(WINDOW_CLEANING_FROM_P)}` },
];

const EOT_EXTRAS = [
  ['Carpet cleaning, per area', 'priced in the quote'],
  ['Sofa', `from ${gbp(CARPET_ITEM_PRICES_P.sofa_2)}`],
  ['Exterior windows', gbp(ADDON_PRICES_P.ext_windows)],
  ['Wall marks and scuffs', `${gbp(ADDON_PRICES_P.wall_marks)} a wall`],
  ['Key collection or return', gbp(ADDON_PRICES_P.key_collect)],
  ['Rubbish removal, small load', gbp(ADDON_PRICES_P.rubbish)],
] as const;
const MOVE_IN_EXTRAS = [
  ['Inside the oven', gbp(ADDON_PRICES_P.oven)],
  ['Inside the fridge or freezer', gbp(ADDON_PRICES_P.fridge)],
  ['Carpets: bedrooms and hallway', `from ${gbp(EOT_CARPET_BUNDLE_P.studio)}`],
  ['Sofa', `from ${gbp(CARPET_ITEM_PRICES_P.sofa_2)}`],
  ['Exterior windows', gbp(ADDON_PRICES_P.ext_windows)],
  ['Key collection or return', gbp(ADDON_PRICES_P.key_collect)],
] as const;

function Rows({ rows, min }: { rows: readonly (readonly [string, string])[]; min?: string }) {
  return (
    <table className="wbp-table">
      <tbody>
        {min && <tr className="wbp-min"><th scope="row">Minimum visit</th><td>{min}</td></tr>}
        {rows.map(([label, price]) => <tr key={label}><th scope="row">{label}</th><td>{price}</td></tr>)}
      </tbody>
    </table>
  );
}

function Example({ title, lines, total, note }: { title: string; lines: readonly (readonly [string, string])[]; total: string; note?: string }) {
  return (
    <div className="wbs-receipt wbp-example">
      <p className="wbs-receipt__h">{title}</p>
      <table>
        <tbody>{lines.map(([label, price]) => <tr key={label}><th scope="row">{label}</th><td>{price}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">You pay</th><td>{total}</td></tr></tfoot>
      </table>
      {note && <p className="wbs-receipt__note">{note}</p>}
    </div>
  );
}

function Section({ id, title, lead, children, cta, ctaTo, tone }: { id: string; title: string; lead: string; children: React.ReactNode; cta: string; ctaTo: string; tone?: 'mist' }) {
  return (
    <section className={`wb-sec wbp-sec${tone ? ` wb-sec--${tone}` : ''}`} id={id} aria-labelledby={`wbp-${id}`}>
      <div className="wb-w">
        <h2 className="wb-h2" id={`wbp-${id}`}>{title}</h2>
        <p className="wb-sub">{lead}</p>
        <div className="wbp-cols">{children}</div>
        <div className="wb-acts wbp-cta"><Link className="wb-btn" to={ctaTo}>{cta}</Link><a className="wbp-top" href="#services">All services</a></div>
      </div>
    </section>
  );
}

export default function WorkBehindPricingPage() {
  return (
    <BookingProvider>
      <FaqSchema items={PRICING_FAQS} />
      <WbPage>
        <WbHeader ctaHref="/#quote" />
        <main id="main-content">
          <section className="wbs-open wbs-open--movein" aria-labelledby="wbp-title">
            <div className="wb-w">
              <h1 id="wbp-title" className="wbo-h1"><span className="wbo-kick">Cleaning prices London</span> What you’ll actually pay.</h1>
              <p className="wbs-open__sub wbp-sub">Pick your service. Each one shows the minimum beside the prices, what is included, what costs extra and a worked example. {VAT_NOTE}</p>
            </div>
          </section>

          <nav className="wbp-nav" id="services" aria-label="Services on this page">
            <div className="wb-w">
              <ul>{SERVICES.map(service => <li key={service.id}><a href={`#${service.id}`}><b>{service.name}</b><span>{service.hint}</span></a></li>)}</ul>
            </div>
          </nav>

          <Section id="eot" title="End of tenancy" cta="Open the End of Tenancy calculator" ctaTo="/end-of-tenancy-cleaning-london#quote"
            lead="Complete is the full move-out clean. Prices are for a vacant, normally maintained flat with one bathroom; a house or maisonette is priced in the calculator.">
            <div>
              <table className="wbp-table wbp-table--3">
                <thead><tr><th scope="col">Flat</th><th scope="col">Complete</th><th scope="col">Tailored from</th></tr></thead>
                <tbody>{SIZES.map(([key, label]) => <tr key={key}><th scope="row">{label}</th><td>{gbp(EOT_BASE_PRICES_P[key])}</td><td>{gbp(EOT_TAILORED_START_PRICES_P[key])}</td></tr>)}</tbody>
              </table>
              <p className="wb-cap">Extra bathroom +{gbp(EOT_EXTRA_BATH_P)}. Extra WC +{gbp(EOT_EXTRA_WC_P)}. 5+ bedrooms: individual quote.</p>
              <h3 className="wbs-h3 wbp-h3">Complete includes</h3>
              <p className="wbp-text">Oven, hob and extractor; appliance interiors; cupboards, drawers and wardrobes; kitchen and bathroom cleaning; internal windows; standard vacuuming and mopping. Report missed agreed work within {EOT_GUARANTEE_HOURS / 24} days for one covered re-clean.</p>
              <h3 className="wbs-h3 wbp-h3">Tailored includes</h3>
              <p className="wbp-text">A standard oven, hob and extractor clean, kitchen and bathroom surfaces, internal windows, vacuuming and suitable floor mopping. Other appliance interiors and inside cupboards, drawers and wardrobes are optional additions.</p>
            </div>
            <div>
              <h3 className="wbs-h3">Paid extras</h3>
              <ul className="wbs-extras">{EOT_EXTRAS.map(([name, price]) => <li key={name}><span>{name}</span><span>{price}</span></li>)}</ul>
              <p className="wb-cap">Carpets added to the clean: a bedroom, living room and hallway cost {gbp(EOT_CARPET_EXAMPLE.chargedP)} together.</p>
              <Example title="Example: 2-bedroom flat with a separate WC" total={gbp(EOT_WC_EXAMPLE.totalP)}
                lines={[['Complete clean, 2 bedrooms, 1 bathroom', gbp(EOT_WC_EXAMPLE.basePriceP)], ['Extra WC', `+${gbp(EOT_WC_EXAMPLE.wcsAddP)}`]]} />
            </div>
          </Section>

          <Section id="move-in" tone="mist" title="Move-in" cta="Open the Move-in calculator" ctaTo="/move-in-cleaning-london#quote-start"
            lead={`A deep clean before you move in. Priced for a normally maintained, vacant property with one bathroom. Extra bathroom +${gbp(MOVEIN_EXTRA_BATH_P)}, extra WC +${gbp(MOVEIN_EXTRA_WC_P)}.`}>
            <div>
              <Rows rows={SIZES.map(([key, label]) => [label, gbp(MOVEIN_BASE_PRICES_P[key])] as const)} />
              <h3 className="wbs-h3 wbp-h3">Every move-in clean includes</h3>
              <ul className="wbo-ticks">{MOVE_IN_INCLUDED.map(item => <li key={item}>{item}</li>)}</ul>
            </div>
            <div>
              <h3 className="wbs-h3">Paid extras</h3>
              <ul className="wbs-extras">{MOVE_IN_EXTRAS.map(([name, price]) => <li key={name}><span>{name}</span><span>{price}</span></li>)}</ul>
              <Example title="Example: a 2-bedroom flat" total={gbp(MOVE_IN_EXAMPLE_TOTAL_P)}
                lines={[['Move-in clean, 1 bathroom', gbp(MOVE_IN_EXAMPLE.clean)], [`Carpets: ${MOVE_IN_EXAMPLE.carpetScope.toLowerCase()}`, gbp(MOVE_IN_EXAMPLE.carpets)], ['3-seater sofa', gbp(MOVE_IN_EXAMPLE.sofa)]]}
                note={`Carpets added to a move-in clean use property-clean rates; booked on their own the same rooms cost ${gbp(MOVE_IN_CARPETS_ALONE_P)}. The ${MIN} carpet and sofa minimum does not apply.`} />
            </div>
          </Section>

          <Section id="carpets" title="Carpets" cta="Open the Carpet calculator" ctaTo="/carpet-cleaning-london#quote-start"
            lead={`Choose your rooms. The ${MIN} visit minimum is shared with sofas and mattresses booked the same visit.`}>
            <div>
              <Rows min={MIN} rows={[
                ['Bedroom', gbp(CARPET_ITEM_PRICES_P.bedroom)], ['Living or dining room', gbp(CARPET_ITEM_PRICES_P.living_room)],
                ['Large or through lounge', gbp(CARPET_ITEM_PRICES_P.large_lounge)], ['Hallway', gbp(CARPET_ITEM_PRICES_P.hallway)],
                ['Landing', gbp(CARPET_ITEM_PRICES_P.landing)], ['Stairs, first flight', gbp(STAIRS_FIRST_P)], ['Stairs, each extra flight', gbp(STAIRS_EXTRA_P)],
                ['Rug', 'add-on, photo quote'],
              ]} />
            </div>
            <div>
              <h3 className="wbs-h3">Bundle savings</h3>
              {import.meta.env.VITE_OFFERS_PREVIEW==='draft' && <>
                {computeCarpetPrice({bedroom:1,hallway:1},'normal').finalTotal===CARPET_ROOM_ALONE.finalTotal &&
                  <p className="wbp-text">One bedroom carpet and a hallway together cost the same as a bedroom on its own at the {MIN} minimum, in standard condition.</p>}
                <Link className="wb-link" to="/offers?service=Carpets">Preview carpet offers</Link>
              </>}
              <p className="wbp-text">{BANDS.map(band => `${gbp(band.amountP)} off ${band.minItems}+ items`).join(', ')}. Carpets and upholstery count together. The minimum still applies, and offers are not combined.</p>
              <Example title="Example: one bedroom on its own" total={gbp(Math.round(CARPET_ROOM_ALONE.finalTotal * 100))}
                lines={[['Bedroom', gbp(CARPET_ITEM_PRICES_P.bedroom)], ['Raised to the visit minimum', MIN]]} />
            </div>
          </Section>

          <Section id="sofas" tone="mist" title="Sofas and upholstery" cta="Open the Sofa calculator" ctaTo="/sofa-cleaning-london#quote-start"
            lead={`Prices per item, fabric upholstery only. The ${MIN} visit minimum is shared with carpets booked the same visit.`}>
            <div>
              <Rows min={MIN} rows={[
                ['Armchair', gbp(CARPET_ITEM_PRICES_P.armchair)], ['2-seater sofa', gbp(CARPET_ITEM_PRICES_P.sofa_2)], ['3-seater sofa', gbp(CARPET_ITEM_PRICES_P.sofa_3)],
                ['Corner sofa', `from ${gbp(CARPET_ITEM_PRICES_P.sofa_corner)}`], ['Mattress, single', gbp(CARPET_ITEM_PRICES_P.mattress_single)],
                ['Mattress, double', gbp(CARPET_ITEM_PRICES_P.mattress_double)], ['Mattress, king-size', gbp(CARPET_ITEM_PRICES_P.mattress_king)],
              ]} />
            </div>
            <div>
              <h3 className="wbs-h3">Before we clean</h3>
              <p className="wbp-text">We test the fabric and dye first. For delicate materials or an unknown fabric, send a photo first.</p>
              <Example title="Example: a 2-seater sofa on its own" total={gbp(Math.round(SOFA_ALONE.finalTotal * 100))}
                lines={[['2-seater sofa', gbp(CARPET_ITEM_PRICES_P.sofa_2)], ['Raised to the visit minimum', MIN]]} />
            </div>
          </Section>

          <Section id="after-builders" title="After builders" cta="Get an after-builders quote" ctaTo={BUILDERS_QUOTE_HREF}
            lead="An assessed, written quote. These guide budgets help you plan; we agree the cleaning list and final price before you book.">
            <div>
              <table className="wbp-table wbp-table--3">
                <caption className="wbp-caption">{FLAT.label}</caption>
                <thead><tr><th scope="col">Light</th><th scope="col">Standard</th><th scope="col">Deep sparkle</th></tr></thead>
                <tbody><tr><td>{formatBuildersRange(FLAT.light)}</td><td>{formatBuildersRange(FLAT.standard)}</td><td>{formatBuildersRange(FLAT.deep)}</td></tr></tbody>
              </table>
              <Link className="wb-link" to={BUILDERS_GUIDE_HREF}>Guide for every property size</Link>
            </div>
            <div>
              <h3 className="wbs-h3">Paid extras</h3>
              <ul className="wbs-extras">
                <li><span>Driveway, patio and paths</span><span>from {gbp(PRESSURE_WASHING_FROM_P)}</span></li>
                <li><span>Exterior windows</span><span>from {gbp(WINDOW_CLEANING_FROM_P)}</span></li>
                <li><span>Carpet and sofa cleaning</span><span>per room or item</span></li>
              </ul>
            </div>
          </Section>

          <Section id="commercial" tone="mist" title="Commercial" cta="Send your requirements" ctaTo="/commercial#enquiry"
            lead="Rates depend on size, frequency, access and the agreed task list. We visit first, free of charge, then send a fixed written quote.">
            <div>
              <table className="wbp-table">
                <tbody>{COMMERCIAL_RATES.map(([label, rate, note]) => <tr key={label}><th scope="row">{label}{note && <small>{note}</small>}</th><td>{rate}</td></tr>)}</tbody>
              </table>
            </div>
            <div>
              <h3 className="wbs-h3">Commercial carpets</h3>
              <p className="wbp-text">Priced from the floor area, access, carpet and condition, with a written quote after a site visit.</p>
              <Link className="wb-link" to="/commercial-carpet-cleaning-london">Commercial carpet cleaning</Link>
            </div>
          </Section>

          <Section id="other" title="Windows and outside" cta="Ask about these" ctaTo="/contact"
            lead="Quoted to the work after we see it. Each has a minimum when booked on its own.">
            <div>
              <Rows rows={[
                ['Window cleaning', `from ${gbp(WINDOW_CLEANING_FROM_P)}, ${gbp(WINDOW_CLEANING_MIN_P)} minimum`],
                ['Pressure washing', `from ${gbp(PRESSURE_WASHING_FROM_P)}`],
                ['Garden services', `from ${gbp(GARDEN_SERVICES_FROM_P)}, ${gbp(GARDEN_SERVICES_MIN_P)} minimum`],
              ]} />
            </div>
            <div><p className="wbp-text">{WINDOW_CLEANING_SCOPE}</p></div>
          </Section>

          <section className="wb-sec wb-sec--carpet" aria-labelledby="wbp-next">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbp-next">What happens next</h2>
              <ol className="wb-steps">
                <li><b>1</b><h3>Request your time</h3><p>Choose your service and preferred time. Sending the request is free.</p></li>
                <li><b>2</b><h3>Agree the details</h3><p>We confirm availability, the work included and the full price, including any access costs.</p></li>
                <li><b>3</b><h3>Confirm your visit</h3><p>{CONDITIONAL_DEPOSIT_NOTE} Look out for our booking confirmation by email.</p></li>
              </ol>
              <p className="wb-cap" style={{ color: '#d5e2f5', marginTop: 24 }}>Parking and any Congestion Charge are shown separately and agreed with you. Heavy soiling, mould, excessive rubbish, contamination or strong odours need a photo review and an agreed scope before work starts.</p>
            </div>
          </section>

          <section className="wb-sec" id="faq" aria-labelledby="wbp-faq">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbp-faq">Questions</h2>
              <div className="wb-faq">{PRICING_FAQS.map(faq => <details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div>
            </div>
          </section>
        </main>
        <WbFooter />
        <WbDock quoteHref="/#quote" />
      </WbPage>
    </BookingProvider>
  );
}
