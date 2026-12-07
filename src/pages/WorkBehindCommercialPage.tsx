import { Link } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import FaqSchema from '../components/FaqSchema';
import { WbDock, WbFooter, WbHeader, WbLink, WbPage, WB_PHONE_DISPLAY, WB_PHONE_HREF } from '../components/workbehind/WbChrome';
import { CARPET_FEATURED_BEFORE_AFTER } from '../data/galleryMedia';
import { useResolvedWebsiteMedia } from '../lib/websiteMediaPositions';
import { FAQS, SCHEMA } from '../data/commercialContent';
import { VAT_NOTE } from '../data/businessPolicy';
import {
  COMMERCIAL_AFTER_BUILDERS_FROM_P, COMMERCIAL_COMMUNAL_FROM_P, COMMERCIAL_EOL_FROM_P, COMMERCIAL_ONCEOFF_HOURLY_P,
  COMMERCIAL_ONCEOFF_MIN_CHARGE_P, COMMERCIAL_REGULAR_HOURLY_P, COMMERCIAL_REGULAR_MIN_CHARGE_P, COMMERCIAL_SHOP_CAFE_FROM_P,
  DEPOSIT_P, penceToDisplay,
} from '../data/pricing';
import '../styles/wb-services.css';

// Commercial Cleaning in "The Work Behind" design, written for the person
// arranging the work. Rates, FAQ, schema and enquiry routes (WhatsApp site
// visit, email, the contact form, phone) are the existing ones; the office
// before/after keeps its CRM position. Commercial carpet cleaning keeps its
// own page and is linked from the work list.

const price = (pence: number) => penceToDisplay(pence);
const WA_COMMERCIAL = 'https://wa.me/447845451111?text=Hi%20VVE%20Clean%2C%20commercial%20site%20visit%20please.%20Address%3A%20';
const EMAIL_BODY = [
  'Site address:', 'Type of premises:', 'Approximate floor area:', 'Areas to clean:', 'How often:',
  'Access hours:', 'Documents your site needs (for example RAMS or insurance certificate):', 'Preferred start date:',
].join('\n');
const EMAIL = `mailto:contact@vveclean.co.uk?subject=${encodeURIComponent('Commercial cleaning requirements')}&body=${encodeURIComponent(EMAIL_BODY)}`;

const WORK = [
  { title: 'Offices and studios', body: 'Daily or weekly cleaning around your working hours, to a documented task list.', detail: 'Desks, kitchens, washrooms, floors' },
  { title: 'Shops, cafés and restaurants', body: 'Customer areas, glass, floors and washrooms, timed around opening hours.', detail: 'Front of house, glass, touchpoints' },
  { title: 'Communal areas', body: 'Scheduled care for residential blocks, landlords and managing agents.', detail: 'Hallways, stairs, lifts, bin stores' },
  { title: 'End-of-lease units', body: 'Handover cleaning for offices and retail units, with rooms, carpets and windows listed in the quote.', detail: 'Deep clean, carpets, windows' },
];
const LINKED = [
  { to: '/commercial-carpet-cleaning-london', label: 'Commercial carpet cleaning' },
  { to: '/after-builders-cleaning-london', label: 'Cleaning after building work' },
];
const AGREED = [
  'Visit schedule and task list agreed in writing',
  'Access arrangements confirmed before the first visit',
  'All cleaning equipment and products supplied',
  'Insurance documents available on request',
  'Billing terms shown in the written quote',
  'Contract notice period agreed before work starts',
];
const RATES = [
  ['Regular contract cleaning', `from ${price(COMMERCIAL_REGULAR_HOURLY_P)} a cleaner-hour`, `Minimum ${price(COMMERCIAL_REGULAR_MIN_CHARGE_P)} a visit`],
  ['One-off commercial deep clean', `from ${price(COMMERCIAL_ONCEOFF_HOURLY_P)} a cleaner-hour`, `Minimum ${price(COMMERCIAL_ONCEOFF_MIN_CHARGE_P)}`],
  ['Shop or café presentation clean', `from ${price(COMMERCIAL_SHOP_CAFE_FROM_P)} a visit`, ''],
  ['Communal areas', `from ${price(COMMERCIAL_COMMUNAL_FROM_P)} a visit`, ''],
  ['End-of-lease commercial clean', `from ${price(COMMERCIAL_EOL_FROM_P)}`, ''],
  ['Commercial after-builders clean', `from ${price(COMMERCIAL_AFTER_BUILDERS_FROM_P)}`, ''],
] as const;
const STEPS = [
  ['Send the address', 'Tell us about the property, access and the cleaning frequency you need.'],
  ['Arrange a free site visit', 'We inspect the space and discuss the areas, tasks and frequency you need.'],
  ['Review your quote', 'You receive the price, cleaning tasks and visit schedule before deciding to go ahead.'],
];
const SEND = ['Site address', 'Type of premises and approximate floor area', 'Areas to clean and how often', 'Access hours, keys and alarms', 'Documents your site needs, such as RAMS'];
const webCopy = (src: string) => {
  const match = src.match(/^\/carpet\/before-after\/web\/carpet-(\w+-(?:before|after))\.jpg$/);
  return match ? `/images/work-behind/carpet-${match[1]}-640.webp 640w, ${src} 1600w` : undefined;
};

