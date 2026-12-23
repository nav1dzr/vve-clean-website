import { COMPANY_DETAILS_HREF } from '../data/companyDisclosure';
import { Link, useSearchParams } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import Contact from '../components/Contact';
import FaqSchema from '../components/FaqSchema';
import { WbDock, WbFooter, WbHeader, WbLink, WbPage, WB_PHONE_DISPLAY, WB_PHONE_HREF, WB_WHATSAPP_DISPLAY, WB_WHATSAPP_HREF } from '../components/workbehind/WbChrome';
import { CONTACT_FAQS, contactPreset } from '../data/contactContent';
import { CARPET_ITEM_PRICES_P, CARPET_MIN_BOOKING_P, EOT_BASE_PRICES_P, MOVEIN_BASE_PRICES_P, penceToDisplay as gbp } from '../data/pricing';
import '../styles/wb-services.css';

// Contact in "The Work Behind" design. On a phone the first screen shows the
// three ways to reach us and the way into the enquiry form. The form is the
// existing one (same validation, /api/contact payload, tracking and success
// state), rendered on its own; ?service= presets still apply, including the
// commercial carpet headings in the message. Commercial work stays on written
// quotes and areas outside the published list stay on an availability check.

const EMAIL = 'contact@vveclean.co.uk';
const PRICE_ROUTES = [
  { to: '/end-of-tenancy-cleaning-london#quote', name: 'End of tenancy', note: `Studio from ${gbp(EOT_BASE_PRICES_P.studio)}` },
  { to: '/move-in-cleaning-london#quote-start', name: 'Move-in', note: `Studio ${gbp(MOVEIN_BASE_PRICES_P.studio)}` },
  { to: '/carpet-cleaning-london#quote-start', name: 'Carpets', note: `Bedroom ${gbp(CARPET_ITEM_PRICES_P.bedroom)}, ${gbp(CARPET_MIN_BOOKING_P)} minimum` },
  { to: '/sofa-cleaning-london#quote-start', name: 'Sofas', note: `2-seater ${gbp(CARPET_ITEM_PRICES_P.sofa_2)}, ${gbp(CARPET_MIN_BOOKING_P)} minimum` },
];
const QUOTE_ROUTES = [
  { to: '/commercial#enquiry', name: 'Commercial', note: 'Written quote after a free site visit' },
  { to: '/after-builders-cleaning-london#builders-quote', name: 'After builders', note: 'Written quote after we see the work' },
  { to: '/cleaning-highgate#postcode', name: 'Outside our area?', note: 'Send your full postcode; we check availability first' },
];
const INCLUDE = ['The service you need', 'The property postcode', 'The size, or the rooms and items to clean', 'Its condition, with photos if anything is unusual', 'Your preferred date'];

export default function WorkBehindContactPage() {
  const [params] = useSearchParams();
  const { initialService, initialMessage } = contactPreset(params.get('service'));

  return (
    <BookingProvider>
      <FaqSchema items={CONTACT_FAQS} />
      <WbPage>
        <WbHeader ctaHref="#enquiry" ctaLabel="Send an enquiry" />
        <main id="main-content">
          <section className="wbs-open wbs-open--trade" aria-labelledby="wbc-title">
            <div className="wb-w wbs-open__grid wbc-open">
              <div className="wbs-open__text">
                <h1 id="wbc-title" className="wbo-h1"><span className="wbo-kick">Contact VVE Clean</span> Call, message or send the details.</h1>
                <p className="wbs-open__sub">Mon to Fri, 9am to 6pm. Sat and Sun, 10am to 3pm.</p>
              </div>
              <ul className="wbc-ways" aria-label="Ways to contact us">
                <li><a href={WB_PHONE_HREF} data-track-location="contact-phone"><b>Call</b><span>{WB_PHONE_DISPLAY}</span></a></li>
                <li><a href={WB_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer" data-track-location="contact-whatsapp"><b>WhatsApp</b><span>{WB_WHATSAPP_DISPLAY}</span></a></li>
                <li><a href={`mailto:${EMAIL}`}><b>Email</b><span>{EMAIL}</span></a></li>
                <li className="wbc-ways__main"><WbLink href="#enquiry"><b>Send an enquiry</b><span>{initialService ? `${initialService}, ready to fill in` : 'A short form; we reply in opening hours'}</span></WbLink></li>
              </ul>
            </div>
          </section>

          <section className="wb-sec wb-sec--mist" aria-labelledby="wbc-price">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wbc-price">Want a price first?</h2>
                <p className="wb-sub">Each opens the calculator for that service, with our published prices.</p>
                <ul className="wbc-routes">{PRICE_ROUTES.map(route => <li key={route.to}><Link to={route.to}><b>{route.name}</b><span>{route.note}</span></Link></li>)}</ul>
              </div>
              <div>
                <h3 className="wbs-h3">Quoted after we look</h3>
                <ul className="wbc-routes wbc-routes--quiet">{QUOTE_ROUTES.map(route => <li key={route.to}><Link to={route.to}><b>{route.name}</b><span>{route.note}</span></Link></li>)}</ul>
              </div>
            </div>
          </section>

          <section className="wb-sec" id="enquiry" aria-labelledby="wbc-enquiry">
            <div className="wb-w wbs-enquiry">
              <div>
                <h2 className="wb-h2" id="wbc-enquiry">Send an enquiry</h2>
                <p className="wb-sub">A useful first message includes:</p>
                <ul className="wbo-ticks wbc-include">{INCLUDE.map(item => <li key={item}>{item}</li>)}</ul>
                <p className="wb-cap">Prefer to message? <a href={WB_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer" data-track-location="contact-form-whatsapp">WhatsApp {WB_WHATSAPP_DISPLAY}</a></p>
              </div>
              <div className="wb-legacy wbc-form"><Contact formOnly initialService={initialService} initialMessage={initialMessage} /></div>
            </div>
          </section>

          <section className="wb-sec wb-sec--mist" id="faq" aria-labelledby="wbc-faq">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbc-faq">Questions</h2>
              <div className="wb-faq">{CONTACT_FAQS.map(faq => <details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div>
              <p className="wb-cap">Looking for our registration information? <Link to={COMPANY_DETAILS_HREF}>Company details</Link></p>
            </div>
          </section>
        </main>
        <WbFooter />
        <WbDock quoteHref="#enquiry" label="Send an enquiry" />
      </WbPage>
    </BookingProvider>
  );
}
