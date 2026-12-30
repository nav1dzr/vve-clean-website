import type { AreaInfo } from './areas';
import { BOOKING_REQUEST_NOTE } from './businessPolicy';
import { COVERAGE_SUMMARY } from './pricing';

// Area page FAQ and structured data, shared by the current and redesigned
// area template so the visible answers and the schema cannot drift.
// The visible accordion and FAQPage schema share these exact answers.
export function buildAreaFaqs(area: AreaInfo): { q: string; a: string }[] {
  if (area.coverageConfirmed === false) {
    return [{
      q: `Do you currently cover ${area.name}?`,
      a: `We check jobs in ${area.name} individually. Send us the full postcode and the service you need so we can confirm availability and any travel requirements before booking.`,
    }];
  }
  return [
    {
      q: `Do you charge more to clean in ${area.name}?`,
      a: `We use the same published service prices throughout our confirmed coverage area, including ${area.name}. The total depends on your property, the work selected and its condition. Parking and any applicable Congestion Charge are shown separately and agreed before the appointment.`,
    },
    {
      q: `Which ${area.name} postcodes do you cover?`,
      a: `Our published coverage for ${area.name} is ${area.postcodes.join(', ')}. Send your full postcode if it is not listed so we can check before you book.`,
    },
    {
      q: `What areas near ${area.name} do you also cover?`,
      a: `Nearby published areas include ${area.neighbourAreas.join(', ')}, along with the rest of our ${COVERAGE_SUMMARY} coverage area. Elsewhere in London? Send your full postcode and the service you need so we can check availability.`,
    },
    {
      q: `Which cleaning services can I book in ${area.name}?`,
      a: 'You can request end of tenancy, move-in, carpet, sofa and upholstery, after-builders or commercial cleaning. We confirm availability for your postcode, service and preferred date.',
    },
    {
      q: `How do I get a price for a property in ${area.name}?`,
      a: 'Choose a service to see its prices and use the quote builder. For unusual staining or after-builders work, send photos and property details so we can assess the work before confirming a price.',
    },
    {
      q: `Do you need parking in ${area.name}?`,
      a: 'Our team carries equipment, so we need to park reasonably close to the property. Tell us whether free parking is available when you send your request. If it is not, we agree an estimated parking allowance with you before confirming the appointment. Parking is charged at the actual cost, and the final balance is adjusted if it costs less or more than the estimate.',
    },
    {
      q: 'Does sending a request confirm my appointment?',
      a: `A request lets us check availability; it is not a confirmed appointment. ${BOOKING_REQUEST_NOTE}`,
    },
  ];
}

export function buildAreaSchema(area: AreaInfo): string {
  const covered = area.coverageConfirmed !== false;
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.vveclean.co.uk' },
          { '@type': 'ListItem', position: 2, name: `Cleaning in ${area.name}`, item: `https://www.vveclean.co.uk/cleaning-${area.slug}` },
        ],
      },
      ...(covered ? [{
        '@type': 'Service',
        name: `Cleaning services in ${area.name}, London`,
        description: `End of tenancy, carpet and upholstery cleaning in ${area.name}. Scope, final price and time are agreed before VVE Clean confirms the appointment.`,
        serviceType: ['End of tenancy cleaning', 'Carpet cleaning', 'Upholstery cleaning'],
        provider: { '@type': 'LocalBusiness', name: 'VVE Clean', url: 'https://www.vveclean.co.uk', telephone: '+442080502233' },
        areaServed: area.postcodes.join(', '),
        url: `https://www.vveclean.co.uk/cleaning-${area.slug}`,
      }] : []),
      {
        '@type': 'FAQPage',
        mainEntity: buildAreaFaqs(area).map((faq) => ({
          '@type': 'Question', name: faq.q, acceptedAnswer: { '@type': 'Answer', text: faq.a },
        })),
      },
    ],
  });
}
