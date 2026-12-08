import CarpetProcessSection from '../components/carpet/CarpetProcessSection';
import { Fragment } from 'react';
import ServiceLandingLayout, { type ServiceLandingData } from '../components/ServiceLandingLayout';
import AreaProofSection from '../components/areas/AreaProofSection';
import AreaServiceShowcase from '../components/areas/AreaServiceShowcase';
import AreaVisitGuide from '../components/areas/AreaVisitGuide';
import type { AreaInfo } from '../data/areas';
import { buildAreaFaqs, buildAreaSchema } from '../data/areaContent';

function buildAreaLandingData(area: AreaInfo): ServiceLandingData {
  const covered = area.coverageConfirmed !== false;
  const whatsapp = `https://wa.me/447845451111?text=${encodeURIComponent(`Hi VVE Clean, I would like a cleaning quote in ${area.name}. My full postcode is `)}`;

  return {
    schema: buildAreaSchema(area),
    breadcrumb: `Cleaning in ${area.name}`,
    eyebrow: 'East & North London cleaning',
    h1: covered ? `Cleaning in ${area.name}` : `Check cleaning availability in ${area.name}`,
    h1Highlight: '',
    heroSubtitle: covered ? `Carpets, sofas or a full move-out clean in ${area.postcodes.join(', ')}. Choose your service to see the price and request a date.` : 'Send your full postcode and the service you need. We will check whether a visit is possible before you book.',
    heroBadges: covered ? ['Request with no payment'] : ['Check your full postcode first'],
    heroCompactMobile: true,
    heroGoogleBadge: true,
    heroTrustLine: '£5m public liability insurance',
    primaryHref: covered ? '#area-services' : whatsapp,
    primaryLabel: covered ? 'Choose my service' : 'Check my postcode',
    primaryIsWa: !covered,
    secondaryHref: covered ? whatsapp : 'tel:02080502233',
    secondaryLabel: covered ? 'Ask us on WhatsApp' : 'Call 020 8050 2233',
    secondaryIsWa: covered,
    mobileLandingAction: covered
      ? { href: '#area-services', label: 'Choose my service', helpHref: whatsapp }
      : { href: whatsapp, label: 'Check my postcode', isWa: true },

    // These shared-layout sections are omitted: the service chooser and visit
    // guide carry the useful content without repeating the hero introduction.
    introH2: '',
    introText: '',
    benefitsH2: '',
    benefits: [],
    whyH2: '',
    whyPoints: [],

    proofSection: (
      <Fragment>
        {covered && <AreaServiceShowcase area={area} />}
        {covered && <AreaProofSection area={area} />}
        <AreaVisitGuide area={area} />
      </Fragment>
    ),
    processSection: covered ? <CarpetProcessSection compact /> : undefined,
    sectionOrder: covered ? ['proof', 'process', 'faq', 'related'] : ['proof', 'faq', 'related'],
    faqs: buildAreaFaqs(area),
    relatedLinks: [
      { href: '/after-builders-cleaning-london', label: 'After builders cleaning' },
      { href: '/commercial', label: 'Commercial & communal cleaning' },
      { href: '/pricing', label: 'All services & prices' },
    ],
    ctaH2: covered ? `Arrange your clean in ${area.name}` : 'Check your postcode with VVE Clean',
    ctaBody: covered ? 'Send your request with no payment. We’ll agree the work, final price and time, then email your booking details and any deposit payment instructions. If a deposit is requested, your appointment is confirmed once it is paid.' : 'Include the full postcode, service and preferred date in your message. We will check availability before you send a booking request.',
    ctaPrimary: covered ? { href: '#area-services', label: 'Choose my service' } : { href: whatsapp, label: 'Check my postcode', isWa: true },
    ctaSecondary: { href: 'tel:02080502233', label: 'Call 020 8050 2233', isTel: true },
  };
}

export default function AreaPage({ area }: { area: AreaInfo }) {
  return <ServiceLandingLayout data={buildAreaLandingData(area)} />;
}