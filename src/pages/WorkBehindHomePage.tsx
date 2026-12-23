import { useState } from 'react';
import { OutwardPostcodeCheck } from '../components/workbehind/PostcodeChecks';
import { Link } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import FAQ from '../components/FAQ';
import QuickQuote from '../components/workbehind/QuickQuote';
import { HOME_COMPARISONS, WB_PAIRS } from '../data/workBehindPhotos';
import { usePositionPair, usePositionStill } from '../components/workbehind/usePositionStill';
import { WbDock, WbFooter, WbHeader, WbLink, WbPage, WB_PHONE_DISPLAY, WB_PHONE_HREF, WB_WHATSAPP_HREF } from '../components/workbehind/WbChrome';
import { HIGH_PRIORITY, WB_PHOTO, useHomeHeroPhoto, useHomeServicePhoto, type WbStill } from '../components/workbehind/wbMedia';
import {
  CARPET_ITEM_PRICES_P, CARPET_MIN_BOOKING_P, STAIRS_FIRST_P, EOT_BASE_PRICES_P, EOT_GUARANTEE_HOURS,
  MOVEIN_BASE_PRICES_P, COMMERCIAL_REGULAR_MIN_CHARGE_P, COMMERCIAL_COMMUNAL_FROM_P, COMMERCIAL_ONCEOFF_MIN_CHARGE_P,
  COMMERCIAL_EOL_FROM_P, COVERAGE_POSTCODES, penceToDisplay as gbp,
} from '../data/pricing';
import { BUILDERS_BUDGET_GUIDE } from '../../shared/afterBuildersGuide.js';
import { CONDITIONAL_DEPOSIT_NOTE, RESCHEDULING_NOTICE, VAT_NOTE } from '../data/businessPolicy';
import { REVIEWS } from '../data/reviews';
import { AREAS } from '../data/areas';
import { OFFERS } from '../data/weeklyOffers';
import GoogleBadge from '../components/GoogleBadge';

// Homepage in "The Work Behind" design, following the owner's concept ZIP
// section by section. Every price is read from the live catalogue and every
// claim from an existing approved source, so nothing here can drift from the
// quote or the booking request.
const GUARANTEE_DAYS = EOT_GUARANTEE_HOURS / 24;
const BUILDERS_FLAT = BUILDERS_BUDGET_GUIDE.find(row => row.key === 'flat_1_2')!;
const QUOTED = ['Ahmad B.', 'Marcin P.', 'Sam M.'];
const NEIGHBOURHOODS = [...AREAS].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

function Photo({ still }: { still: WbStill }) {
  return <img src={still.src} srcSet={still.srcSet} alt={still.alt} loading="lazy" decoding="async" />;
}

function Pair({ name, tag: Tag = 'figure' }: { name: keyof typeof HOME_COMPARISONS; tag?: 'figure' | 'div' }) {
  const selected = usePositionPair(`homepage-comparison-${name}`, HOME_COMPARISONS[name].sharedKey);
  const original = WB_PAIRS[name];
  const before = selected ? { src: selected.before, alt: selected.beforeAlt } : original.before;
  const after = selected ? { src: selected.after, alt: selected.afterAlt } : original.after;
  return (
    <Tag className="wb-fig wb-pair">
      <div className="wb-two">
        <div className="wb-fig"><Photo still={before} /><span className="wb-tape">Before</span></div>
        <div className="wb-fig"><Photo still={after} /><span className="wb-tape">After</span></div>
      </div>
      {Tag === 'figure'
        ? <figcaption><p><b>{selected?.label || original.title}</b>{selected ? null : original.body}</p></figcaption>
        : selected && <p className="wb-cap">{selected.label}</p>}
    </Tag>
  );
}

/** A tall job photograph with its caption, as in the concept's service grid. */
function JobPhoto({ still, after = false }: { still: WbStill; after?: boolean }) {
  return (
    <>
      <div className="wb-job__ph wb-fig"><Photo still={still} />{after && <span className="wb-tape">After</span>}</div>
      {still.caption && <p className="wb-cap">{still.caption}</p>}
    </>
  );
}

