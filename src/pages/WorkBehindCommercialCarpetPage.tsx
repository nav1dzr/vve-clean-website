import { Link } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import { WbDock, WbFooter, WbHeader, WbLink, WbPage, WB_PHONE_DISPLAY, WB_PHONE_HREF } from '../components/workbehind/WbChrome';
import { carpetResultSrcSet } from '../components/workbehind/wbMedia';
import { GALLERY_MEDIA, type GalleryBeforeAfterItem } from '../data/galleryMedia';
import { usePositionPair } from '../components/workbehind/usePositionStill';
import { COMMERCIAL_CARPET_ENQUIRY, COMMERCIAL_CARPET_NEEDS, FAQS, SCHEMA } from '../data/commercialCarpetContent';
import { VAT_NOTE } from '../data/businessPolicy';
import '../styles/wb-services.css';

// Commercial Carpet Cleaning London in "The Work Behind" design, for the
// person arranging a clean around staff, residents or opening hours. It leads
// with the office before/after already connected to CRM Media (carpet-office),
// says what a written quote needs, and has one primary action: request a site
// visit. FAQ and schema come from commercialCarpetContent.ts. No per-square-
// metre rate is shown: COMMERCIAL_CARPET_RATE_APPROVED is still false.

const WA = 'https://wa.me/447845451111?text=Hi%20VVE%20Clean%2C%20commercial%20carpet%20clean%20please.%20Address%3A%20';
const EMAIL = `mailto:contact@vveclean.co.uk?subject=${encodeURIComponent('Commercial carpet cleaning')}&body=${encodeURIComponent(COMMERCIAL_CARPET_ENQUIRY)}`;
const officeResult = GALLERY_MEDIA.carpet.find((item): item is GalleryBeforeAfterItem => item.id === 'carpet-office' && item.type === 'before-after');

const AGREED = [
  ['Access and timing', 'Tell us when the space can be cleared and when people need to use it again. We confirm the visit window and access arrangements before booking.'],
  ['RAMS on request', 'Risk assessments and method statements at no extra charge, with the documents your site needs listed in the written scope. £5m public liability insurance; certificate on request.'],
  ['Drying time', 'Hot-water extraction removes most of the moisture at the end of the clean. Drying depends on the carpet, ventilation and the site; we estimate it for your site after the inspection.'],
  ['Regular maintenance', 'A recurring schedule can be included in the written quote. Visit frequency, invoicing and notice terms are agreed in writing before the contract starts.'],
];
const QUOTE_COVERS = [
  'Free site visit and a fixed written quote, with no obligation',
  'A look at traffic lanes and stain types first',
  'Pre-treatment on high-traffic areas and stains',
  'Hot-water extraction with commercial-grade equipment',
  'Visit timing agreed around site access',
  'Billing and notice terms confirmed before a contract starts',
];

