import { COMMERCIAL_PAYMENT_NOTE } from './businessPolicy';

// Commercial FAQ and structured data, shared by the current and redesigned
// Commercial page so the visible answers and the schema cannot drift.
export const FAQS = [
  {
    q: 'Do you have insurance and RAMS?',
    a: 'VVE Clean carries £5m public liability insurance and can provide the insurance certificate on request. If your site requires RAMS or another document, include that in the enquiry so it can be confirmed in the written scope.',
  },
  {
    q: 'Can you clean outside opening hours?',
    a: 'Tell us the access window your site needs. Any out-of-hours visit, keyholding or alarm arrangement must be confirmed in the written scope before work starts.',
  },
  {
    q: 'How does billing work?',
    a: COMMERCIAL_PAYMENT_NOTE,
  },
  {
    q: 'Is there a minimum contract length?',
    a: 'The minimum term and notice period are shown in the written quote so both sides can review them before agreeing a contract.',
  },
];

export const SCHEMA = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Service',
      name: 'Commercial cleaning',
      description: 'Contract cleaning for offices, shops, cafés and retail units across East and North London.',
      provider: { '@type': 'LocalBusiness', name: 'VVE Clean' },
      areaServed: 'East and North London',
    },
    {
      '@type': 'Service',
      name: 'Communal area cleaning',
      description: 'Scheduled cleaning of communal hallways, stairwells, lifts and bin stores for residential blocks and landlords.',
      provider: { '@type': 'LocalBusiness', name: 'VVE Clean' },
      areaServed: 'East and North London',
    },
  ],
});