export default function WorkBehindCommercialPage() {
  const office = CARPET_FEATURED_BEFORE_AFTER.find(item => item.id === 'carpet-office');
  const [pair] = useResolvedWebsiteMedia(office ? [office] : []);

  return (
    <BookingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SCHEMA }} />
      <FaqSchema items={FAQS} />
      <WbPage>
        <WbHeader ctaHref="#enquiry" ctaLabel="Send requirements" />
        <main id="main-content">
          <section className="wbs-open wbs-open--trade" aria-labelledby="wbs-co-title">
            <div className="wb-w wbs-open__grid">
              <div className="wbs-open__text">
                <h1 id="wbs-co-title" className="wbo-h1"><span className="wbo-kick">Commercial cleaning London</span> Your site. Your hours. A written spec.</h1>
                <p className="wbs-open__sub">Offices, shops, cafés, communal areas and end-of-lease units across East and North London. We visit first, free of charge, then send a fixed written quote.</p>
                <ul className="wbs-chips" aria-label="Work we handle">
                  {WORK.map(item => <li key={item.title}><a href="#work">{item.title}</a></li>)}
                  {LINKED.map(item => <li key={item.to}><Link to={item.to}>{item.label}</Link></li>)}
                </ul>
                <div className="wb-acts">
                  <WbLink className="wb-btn" href="#enquiry">Send your requirements</WbLink>
                  <a className="wb-btn wb-btn--line" href={WA_COMMERCIAL} target="_blank" rel="noopener noreferrer" data-track-location="commercial_hero_whatsapp">Request a site visit</a>
                </div>
              </div>
              {pair && (
                <figure className="wbs-open__pair">
                  <div className="wb-two">
                    <div className="wb-fig"><img src={pair.before} srcSet={webCopy(pair.before)} sizes="(max-width: 1000px) 50vw, 24vw" alt={pair.beforeAlt} decoding="async" /><span className="wb-tape">Before</span></div>
                    <div className="wb-fig"><img src={pair.after} srcSet={webCopy(pair.after)} sizes="(max-width: 1000px) 50vw, 24vw" alt={pair.afterAlt} decoding="async" /><span className="wb-tape">After</span></div>
                  </div>
                  <figcaption>An office carpet we cleaned between the desks. Out-of-hours visits can be arranged, with risk assessments and method statements for your site.</figcaption>
                </figure>
              )}
            </div>
          </section>

          <section className="wb-sec" id="work" aria-labelledby="wbs-co-work">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-co-work">The work we handle</h2>
              <div className="wbs-work">
                {WORK.map(item => <article key={item.title}><h3>{item.title}</h3><p>{item.body}</p><p className="wbs-work__detail">{item.detail}</p></article>)}
                <article className="wbs-work--link"><h3>Commercial carpets</h3><p>Hot-water extraction for offices, hotels and retail sites, planned around your opening hours.</p><Link className="wb-link" to="/commercial-carpet-cleaning-london">Commercial carpet cleaning</Link></article>
              </div>
            </div>
          </section>

          <section className="wb-sec wb-sec--mist" id="rates" aria-labelledby="wbs-co-rates">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wbs-co-rates">Guide rates</h2>
                <p className="wb-sub">Rates depend on size, frequency, access and the agreed task list. We confirm the complete price in writing before work starts. {VAT_NOTE}</p>
                <table className="wb-table wbs-rates">
                  <tbody>{RATES.map(([label, rate, note]) => <tr key={label}><th scope="row">{label}{note && <small>{note}</small>}</th><td>{rate}</td></tr>)}</tbody>
                </table>
              </div>
              <div>
                <h3 className="wbs-h3">What we agree before the first clean</h3>
                <ul className="wbo-ticks">{AGREED.map(item => <li key={item}>{item}</li>)}</ul>
              </div>
            </div>
          </section>

          <section className="wb-sec wb-sec--carpet" aria-labelledby="wbs-co-steps">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-co-steps">How to get a commercial quote</h2>
              <ol className="wb-steps">{STEPS.map(([title, body], index) => <li key={title}><b>{index + 1}</b><h3>{title}</h3><p>{body}</p></li>)}</ol>
            </div>
          </section>

          <section className="wb-sec" id="faq" aria-labelledby="wbs-co-faq">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-co-faq">Questions</h2>
              <div className="wb-faq">{FAQS.map(faq => <details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div>
            </div>
          </section>

          <section className="wb-sec wb-sec--ink" id="enquiry" aria-labelledby="wbs-co-enquiry">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wbs-co-enquiry">Send your requirements</h2>
                <p className="wb-sub">Send the address and a short description of the space. We will arrange the next suitable time to assess it.</p>
                <h3 className="wbs-h3">Worth including</h3>
                <ul className="wbo-ticks wbs-send">{SEND.map(item => <li key={item}>{item}</li>)}</ul>
                <p className="wb-cap">No payment to request a site visit. If a {price(DEPOSIT_P)} booking deposit is required, we’ll include the payment instructions in your agreed quote. It comes off your total.</p>
              </div>
              <div className="wbs-routes">
                <a className="wb-btn" href={WA_COMMERCIAL} target="_blank" rel="noopener noreferrer" data-track-location="commercial_enquiry_whatsapp">Request a site visit on WhatsApp</a>
                <a className="wb-btn wb-btn--line" href={EMAIL} data-track-location="commercial_enquiry_email">Email your requirements</a>
                <Link className="wb-btn wb-btn--line" to="/contact?service=commercial">Use the enquiry form</Link>
                <a className="wb-last__tel" href={WB_PHONE_HREF}>{WB_PHONE_DISPLAY}</a>
                <p className="wb-cap">The email opens with a short list of headings to fill in.</p>
              </div>
            </div>
          </section>
        </main>
        <WbFooter />
        <WbDock quoteHref="#enquiry" label="Send requirements" whatsappHref={WA_COMMERCIAL} whatsappTrack="commercial_sticky_whatsapp" />
      </WbPage>
    </BookingProvider>
  );
}
