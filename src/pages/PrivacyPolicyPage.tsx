import { COMPANY_DETAILS_HREF } from '../data/companyDisclosure';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { useCookieConsent } from '../context/CookieConsentContext';

const CONTACT_EMAIL = 'contact@vveclean.co.uk';
const LAST_UPDATED = new Date('2026-12-23T00:00:00Z').toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function CookieSettingsLink() {
  const { openSettings } = useCookieConsent();
  return (
    <button
      type="button"
      onClick={openSettings}
      className="text-royal-600 underline hover:text-royal-800 font-semibold"
    >
      cookie settings
    </button>
  );
}

interface Section {
  id: string;
  title: string;
  content: React.ReactNode;
}

const sections: Section[] = [
  {
    id: 'who-we-are',
    title: '1. Who We Are',
    content: (
      <>
        <p>
          This Privacy Policy explains how <strong>VVE LIMITED</strong> (trading as <strong>VVE Clean</strong>),
          Company Registration Number 17234391, registered in England and Wales, collects, uses, and protects
          your personal data when you use our website or services.
        </p>
        <p className="mt-3">
          Our website is <strong>www.vveclean.co.uk</strong>. You can contact us at{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-royal-600 hover:underline">{CONTACT_EMAIL}</a>{' '}
          or by phone on <a href="tel:02080502233" className="text-royal-600 hover:underline">020 8050 2233</a>.
        </p>
        <p className="mt-3">
          VVE LIMITED is the data controller for the personal information we hold about you.{' '}
          <Link to={COMPANY_DETAILS_HREF} className="text-royal-600 underline">View company details</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'what-we-collect',
    title: '2. What Personal Data We Collect',
    content: (
      <>
        <p>We may collect and process the following personal data:</p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'Full name',
            'Phone number',
            'Email address',
            'Property address and postcode',
            'Booking details (service type, preferred date and time)',
            'Payment status where needed for invoicing or accounting (we do not store full card details — see Section 5)',
            'Messages and notes you send us when requesting a quote or support',
            'Photos you share to help us assess a job or provide a quote',
            'Website usage data where analytics or advertising tracking is in use (see Section 7)',
            // Attribution capture moved from /leaflet only to every public
            // route, so the policy now describes it explicitly rather than
            // leaving it to the general "website usage data" line above. It is
            // advertising storage, not essential storage — the wording has to
            // say so, and Section 7 has to match.
            'How you reached our website, such as the advertising campaign, search click or link you arrived from. This is only stored on your device if you accept advertising cookies. It is attached to a booking request or contact enquiry when you submit one',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
      </>
    ),
  },
  {
    id: 'why-we-collect',
    title: '3. Why We Collect It',
    content: (
      <>
        <p>We use your personal data for the following purposes:</p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'To provide quotes and respond to enquiries',
            'To manage and confirm bookings',
            'To record and process payments where a payment arrangement has been agreed',
            'To deliver cleaning and property services to you',
            'To provide customer support and follow up after a service',
            'To improve our website, services, and advertising',
            'To meet our legal, accounting, and tax obligations',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
      </>
    ),
  },
  {
    id: 'legal-basis',
    title: '4. Legal Basis for Processing',
    content: (
      <>
        <p>We rely on the following legal bases under UK GDPR:</p>
        <div className="mt-3 space-y-3">
          {[
            {
              basis: 'Performance of a contract',
              detail:
                'When you request a quote, make a booking, or pay for a service, processing your data is necessary to carry out our agreement with you.',
            },
            {
              basis: 'Legitimate interests',
              detail:
                'We may process data to improve our services, respond to feedback, and market to existing customers — provided this does not override your rights.',
            },
            {
              basis: 'Legal obligation',
              detail:
                'We are required to retain certain records for tax, accounting, and legal compliance purposes.',
            },
            {
              basis: 'Consent',
              detail:
                'Where required (for example, certain cookies or marketing communications), we will ask for your consent and you may withdraw it at any time.',
            },
          ].map(({ basis, detail }) => (
            <div key={basis} className="bg-silver-50 rounded-xl px-5 py-4 border border-silver-200">
              <div className="font-semibold text-navy-900 text-sm mb-1">{basis}</div>
              <div className="text-silver-600 text-sm leading-relaxed">{detail}</div>
            </div>
          ))}
        </div>
      </>
    ),
  },
  {
    id: 'payments',
    title: '5. Payments',
    content: (
      <p>
        The website does not collect payment when you send a booking request. If a card payment link is separately
        offered and accepted, it may be processed by <strong>Stripe</strong>. VVE Clean does not receive or store
        your full card number, CVV or other sensitive card credentials. Stripe's own privacy policy applies to data
        submitted on its payment page. Read <a href="https://stripe.com/gb/privacy" className="text-royal-600 underline">Stripe's privacy policy</a>.
      </p>
    ),
  },
  {
    id: 'who-we-share-with',
    title: '6. Who We Share Data With',
    content: (
      <>
        <p>
          We only share your data with third parties where necessary. This may include:
        </p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'Stripe — only if you choose to use a separately offered card payment link',
            'Google — for advertising (Google Ads), analytics (Google Analytics), and related services, where in use',
            'Email service providers — to send booking confirmations and customer communications',
            'Hosting and infrastructure providers (e.g. Vercel) — to operate the website',
            'Booking or CRM tools we use to manage appointments',
            'Our accountants or legal advisers — where required for business or legal purposes',
            'Regulatory authorities or law enforcement — if required by law',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-3">
          Our server requests VVE Clean’s public rating and review count from Google Maps using our business
          listing. We do not include your booking details in that request. If you open the reviews on Google,{' '}
          <a className="text-royal-600 underline" href="https://policies.google.com/privacy">Google’s Privacy Policy</a> applies.
        </p>
        <p className="mt-3">
          We do not sell your personal data to third parties.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: '7. Cookies and Tracking',
    content: (
      <>
        <p>
          When you first visit our website, we ask you to choose which of the cookie categories below you're
          happy for us to use. You can change your choice at any time — see{' '}
          <strong>&ldquo;How to change your choice&rdquo;</strong> below.
        </p>

        <h3 className="font-semibold text-navy-900 text-sm mt-5 mb-2">Essential storage (always on)</h3>
        <p>
          Some storage on your device is required for the website to work at all, and is not switched off by
          your cookie choice. This includes: remembering your quote and booking selections as you move between
          pages, restoring your booking details if you leave and come back, keeping your visit to our booking
          and payment pages working correctly, and remembering a discount code you have asked us to apply — for
          example the 20% offer from one of our leaflets — so that we can honour it when you book. None of this
          is used for advertising or measurement.
        </p>
        <p className="mt-3">
          Your saved quote basket is available to restore for 14 days after its last update on this browser.
          It stores the service and cleaning selections, without contact details or payment information.
          You can remove the saved quote from the basket. Clearing browser storage also removes it.
        </p>

        <h3 className="font-semibold text-navy-900 text-sm mt-5 mb-2">Analytics storage (optional)</h3>
        <p>
          If you agree, we use analytics storage to understand how visitors use our site — for example, which
          pages are viewed — so we can improve it. This is switched off until you agree to it.
        </p>

        <h3 className="font-semibold text-navy-900 text-sm mt-5 mb-2">Advertising storage (optional)</h3>
        <p>
          If you agree, we allow Google to use advertising storage to measure and improve the relevance of our
          adverts (for example, Google Ads). We also record on your device how you reached our site — the
          advertising campaign, search click or link you arrived from, so we can understand which adverts lead
          to enquiries and bookings. That record is attached to a booking request or contact enquiry when you
          submit it; it is not shown on the page. If you submit a booking request after agreeing to advertising
          measurement, we may also normalise and securely hash the email address and phone number you supplied,
          then send only those hashes and the advertising click identifier to Google so a later qualified or paid
          booking can be matched to the advert. This campaign record is not sent separately while you are simply
          browsing. We do not put your name, email address, phone number, home address
          or postcode into analytics event names, advertising URLs or conversion references.
        </p>
        <p className="mt-3">
          This measurement is switched off until you agree to it. If you refuse, we do not create this advertising
          attribution or matching data. If you later change your choice using <CookieSettingsLink />, we clear the
          advertising attribution stored in that browser and do not attach it to a later request. To withdraw consent
          for measurement already attached to a booking request, contact us and quote the booking reference; we will
          suppress any record that has not already been accepted for processing. Information already processed by
          Google cannot be recalled through the cookie control. Measurement attribution and matching hashes held for
          this purpose are removed after 90 days from the first visit. Your quote, booking and any discount you were
          promised continue to work without advertising consent.
        </p>

        <h3 className="font-semibold text-navy-900 text-sm mt-5 mb-2">Google Consent Mode</h3>
        <p>
          We use a Google feature called <strong>Consent Mode</strong>. In plain terms: until you tell us
          otherwise, Google's advertising and analytics tools are set to a "no cookies, no storage" mode by
          default. If you accept analytics and/or advertising cookies, we tell Google to switch the relevant
          storage on for you. If you reject them, Google's tools stay in that reduced, cookie-free mode — we do
          not separately load or duplicate Google's tracking tag to work around your choice.
        </p>

        <h3 className="font-semibold text-navy-900 text-sm mt-5 mb-2">How to change your choice</h3>
        <p>
          You can accept all cookies, reject optional cookies, or choose exactly which categories to allow, at
          any time, using the <CookieSettingsLink /> link in the website footer. You can also manage or disable
          cookies through your browser settings. Disabling essential storage may prevent parts of the booking
          and payment process from working correctly.
        </p>
        <p className="mt-3">
          Already sent an enquiry? To withdraw advertising measurement consent for that enquiry and any
          booking we made from it, email <a href={'mailto:' + CONTACT_EMAIL} className="underline">{CONTACT_EMAIL}</a>
          {' '}from the address you used and tell us roughly when you contacted us. You can do this
          even if you have no booking reference.
        </p>
      </>
    ),
  },
  {
    id: 'how-long',
    title: '8. How Long We Keep Your Data',
    content: (
      <>
        <p>
          We retain personal data only for as long as is reasonably necessary for the purpose it was collected:
        </p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'Enquiries and quote requests: retained for a reasonable period in case you return or for reference',
            'Booking and payment records: retained for as long as required for legal, accounting, and tax purposes (typically 6–7 years under UK tax rules)',
            'Marketing communications: until you opt out or withdraw consent',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
      </>
    ),
  },
  {
    id: 'your-rights',
    title: '9. Your Rights',
    content: (
      <>
        <p>Under UK data protection law, you have the right to:</p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'Access the personal data we hold about you',
            'Request correction of inaccurate or incomplete data',
            'Request deletion of your data in certain circumstances',
            'Object to processing based on legitimate interests',
            'Request restriction of processing in certain circumstances',
            'Withdraw consent at any time where processing is based on consent',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-3">
          To exercise any of these rights, please contact us at{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-royal-600 hover:underline">{CONTACT_EMAIL}</a>.
          We will respond within one month.
        </p>
      </>
    ),
  },
  {
    id: 'contact',
    title: '10. How to Contact Us',
    content: (
      <p>
        If you have any questions about this Privacy Policy or how we handle your data, please contact us:
        <br /><br />
        <strong>VVE LIMITED (trading as VVE Clean)</strong><br />
        Email: <a href={`mailto:${CONTACT_EMAIL}`} className="text-royal-600 hover:underline">{CONTACT_EMAIL}</a><br />
        Phone: <a href="tel:02080502233" className="text-royal-600 hover:underline">020 8050 2233</a>
      </p>
    ),
  },
  {
    id: 'complaints',
    title: '11. How to Make a Complaint',
    content: (
      <p>
        If you are unhappy with how we have handled your personal data, you have the right to complain to the
        UK's data protection regulator, the <strong>Information Commissioner's Office (ICO)</strong>. You can
        contact the ICO at <a href="https://ico.org.uk/" className="text-royal-600 underline">ico.org.uk</a> or by calling{' '}
        <span className="font-semibold">0303 123 1113</span>. We would, however, appreciate the chance to
        address your concerns first — please contact us directly before escalating to the ICO.
      </p>
    ),
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#f5f6f8] mobile-page-bottom lg:pb-0">
      <Navbar />
      <main id="main-content">

      {/* Hero */}
      <div className="navy-gradient pt-32 pb-16 px-4">
        <div className="max-w-3xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-4 py-1.5 mb-5">
            <span className="text-silver-300 text-xs tracking-widest font-medium uppercase">Legal</span>
          </div>
          <h1 className="font-display text-4xl md:text-5xl font-bold text-white mb-4 leading-tight">
            Privacy Policy
          </h1>
          <p className="text-silver-300 text-base max-w-xl mx-auto">
            How VVE Clean collects, uses, and protects your personal data.
          </p>
          <p className="text-silver-500 text-xs mt-4">Last updated: {LAST_UPDATED}</p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-3xl mx-auto px-4 py-14">
        {/* Quick nav */}
        <div className="bg-white rounded-2xl border border-silver-200 shadow-sm p-6 mb-10">
          <h2 className="font-semibold text-navy-900 text-sm uppercase tracking-widest mb-4">Contents</h2>
          <nav aria-label="Page contents" className="space-y-2">
            {sections.map((s) => (
              <Link
                key={s.id}
                to={`#${s.id}`}
                className="block text-sm text-royal-600 hover:text-royal-800 hover:underline transition-colors"
              >
                {s.title}
              </Link>
            ))}
          </nav>
        </div>

        {/* Sections */}
        <div className="space-y-10">
          {sections.map((s) => (
            <section
              key={s.id}
              id={s.id}
              className="scroll-mt-28 bg-white rounded-2xl border border-silver-200 shadow-sm p-6 md:p-8"
            >
              <h2 className="font-display text-xl font-bold text-navy-900 mb-4">{s.title}</h2>
              <div className="text-silver-700 text-sm leading-relaxed">{s.content}</div>
            </section>
          ))}
        </div>

        {/* Back link */}
        <div className="mt-10 flex gap-6 text-sm">
          <Link to="/" className="text-royal-600 hover:underline">← Back to Home</Link>
          <Link to="/terms-of-service" className="text-royal-600 hover:underline">Terms of Service →</Link>
        </div>
      </div>

      </main>
      <Footer />

      {/* Mobile sticky bar. No `bottom` transition — see MobileStickyFooter. */}
      <div className="fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-white border-t border-silver-200 shadow-xl"
        style={{ bottom: 'var(--vve-cookie-banner-h, 0px)' }}>
        <div className="grid grid-cols-2 divide-x divide-silver-200">
          <a href="tel:02080502233"
            className="flex items-center justify-center gap-2 py-4 font-bold text-navy-900 text-sm active:bg-silver-100 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
            </svg>
            Call us
          </a>
          <a href="https://wa.me/447845451111?text=Hi%20VVE%20Clean%2C%20I%27d%20like%20to%20get%20a%20quote."
            target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 py-4 font-bold text-white text-sm btn-whatsapp transition-colors">
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 flex-shrink-0">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
            </svg>
            WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