export default function WorkBehindCommercialCarpetPage() {
  const selected = usePositionPair('commercial-carpet-opening-comparison', 'builtin-carpet-carpet-office');
  const pair = selected ?? officeResult;

  return (
    <BookingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SCHEMA }} />
      <WbPage>
        <WbHeader ctaHref="#enquiry" ctaLabel="Request a site visit" />
        <main id="main-content">
          <section className="wbs-open wbs-open--trade" aria-labelledby="wbs-cc-title">
            <div className="wb-w wbs-open__grid">
              <div className="wbs-open__text">
                <h1 id="wbs-cc-title" className="wbo-h1"><span className="wbo-kick">Commercial carpet cleaning London</span> Carpets cleaned around your hours.</h1>
                <p className="wbs-open__sub">Offices, hotels and retail sites. Early-morning, evening and weekend visits can be arranged, and we agree the visit window in writing first.</p>
                <div className="wb-acts">
                  <WbLink className="wb-btn" href="#enquiry">Request a site visit</WbLink>
                  <Link className="wb-btn wb-btn--line" to="/commercial">All commercial cleaning</Link>
                </div>
              </div>
              {pair && (
                <figure className="wbs-open__pair">
                  <div className="wb-two">
                    <div className="wb-fig"><img src={pair.before} srcSet={carpetResultSrcSet(pair.before)} sizes="(max-width: 1000px) 50vw, 24vw" alt={pair.beforeAlt} decoding="async" /><span className="wb-tape">Before</span></div>
                    <div className="wb-fig"><img src={pair.after} srcSet={carpetResultSrcSet(pair.after)} sizes="(max-width: 1000px) 50vw, 24vw" alt={pair.afterAlt} decoding="async" /><span className="wb-tape">After</span></div>
                  </div>
                  <figcaption>{selected?.label ?? 'Traffic marks and spills between the desks, then the same office carpet after hot-water extraction.'}</figcaption>
                </figure>
              )}
            </div>
          </section>

          <section className="wb-sec wb-sec--mist" id="what-we-need" aria-labelledby="wbs-cc-need">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wbs-cc-need">What we need for a written quote</h2>
                <p className="wb-sub">We price from the floor area, access, carpet construction, condition and agreed scope. Send what you have; we fill the gaps at the free site visit. {VAT_NOTE}</p>
                <div className="wb-acts"><WbLink className="wb-btn" href="#enquiry">Request a site visit</WbLink></div>
              </div>
              <ol className="wbs-confirm wbs-needs">{COMMERCIAL_CARPET_NEEDS.map(([title, body]) => <li key={title}><b>{title}</b><span>{body}</span></li>)}</ol>
            </div>
          </section>

          <section className="wb-sec" aria-labelledby="wbs-cc-agreed">
            <div className="wb-w wb-terms-wrap">
              <h2 className="wb-h2" id="wbs-cc-agreed">Agreed before we start</h2>
              <dl className="wb-terms">{AGREED.map(([title, body]) => <div key={title}><dt>{title}</dt><dd>{body}</dd></div>)}</dl>
            </div>
          </section>

          <section className="wb-sec wb-sec--carpet" aria-labelledby="wbs-cc-covers">
            <div className="wb-w wbs-split">
              <h2 className="wb-h2" id="wbs-cc-covers">Your commercial carpet quote</h2>
              <ul className="wb-list">{QUOTE_COVERS.map(item => <li key={item}>{item}</li>)}</ul>
            </div>
          </section>

          <section className="wb-sec" id="faq" aria-labelledby="wbs-cc-faq">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-cc-faq">Questions</h2>
              <div className="wb-faq">{FAQS.map(faq => <details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div>
            </div>
          </section>

          <section className="wb-sec wb-sec--ink" id="enquiry" aria-labelledby="wbs-cc-enquiry">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wbs-cc-enquiry">Request a site visit</h2>
                <p className="wb-sub">Send the address, approximate floor area and the hours the space is free. We reply with the next steps and provide a written quote before work starts.</p>
              </div>
              <div className="wbs-routes">
                <a className="wb-btn" href={WA} target="_blank" rel="noopener noreferrer" data-track-location="commercial_carpet_enquiry_whatsapp">Request a site visit on WhatsApp</a>
                <Link className="wb-btn wb-btn--line" to="/contact?service=commercial_carpet#enquiry">Use the enquiry form</Link>
                <a className="wb-btn wb-btn--line" href={EMAIL} data-track-location="commercial_carpet_enquiry_email">Email your requirements</a>
                <a className="wb-last__tel" href={WB_PHONE_HREF}>{WB_PHONE_DISPLAY}</a>
                <p className="wb-cap">The form and the email both start with the headings above, so nothing gets missed.</p>
              </div>
            </div>
          </section>
        </main>
        <WbFooter />
        <WbDock quoteHref="#enquiry" label="Request a site visit" whatsappHref={WA} whatsappTrack="commercial_carpet_sticky_whatsapp" />
      </WbPage>
    </BookingProvider>
  );
}
