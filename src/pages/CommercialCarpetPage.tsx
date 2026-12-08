import ServiceLandingLayout, { type ServiceLandingData } from '../components/ServiceLandingLayout';
import { Moon, FileText, Zap, Calendar } from 'lucide-react';
import BeforeAfterTile from '../components/gallery/BeforeAfterTile';
import { GALLERY_MEDIA, type GalleryBeforeAfterItem } from '../data/galleryMedia';
import { useResolvedWebsiteMedia } from '../lib/websiteMediaPositions';
import { FAQS, SCHEMA } from '../data/commercialCarpetContent';

const WA = 'https://wa.me/447845451111?text=Hi%20VVE%20Clean%2C%20commercial%20carpet%20clean%20please.%20Address%3A%20';
const officeResult = GALLERY_MEDIA.carpet.find((item): item is GalleryBeforeAfterItem => item.id === 'carpet-office' && item.type === 'before-after');
function CommercialProof() {
  const [result] = useResolvedWebsiteMedia(officeResult ? [officeResult] : []);
  return result ? <section className="bg-surface px-4 py-16" aria-label="Commercial carpet cleaning result"><div className="mx-auto max-w-3xl"><h2 className="mb-6 font-display text-3xl font-bold text-navy-900">An office carpet before and after cleaning</h2><BeforeAfterTile entry={result} placeholderLabel="Office carpet" /></div></section> : null;
}

const DATA: ServiceLandingData = {
  schema: SCHEMA,
  breadcrumb: 'Commercial Carpet Cleaning London',

  eyebrow: 'Commercial Carpet Cleaning',
  h1: 'Commercial Carpet Cleaning London',
  h1Highlight: '',
  heroSubtitle: 'Carpet cleaning for offices, hotels and retail sites. Send the floor area, postcode and access times for a quote.',
  heroBadges: [
    // Was "Out-of-hours visits available" — an unqualified standing claim.
    // The schema on this same page already says such visits "can be
    // arranged", which is the accurate framing.
    'Out-of-hours visits can be arranged',
    '£5m public liability insured',
    'RAMS & method statements on request',
  ],
  primaryHref: WA,
  primaryLabel: 'Request a site assessment',
  primaryIsWa: true,
  secondaryHref: '/commercial',
  secondaryLabel: 'All commercial services',

  introH2: 'Plan the clean around your opening hours',
  introText:
    'Commercial carpet cleaning is planned around the carpet type, traffic, access and the hours your site can accommodate. We inspect the areas, agree the scope and provide a written quote before work starts. Send the address and approximate floor area to begin.',

  // Every card states only what is settled in the written scope before work
  // starts. Earlier wording promised no disruption, RAMS before any job, a
  // 2–3 hour drying time, priority booking and consolidated invoicing, and
  // implied an existing facilities-management client base — none of which is
  // confirmed. See docs/FINAL_COMPLETION_LOG.md.
  benefitsH2: 'What we agree before a commercial carpet clean',
  benefits: [
    {
      icon: <Moon size={28} />,
      title: 'Access and timing',
      body: 'Tell us when the space can be cleared and when people need to use it again. We confirm the visit window and access arrangements before booking.',
    },
    {
      icon: <FileText size={28} />,
      title: 'RAMS available on request',
      body: 'Risk assessments and method statements are available on request at no extra charge, and the documents your site requires are listed in the written scope. £5m public liability insurance; certificate on request.',
    },
    {
      icon: <Zap size={28} />,
      title: 'Commercial extraction equipment',
      body: 'Hot-water extraction removes most of the moisture at the end of the clean. Drying time depends on the carpet construction, ventilation and site conditions, and we give you an estimate for your site after the inspection.',
    },
    {
      icon: <Calendar size={28} />,
      title: 'Regular maintenance',
      body: 'A recurring schedule can be included in the written quote. Visit frequency, invoicing and notice terms are agreed in writing before the contract starts.',
    },
  ],

  whyH2: 'Your commercial carpet quote',
  whyPoints: [
    'Free site visit and fixed written quote — no obligation',
    'Pre-inspection of traffic patterns and stain types',
    'Pre-treatment on high-traffic zones and stains',
    'Hot-water extraction with commercial-grade equipment',
    'Insurance certificate available on request',
    'Required site documents confirmed in the written scope',
    'Visit timing agreed around site access',
    'Billing and notice terms confirmed before a contract starts',
  ],

  pricingH2: 'Commercial carpet cleaning pricing',
  pricingIntro:
    'Commercial pricing is based on area, access, carpet construction, condition and the agreed task list. A written quote is supplied before work is agreed.',
  pricingNote:
    'Send the site address, approximate floor area and preferred visit window on WhatsApp. VVE Clean will reply with the next steps for reviewing the site.',
  pricingCta: {
    href: WA,
    label: 'Request a site visit',
    isWa: true,
  },

  faqs: FAQS,
  proofSection: <CommercialProof />,
  sectionOrder: ['intro', 'proof', 'benefits', 'why', 'pricing', 'faq', 'related'],

  relatedLinks: [
    { href: '/commercial', label: 'All Commercial Services' },
    { href: '/carpet-cleaning-london', label: 'Residential Carpet Cleaning' },
    { href: '/end-of-tenancy-cleaning-london', label: 'End of Tenancy Cleaning' },
    { href: '/after-builders-cleaning-london', label: 'After Builders Cleaning' },
    { href: '/pricing', label: 'Pricing' },
  ],

  ctaH2: 'Get a quote for your commercial carpets',
  ctaBody:
    'Send the address, approximate floor area and access requirements. VVE Clean will confirm the review process and provide a written quote before work starts.',
  ctaPrimary: {
    href: WA,
    label: 'WhatsApp your site address',
    isWa: true,
  },
  ctaSecondary: { href: 'tel:02080502233', label: 'Call 020 8050 2233', isTel: true },
};

export default function CommercialCarpetPage() {
  return <ServiceLandingLayout data={DATA} />;
}