export default function WorkBehindHomePage() {
  const publishedHero = useHomeHeroPhoto();
  const [failedHeroSrc, setFailedHeroSrc] = useState('');
  const hero = publishedHero?.src === failedHeroSrc ? null : publishedHero;
  const beforePhoto = usePositionStill('homepage-carpet-before', WB_PHOTO.blueBefore);
  const duringPhoto = usePositionStill('homepage-carpet-during', WB_PHOTO.blueDuring);
  const afterPhoto = usePositionStill('homepage-carpet-after', WB_PHOTO.blueAfter);
  const originalSequence = !hero && beforePhoto === WB_PHOTO.blueBefore && duringPhoto === WB_PHOTO.blueDuring && afterPhoto === WB_PHOTO.blueAfter;
  const tank = usePositionStill('homepage-extraction-tank', WB_PHOTO.wasteWater);
  const stairs = usePositionStill('homepage-service-carpet', WB_PHOTO.jobStairs);
  const office = usePositionStill('homepage-service-office', WB_PHOTO.jobOffice);
  const equipment = usePositionStill('homepage-equipment-image', WB_PHOTO.van);
  const builders = usePositionStill('homepage-service-after-builders', null);
  const eotPhoto = useHomeServicePhoto('end-of-tenancy', WB_PHOTO.jobOven);
  const sofaPhoto = useHomeServicePhoto('sofa', WB_PHOTO.jobSofa);
  const quotes = QUOTED.map(name => REVIEWS.find(review => review.name === name)).filter(Boolean);
  const coverage = COVERAGE_POSTCODES as readonly string[];
  const codeRows = ['E', 'N', 'NW'].map(prefix => coverage.filter(code => code.replace(/\d+$/, '') === prefix));

  return (
    <BookingProvider>
      <WbPage>
        <WbHeader ctaHref="#quote" />
        <main id="main-content">
          <section id="cleaning-photos" className="wb-hero" aria-labelledby="wb-hero-title">
            <div className="wb-hero__stage">
              <h1 id="wb-hero-title">See the work <span className="wb-br">before you book.</span></h1>
              <figure className="wb-hero__figure">
                <picture className="wb-hero__photo">
                  {!hero && <source media="(max-width: 1000px)" srcSet={WB_PHOTO.heroPhone} />}
                  <img className={hero ? 'wb-hero__img' : 'wb-hero__img wb-hero__img--original'}
                    src={hero?.src ?? WB_PHOTO.heroWide.src} srcSet={hero?.srcSet}
                    sizes="(max-width: 1000px) 100vw, (max-width: 1600px) 56vw, 896px"
                    alt={hero?.alt ?? WB_PHOTO.heroWide.alt} {...HIGH_PRIORITY} width={1280} height={720}
                    onError={hero ? () => setFailedHeroSrc(hero.src) : undefined} />
                </picture>
                <figcaption>{hero ? hero.caption || hero.alt : WB_PHOTO.heroWide.caption}</figcaption>
              </figure>
              <div className="wb-hero__pitch">
                <p>Carpet, sofa and end of tenancy cleaning. Enquiries welcome from across London.</p>
                <div className="wb-acts">
                  <WbLink className="wb-btn" href="#quote">Get my price</WbLink>
                  <GoogleBadge variant="inline" />
                </div>
              </div>
            </div>
          </section>

          <QuickQuote />
          {import.meta.env.VITE_OFFERS_PREVIEW === 'draft' && (
            <aside className="qq-promo" aria-label="Preview weekly packages">
              <div className="wb-w">
                <div><strong>Weekly offers</strong><p>Draft prices · Preview only</p></div>
                {OFFERS.slice(0,2).map(offer=>offer.proposedP!==null && offer.usualP!==null && offer.usualP>offer.proposedP &&
                  <Link key={offer.id} to={'/offers?offer='+offer.id}>{offer.title} <b>{gbp(offer.proposedP)}</b></Link>)}
                <Link to="/offers">See all offers →</Link>
              </div>
            </aside>
          )}

          <section className="wb-sec wb-sec--strip" id="work" aria-labelledby="wb-work-title">
            <div className="wb-w">
              <h2 className="wb-h2" id="wb-work-title">{originalSequence ? 'One carpet, start to finish' : 'Carpet cleaning in progress'}</h2>
              <p className="wb-sub">{originalSequence ? 'The same bedroom carpet as the photograph above, at three moments.' : 'Before, during and after cleaning.'}</p>
              <div className="wb-frames">
                <figure className="wb-fig wb-f1"><Photo still={beforePhoto} /><span className="wb-tape">Before</span><figcaption><b>Before</b>{beforePhoto.caption || 'Dull and patchy, with debris and dark soiling across the room.'}</figcaption></figure>
                <figure className="wb-fig wb-f2"><Photo still={duringPhoto} /><span className="wb-tape">During</span><figcaption><b>During</b>{duringPhoto.caption || 'Hot water goes into the pile and is pulled straight back out with the soil.'}</figcaption></figure>
                <figure className="wb-fig wb-f3"><Photo still={afterPhoto} /><span className="wb-tape">After</span><figcaption><b>After</b>{afterPhoto.caption || 'The colour is back and even. Typical drying is 2 to 4 hours.'}</figcaption></figure>
              </div>
            </div>
          </section>

          <section id="extraction-tank" className="wb-sec wb-sec--mist wb-out" aria-labelledby="wb-out-title">
            <div className="wb-w wb-split">
              <figure className="wb-fig wb-split__img"><Photo still={tank} /><span className="wb-tape">What came out</span></figure>
              <div>
                <h2 className="wb-h2" id="wb-out-title">This is what the machine takes out</h2>
                <p className="wb-big">Extraction puts cleaning solution through the fabric, then pulls the loosened soil and the water back out. It ends up in the tank, not in your sofa.</p>
                <p className="wb-cap">{tank.caption || 'Our photo. Waste water during a sofa clean.'}</p>
              </div>
            </div>
          </section>

          <section className="wb-sec" id="services" aria-labelledby="wb-services-title">
            <div className="wb-w">
              <h2 className="wb-h2" id="wb-services-title">What needs cleaning?</h2>
              <p className="wb-sub">Each price is the first one on our list. Pick a job and build yours from there.</p>
              <div className="wb-grid">
                <article className="wb-job">
                  <JobPhoto still={stairs} />
                  <h3>Carpets</h3>
                  <p className="wb-price"><b>Bedroom {gbp(CARPET_ITEM_PRICES_P.bedroom)}</b><span>{gbp(CARPET_MIN_BOOKING_P)} minimum visit</span></p>
                  <p className="wb-xs">Living room {gbp(CARPET_ITEM_PRICES_P.living_room)}. Hallway {gbp(CARPET_ITEM_PRICES_P.hallway)}. Stairs {gbp(STAIRS_FIRST_P)} a flight.</p>
                  <Link className="wb-link" to="/carpet-cleaning-london#quote-start" aria-label="Get my carpet cleaning price">Get my price</Link>
                </article>
                <article className="wb-job">
                  <JobPhoto still={sofaPhoto} />
                  <h3>Sofas and upholstery</h3>
                  <p className="wb-price"><b>2-seater {gbp(CARPET_ITEM_PRICES_P.sofa_2)}</b><span>{gbp(CARPET_MIN_BOOKING_P)} minimum visit</span></p>
                  <p className="wb-xs">Armchair {gbp(CARPET_ITEM_PRICES_P.armchair)}. 3-seater {gbp(CARPET_ITEM_PRICES_P.sofa_3)}. Corner sofa {gbp(CARPET_ITEM_PRICES_P.sofa_corner)}.</p>
                  <Link className="wb-link" to="/sofa-cleaning-london#quote-start" aria-label="Get my sofa cleaning price">Get my price</Link>
                </article>
                <article className="wb-job">
                  <JobPhoto still={eotPhoto} after={eotPhoto === WB_PHOTO.jobOven} />
                  <h3>End of tenancy</h3>
                  <p className="wb-price"><b>Studio flat {gbp(EOT_BASE_PRICES_P.studio)}</b></p>
                  <p className="wb-xs">1 bedroom {gbp(EOT_BASE_PRICES_P.bed1)}. 2 bedrooms {gbp(EOT_BASE_PRICES_P.bed2)}. Tell us within {GUARANTEE_DAYS} days if we missed agreed work and we return once to re-clean it.</p>
                  <Link className="wb-link" to="/end-of-tenancy-cleaning-london#quote" aria-label="Get my end of tenancy price">Get my price</Link>
                </article>
                <article className="wb-job">
                  <JobPhoto still={office} after={office === WB_PHOTO.jobOffice} />
                  <h3>Offices and communal areas</h3>
                  <p className="wb-price"><b>From {gbp(COMMERCIAL_REGULAR_MIN_CHARGE_P)} a visit</b></p>
                  <p className="wb-xs">We visit first, free of charge, then send a fixed written quote.</p>
                  <Link className="wb-link" to="/commercial#enquiry" aria-label="Request a tailored commercial quote">Request a tailored quote</Link>
                </article>
                <article className="wb-job wb-job--type wb-job--carpet">
                  {builders && <JobPhoto still={builders} />}
                  <h3>After builders</h3>
                  <p className="wb-price"><b>Written quote</b></p>
                  <p className="wb-xs">Guide: {gbp(BUILDERS_FLAT.standard.minP)} to {gbp(BUILDERS_FLAT.standard.maxP)} for a one or two bedroom flat. Tell us which rooms the builders worked in and what they left behind.</p>
                  <Link className="wb-link" to="/after-builders-cleaning-london#builders-quote" aria-label="Get my after builders cleaning quote">Get my cleaning quote</Link>
                </article>
                <article className="wb-job wb-job--type wb-job--wall">
                  <h3>Moving in</h3>
                  <p className="wb-price"><b>Studio {gbp(MOVEIN_BASE_PRICES_P.studio)}</b></p>
                  <p className="wb-xs">A move-in deep clean before your boxes arrive. 1 bedroom {gbp(MOVEIN_BASE_PRICES_P.bed1)}. 2 bedrooms {gbp(MOVEIN_BASE_PRICES_P.bed2)}.</p>
                  <Link className="wb-link" to="/move-in-cleaning-london#quote-start" aria-label="Get my move-in cleaning price">Get my price</Link>
                </article>
              </div>
            </div>
          </section>

          <section id="gallery" className="wb-sec wb-sec--mist" aria-labelledby="wb-pairs-title">
            <div className="wb-w">
              <h2 className="wb-h2" id="wb-pairs-title">More before and after</h2>
              <p className="wb-sub">Every pair is one job. Results depend on the material and the marks, so we tell you what will lift before we start.</p>
              <div className="wb-pairs">
                <Pair name="carpet" />
                <Pair name="sofa" />
                <Pair name="oven" />
                <Pair name="shower" />
              </div>
            </div>
          </section>

          <section id="equipment" className="wb-sec" aria-labelledby="wb-crew-title">
            <div className="wb-w wb-split wb-split--wide">
              <figure className="wb-fig wb-crew__img"><Photo still={equipment} /><figcaption className="wb-cap">{equipment.caption || 'Our van and the equipment that comes to your door.'}</figcaption></figure>
              <div>
                <h2 className="wb-h2" id="wb-crew-title">Who turns up, and what they bring</h2>
                <p className="wb-sub">VVE Clean began with three friends who had been working for different companies. When you contact us, you speak directly with the team about the work your property needs.</p>
                <ul className="wb-list">
                  <li>Hot-water extraction for carpets and upholstery</li>
                  <li>Pressure washing for exterior surfaces</li>
                  <li>All equipment and cleaning products supplied</li>
                </ul>
              </div>
            </div>
          </section>

          <section className="wb-sec wb-sec--carpet" aria-labelledby="wb-steps-title">
            <div className="wb-w">
              <h2 className="wb-h2" id="wb-steps-title">From request to confirmed visit</h2>
              <ol className="wb-steps">
                <li><b>1</b><h3>Send your request</h3><p>Choose what needs cleaning and a time that suits you. No payment is taken.</p></li>
                <li><b>2</b><h3>We agree the job</h3><p>We check the date and confirm the work, the price and the arrival time with you.</p></li>
                <li><b>3</b><h3>We confirm by email</h3><p>{CONDITIONAL_DEPOSIT_NOTE}</p></li>
              </ol>
            </div>
          </section>

          <section className="wb-sec" aria-labelledby="wb-terms-title">
            <div className="wb-w wb-terms-wrap">
              <h2 className="wb-h2" id="wb-terms-title">The terms, said plainly</h2>
              <dl className="wb-terms">
                <div><dt>Payment</dt><dd>Nothing to pay to send a request. {CONDITIONAL_DEPOSIT_NOTE}</dd></div>
                <div><dt>VAT</dt><dd>{VAT_NOTE}</dd></div>
                <div><dt>Insurance</dt><dd>£5m public liability insurance.</dd></div>
                <div><dt>Re-clean</dt><dd>On an end of tenancy clean, tell us within {GUARANTEE_DAYS} days if we missed agreed work and we return once to re-clean it, free of charge. It is a cleaning promise, not a promise about your deposit. <Link className="wb-inline" to="/end-of-tenancy-cleaning-london#guarantee">Full re-clean terms</Link></dd></div>
                <div><dt>Changing plans</dt><dd>{RESCHEDULING_NOTICE}</dd></div>
              </dl>
            </div>
          </section>

          <section className="wb-sec wb-sec--mist" aria-labelledby="wb-said-title">
            <div className="wb-w">
              <div className="wb-said-top">
                <h2 className="wb-h2" id="wb-said-title">What customers wrote</h2>
                <GoogleBadge variant="score" />
              </div>
              <div className="wb-quotes">
                {quotes.map(review => review && (
                  <blockquote key={review.name}><p>“{review.text}”</p><cite>{review.name}, {review.location}{/\d{4}/.test(review.date) ? `. ${review.date}` : ''}</cite></blockquote>
                ))}
              </div>
            </div>
          </section>

          <section className="wb-sec wb-sec--ink" id="commercial" aria-labelledby="wb-trade-title">
            <div className="wb-w wb-trade">
              <div>
                <h2 className="wb-h2" id="wb-trade-title">Offices, shops and communal areas</h2>
                <p className="wb-sub">Planning a regular or one-off clean in London? Tell us about the space and the hours it is available. We visit first, free of charge, then send a fixed written quote.</p>
                <ul className="wb-list wb-list--price">
                  <li><span>Regular contract cleaning</span><span>{gbp(COMMERCIAL_REGULAR_MIN_CHARGE_P)} minimum a visit</span></li>
                  <li><span>Communal areas</span><span>from {gbp(COMMERCIAL_COMMUNAL_FROM_P)} a visit</span></li>
                  <li><span>One-off commercial deep clean</span><span>{gbp(COMMERCIAL_ONCEOFF_MIN_CHARGE_P)} minimum</span></li>
                  <li><span>End-of-lease commercial clean</span><span>from {gbp(COMMERCIAL_EOL_FROM_P)}</span></li>
                </ul>
                <div className="wb-acts">
                  <Link className="wb-btn" to="/commercial#enquiry">Request a tailored quote</Link>
                  <a className="wb-btn wb-btn--line" href="mailto:contact@vveclean.co.uk?subject=Commercial%20cleaning%20requirements">Email your requirements</a>
                </div>
              </div>
              <figure className="wb-fig">
                <Pair name="office" tag="div" />
                <figcaption className="wb-cap">Out-of-hours visits can be arranged, with risk assessments and method statements for your site.</figcaption>
              </figure>
            </div>
          </section>

          <section className="wb-sec wb-sec--wall" id="areas" aria-labelledby="wb-areas-title">
            <div className="wb-w wb-areas">
              <div>
                <h2 className="wb-h2" id="wb-areas-title">Where we work</h2>
                <p className="wb-sub">We welcome enquiries from across London. We work regularly in East and North London and check West, South and Central London visits by postcode.</p>
                <OutwardPostcodeCheck inputId="wb-postcode" />
                <details className="wb-districts">
                  <summary>See our regular postcodes</summary>
                  <p className="wb-codes">{codeRows.map(row => <span key={row[0]}>{row.join(' ')}</span>)}</p>
                </details>
              </div>
              <nav className="wb-neighbourhoods" aria-label="London neighbourhood guides">
                <h3>Find your neighbourhood</h3>
                <ul>
                  {NEIGHBOURHOODS.map(area => (
                    <li key={area.slug}>
                      <Link to={`/cleaning-${area.slug}`}>
                        <span>{area.name}{area.coverageConfirmed === false && <small>Check availability</small>}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link className="wb-link" to="/contact#enquiry">Ask about another London area</Link>
              </nav>
            </div>
          </section>

          <div className="wb-legacy"><FAQ /></div>

          <section className="wb-sec wb-sec--carpet wb-last" aria-labelledby="wb-last-title">
            <div className="wb-w">
              <h2 className="wb-h2" id="wb-last-title">What needs cleaning?</h2>
              <div className="wb-acts">
                <WbLink className="wb-btn" href="#quote">Get my price</WbLink>
                <a className="wb-btn wb-btn--line" href={WB_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a>
                <a className="wb-last__tel" href={WB_PHONE_HREF}>{WB_PHONE_DISPLAY}</a>
              </div>
            </div>
          </section>
        </main>
        <WbFooter />
        <WbDock quoteHref="#quote" />
      </WbPage>
    </BookingProvider>
  );
}
