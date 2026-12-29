import { COMPANY_IDENTITY, PUBLIC_CONTACT_ADDRESS, PUBLIC_REGISTERED_OFFICE } from '../data/companyDisclosure';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { BOOKING_REQUEST_NOTE } from '../data/businessPolicy';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import MobileStickyFooter from '../components/MobileStickyFooter';
import TeamSection from '../components/TeamSection';
import { COVERAGE_SUMMARY, COVERAGE_POSTCODE_LIST } from '../data/pricing';
import { useWebsiteMediaPosition } from '../lib/websiteMediaPositions';

const principles = [
  'A written scope and clear price before work starts',
  'Direct contact with VVE Clean if plans or access details change',
  'Photos and practical notes where they help document the job',
];

// Facts only — every line here is verifiable from the pricing catalogue, the
// published coverage list or Companies House. Nothing about team size,
// tenure, headcount or credentials appears anywhere on this page, because
// none of that is confirmed. When an owner-approved photograph is available
// it replaces this card in the same grid column; no other change is needed.
const atAGlance = [
  { label: 'Services', value: 'End of tenancy, carpet, sofa & upholstery, after-builders and commercial cleaning' },
  { label: 'Coverage', value: `${COVERAGE_SUMMARY} — ${COVERAGE_POSTCODE_LIST}` },
  { label: 'Insurance', value: '£5m public liability. Certificate available on request.' },
  { label: 'Pricing', value: 'Published prices for standard services, with any extras shown before a booking is accepted' },
];

export default function AboutPage() {
  const photo = useWebsiteMediaPosition('about-equipment-image', { type: 'photo' as const, id: 'about-equipment', src: '/gallery/van-equipment.webp', alt: 'VVE Clean van and cleaning equipment', label: 'VVE Clean van and cleaning equipment' })!;
  return (
    <div className="mobile-page-bottom min-h-screen bg-white lg:pb-0">
      <Navbar />
      <main id="main-content">
        <section className="navy-gradient px-4 pb-16 pt-32 text-white">
          <div className="mx-auto max-w-5xl">
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-sky-200">About VVE Clean</p>
            <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-tight sm:text-5xl">
              Meet VVE Clean
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-sky-50 sm:text-lg">
              We clean carpets, upholstery and properties across East and North London, from a sofa at home to an empty flat ready for its next tenant. We welcome enquiries from across London and check availability by postcode.
            </p>
          </div>
        </section>

        <section className="border-b border-line bg-surface px-4 py-14 sm:py-16">
          <div className="mx-auto grid max-w-5xl gap-6 rounded-3xl border border-sky-200 bg-white p-7 shadow-[0_18px_55px_rgba(16,80,130,0.10)] sm:p-10 lg:grid-cols-[0.8fr_1fr] lg:items-center">
            <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
              <img src={photo.src} alt={photo.alt} width={800} height={600} loading="lazy" decoding="async" className="h-auto w-full" />
              <figcaption className="px-4 py-3 text-xs leading-relaxed text-slate-600">{photo.label}</figcaption>
            </figure>
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-royal-700">Our story</p>
              <h2 className="font-display text-3xl font-bold text-navy-900">We started together</h2>
              <p className="mt-4 text-base leading-7 text-muted">
                VVE Clean began with three friends who had been working for different companies. We brought that experience together and started one cleaning business. When you contact us, you speak directly with the VVE Clean team about the work your property needs.
              </p>
            </div>
          </div>
        </section>

        <section className="px-4 py-16 sm:py-20">
          <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div>
              <p className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-royal-600">How we work</p>
              <h2 className="font-display text-3xl font-bold text-navy-900 sm:text-4xl">A local team you can contact directly</h2>
              <p className="mt-5 leading-7 text-muted">
                You can call, email or message VVE Clean before booking. Tell us the service, property details and preferred date. {BOOKING_REQUEST_NOTE}
              </p>
              <ul className="mt-7 space-y-4">
                {principles.map((item) => (
                  <li key={item} className="flex gap-3 text-ink">
                    <CheckCircle2 className="mt-0.5 shrink-0 text-royal-500" size={20} aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-3xl border border-line bg-surface p-7 sm:p-8">
              <h2 className="font-display text-xl font-bold text-navy-900">VVE Clean at a glance</h2>
              <dl className="mt-5 space-y-4">
                {atAGlance.map((item) => (
                  <div key={item.label}>
                    <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-royal-600">{item.label}</dt>
                    <dd className="mt-1 text-sm leading-6 text-ink">{item.value}</dd>
                  </div>
                ))}
              </dl>
              <Link
                to="/pricing"
                className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-royal-500 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-royal-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-royal-600"
              >
                See all prices
              </Link>
            </div>
          </div>
        </section>

        <TeamSection />

        <section className="px-4 pb-16">
          <div className="mx-auto max-w-5xl rounded-3xl border border-line bg-surface p-7 sm:p-10">
            <h2 className="font-display text-2xl font-bold text-navy-900">Check our Checkatrade profile</h2>
            <p className="mt-4 leading-7 text-muted">
              You can find VVE Limited on Checkatrade and read the customer reviews published on our profile.
            </p>
            <a
              href="https://www.checkatrade.com/trades/vvelimited"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-royal-500 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-royal-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-royal-600"
            >
              See our Checkatrade profile
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </section>

        <section id="company-details" aria-labelledby="company-details-title" className="scroll-mt-28 bg-surface px-4 py-16">
          <div className="mx-auto max-w-5xl rounded-3xl border border-line bg-white p-7 sm:p-10">
            <ShieldCheck className="text-royal-500" size={30} aria-hidden="true" />
            <h2 id="company-details-title" className="mt-4 font-display text-2xl font-bold text-navy-900">Company details</h2>
            <p className="mt-4 leading-7 text-muted">{COMPANY_IDENTITY}</p>
            {PUBLIC_CONTACT_ADDRESS !== PUBLIC_REGISTERED_OFFICE && (
              <div className="mt-5">
                <h3 className="font-semibold text-navy-900">Contact address</h3>
                <p className="mt-1 leading-7 text-muted">{PUBLIC_CONTACT_ADDRESS}</p>
                <p className="mt-2 text-sm text-muted">No walk-ins. We visit your property by appointment.</p>
              </div>
            )}
            {PUBLIC_REGISTERED_OFFICE ? (
              <div className="mt-5">
                <h3 className="font-semibold text-navy-900">Registered office</h3>
                <p className="mt-1 leading-7 text-muted">{PUBLIC_REGISTERED_OFFICE}</p>
                <p className="mt-2 text-sm text-muted">For correspondence only. Our team visits your property by appointment.</p>
              </div>
            ) : (
              <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                <strong>Preview only.</strong> The registered office address is awaiting verification before publication.
              </p>
            )}
          </div>
        </section>
      </main>
      <Footer />
      <MobileStickyFooter />
    </div>
  );
}
