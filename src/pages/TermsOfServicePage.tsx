import { COMPANY_DETAILS_HREF } from '../data/companyDisclosure';
import { VAT_NOTE, CANCELLATION_NOTICE, RESCHEDULING_NOTICE, LATE_CHANGE_NOTICE, CANCELLATION_RIGHTS, COMMERCIAL_PAYMENT_NOTE } from '../data/businessPolicy';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { TERMS_VERSION } from '../lib/termsVersion';
import { GUARANTEE_SUMMARY, GUARANTEE_LIMIT } from '../data/guarantee';

const CONTACT_EMAIL = 'contact@vveclean.co.uk';
// Derived from TERMS_VERSION (single source of truth, shared with the
// booking page's terms-acceptance record) so this display date can never
// drift out of sync with the version actually being recorded.
const LAST_UPDATED = new Date(`${TERMS_VERSION}T00:00:00Z`)
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

interface Section {
  id: string;
  title: string;
  content: React.ReactNode;
}

const sections: Section[] = [
  {
    id: 'about',
    title: '1. About VVE Clean',
    content: (
      <p>
        These Terms of Service govern your use of the services provided by <strong>VVE LIMITED</strong>{' '}
        (trading as <strong>VVE Clean</strong>), Company Registration Number 17234391, registered in England
        and Wales. By requesting a quote, making a booking, or using our services, you agree to these terms.
      </p>
    ),
  },
  {
    id: 'services',
    title: '2. Services Provided',
    content: (
      <>
        <p>VVE Clean provides professional cleaning services, including but not limited to:</p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'Carpet cleaning',
            'Sofa and upholstery cleaning',
            'Rug cleaning as a photo-assessed add-on to a qualifying clean',
            'End of tenancy cleaning',
            'Move-in deep cleaning',
            'After builders cleaning',
            'General deep cleaning',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-3">
          We operate primarily across East and North London. Service availability may vary by location —
          please contact us to confirm we cover your area.
        </p>
      </>
    ),
  },
  {
    id: 'quotes',
    title: '3. Quotes and Pricing',
    content: (
      <>
        <p>
          Quotes are based on the information and photos you provide, the size of the property, and the
          service type. Our standard prices are listed on our website and apply to properties in normal,
          reasonably clean condition.
        </p>
        <p className="mt-3">{VAT_NOTE}</p>
        <p className="mt-3">
          We reserve the right to revise a quote before starting work if, upon arrival, the actual
          condition or size of the job differs significantly from what was described or shown. This may
          include (but is not limited to) heavy soiling, mould, excessive rubbish, biohazard contamination,
          pet accidents, strong odours, or large or permanent stains. In such cases, we will explain the
          issue and confirm any revised price with you before proceeding.
        </p>
        <p className="mt-3">
          No extra work will begin, and no price change will apply, without your agreement. If we believe the
          job differs materially from what was quoted, we will pause and discuss it with you before continuing.
        </p>
      </>
    ),
  },
  {
    id: 'bookings',
    title: '4. Booking Requests and Confirmation',
    content: (
      <>
        <p>
          Sending your preferred date and arrival window through the website is a <strong>booking request</strong>,
          not a confirmed appointment. No payment is taken when you send that request. We review availability
          and contact you with a time we can offer.
        </p>
        <p className="mt-3">
          We’ll tell you before you agree whether your job needs a £30 deposit. After we agree the scope, final price and time,
          we email your booking details. If a deposit is required, we confirm your appointment when we receive it.
          Otherwise we confirm your appointment directly. Any deposit is credited towards your agreed total. Sending the initial request
          does not oblige you to accept an alternative time and does not create a payment obligation.
        </p>
        <p className="mt-3">
          <strong>If we cannot offer your requested slot.</strong> We will contact you with the closest alternatives
          we can offer. If none works for you, you can decline them and nothing is charged.
        </p>
        <p className="mt-3">
          The remaining balance is due after the service has been completed and you have had the opportunity
          to check the work, unless a different payment arrangement has been agreed in writing in advance.
        </p>
      </>
    ),
  },
  {
    id: 'cancellations',
    title: '5. Cancellations and Rescheduling',
    content: (
      <>
        <p>
          {CANCELLATION_NOTICE}
        </p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            RESCHEDULING_NOTICE,
            LATE_CHANGE_NOTICE,
            CANCELLATION_RIGHTS,
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-3">
          We may also need to reschedule in exceptional circumstances (for example, severe weather, staff
          illness, or vehicle issues). We will notify you as soon as possible and offer the earliest
          available alternative date.
        </p>
      </>
    ),
  },
  {
    id: 'customer-responsibilities',
    title: '6. Customer Responsibilities',
    content: (
      <>
        <p>To allow us to carry out your service properly, you agree to:</p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'Provide accurate property address, contact details, and a correct description of the job',
            'Arrange suitable parking or access at no additional cost where possible',
            'Ensure access to the property at the agreed date and time',
            'Ensure electricity and hot water are available on the day of the service, unless otherwise agreed',
            'Remove or store fragile, valuable, or sentimental items before the clean',
            'Inform us in advance of any delicate fabrics, previous damage, or conditions that could affect the service',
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
    id: 'results',
    title: '7. Stains, Results, and Limitations',
    content: (
      <p>
        We always aim to achieve the best possible results for every job. However, we cannot guarantee the
        complete removal of every stain, odour, mark, or discolouration. Results depend on the type of
        material, the nature and age of the stain, previous treatments, and the condition of the item.
        We are not responsible for pre-existing damage, normal wear and tear, fabric shrinkage or colour
        change where we have disclosed a risk before starting, or dye transfer from rugs, carpets, or
        upholstery. We will always raise any concerns before beginning work.
      </p>
    ),
  },
  {
    id: 'access',
    title: '8. Access and No-Show',
    content: (
      <p>
        If our team arrives at the agreed time and cannot gain access to the property — whether due to
        incorrect address details, locked premises, or no response — we may treat this as a failed
        appointment. A call-out charge applies only if it was stated and agreed in writing when the appointment was
        confirmed. We will always attempt to contact you before leaving.
      </p>
    ),
  },
  {
    id: 'payment',
    title: '9. Payment',
    content: (
      <>
        <p>
          No payment is collected when you send a booking request. If we agree a £30 deposit with you,
          we’ll email instructions for paying by card or bank transfer. Any deposit you pay comes off the agreed total. The remaining balance is normally due after the service
          has been completed and you have had an opportunity to check the work. Any different payment arrangement
          will be agreed with you in writing before the appointment.
        </p>
        <p className="mt-3">
          {COMMERCIAL_PAYMENT_NOTE} Late payment
          may result in suspension of future bookings.
        </p>
      </>
    ),
  },
  {
    id: 'liability',
    title: '10. Liability',
    content: (
      <>
        <p>
          VVE LIMITED is fully insured for public liability and cleaning services. If we cause damage to
          your property through our own negligence, please report it immediately (see Section 11).
        </p>
        <p className="mt-3">We are not liable for:</p>
        <ul className="mt-3 space-y-2 list-none">
          {[
            'Pre-existing damage or defects not reported to us before the service',
            'Normal wear and tear on fabrics, carpets, or surfaces',
            'Shrinkage, colour fading, or fabric damage where a risk was disclosed to the customer before work began and the customer chose to proceed',
            'Results affected by inaccurate or incomplete information provided by the customer',
            'Items of value, cash, or personal belongings left unsecured in the property',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-silver-700">
              <span className="w-1.5 h-1.5 rounded-full bg-royal-500 flex-shrink-0 mt-2" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-3">
          Our total liability in any claim shall not exceed the total amount paid for the specific service
          to which the claim relates, except where required by law.
        </p>
      </>
    ),
  },
  {
    id: 'complaints',
    title: '11. Complaints',
    content: (
      <p>
        If you are unhappy with any aspect of our service, please contact us as soon as possible — ideally
        after the service has been completed. Please provide your contact details, booking reference,
        a description of the issue, and photos where relevant. We will investigate promptly and aim to resolve
        any complaint within a reasonable timeframe. You can reach us at{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="text-royal-600 hover:underline">{CONTACT_EMAIL}</a>{' '}
        or by calling <a href="tel:02080502233" className="text-royal-600 hover:underline">020 8050 2233</a>.
      </p>
    ),
  },
  {
    id: 'reclean',
    title: 'End of tenancy re-clean promise',
    content: <><p>{GUARANTEE_SUMMARY}</p><p className="mt-3">{GUARANTEE_LIMIT}</p><p className="mt-3">See <Link to="/end-of-tenancy-cleaning-london#guarantee" className="text-royal-700 underline">the covered tasks and exclusions</Link>. This promise applies to bookings made under these terms; existing confirmed bookings retain their agreed terms.</p></>,
  },
  {
    id: 'changes',
    title: '12. Changes to These Terms',
    content: (
      <p>
        We may update these Terms of Service from time to time. The current version will always be available
        on our website. Continued use of our services after changes are posted constitutes acceptance of the
        updated terms. We will not apply changes retroactively to bookings already confirmed.
      </p>
    ),
  },
  {
    id: 'governing-law',
    title: '13. Governing Law',
    content: (
      <p>
        These terms are governed by the law of England and Wales. Any disputes arising under them will be
        subject to the exclusive jurisdiction of the courts of England and Wales.
      </p>
    ),
  },
  {
    id: 'contact',
    title: '14. Contact',
    content: (
      <p>
        If you have any questions about these terms, please contact us:
        <br /><br />
        <strong>VVE LIMITED (trading as VVE Clean)</strong><br />
        <Link to={COMPANY_DETAILS_HREF} className="text-royal-600 underline">View company details</Link><br />
        Email: <a href={`mailto:${CONTACT_EMAIL}`} className="text-royal-600 hover:underline">{CONTACT_EMAIL}</a><br />
        Phone: <a href="tel:02080502233" className="text-royal-600 hover:underline">020 8050 2233</a>
      </p>
    ),
  },
];

export default function TermsOfServicePage() {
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
            Terms of Service
          </h1>
          <p className="text-silver-300 text-base max-w-xl mx-auto">
            The terms that apply when you use VVE Clean services.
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

        {/* Website attribution is separate from the versioned booking agreement. */}
        <aside aria-labelledby="maps-terms" className="mt-10 text-silver-700 text-sm leading-relaxed">
          <h2 id="maps-terms" className="mb-2 font-semibold text-navy-900">Google Maps reviews</h2>
          The Google rating and review count come from Google Maps. Use of this content is subject to{' '}
          <a href="https://policies.google.com/terms" className="text-royal-600 underline">Google’s Terms of Service</a> and{' '}
          <a href="https://www.google.com/help/terms_maps/" className="text-royal-600 underline">Google Maps’ additional terms</a>.
        </aside>

        {/* Back link */}
        <div className="mt-10 flex gap-6 text-sm">
          <Link to="/" className="text-royal-600 hover:underline">← Back to Home</Link>
          <Link to="/privacy-policy" className="text-royal-600 hover:underline">Privacy Policy →</Link>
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
