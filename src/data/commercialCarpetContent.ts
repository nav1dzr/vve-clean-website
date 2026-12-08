// Single source for the visible accordion and the FAQPage schema — see the
// same note in EndOfTenancyPage.tsx. The schema previously carried an
// unconfirmed claim about an existing client base and about priority
// scheduling and consolidated invoicing; only what is agreed in the written
// scope is stated here.
export const FAQS = [
  {
    q: 'Can you clean commercial carpets outside business hours?',
    a: 'Early-morning, evening and weekend visits can be arranged. The visit window is agreed with you in writing before the work is confirmed, along with any keyholding or alarm arrangements the site needs.',
  },
  {
    q: 'How is commercial carpet cleaning priced?',
    a: 'We price from the area, access, carpet construction, condition and agreed scope. After reviewing the site, VVE Clean provides a written quote before work is agreed.',
  },
  {
    q: 'What carpet types can you clean commercially?',
    a: 'We clean commercial loop-pile, cut-pile and carpet tile installations using hot-water extraction. For specialist or heritage carpets, we carry out a pre-inspection and may recommend a low-moisture method instead.',
  },
  {
    q: 'Do you provide RAMS?',
    a: 'Yes. Risk assessments and method statements are available on request at no extra charge, and the documents your site requires are confirmed in the written scope before work starts. We also carry £5m public liability insurance.',
  },
  {
    q: 'Can you set up a regular maintenance contract?',
    a: 'A maintenance schedule can be included in the quote. Visit frequency, invoicing and notice terms are agreed in writing before the contract starts.',
  },
];

export const SCHEMA = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.vveclean.co.uk' },
        { '@type': 'ListItem', position: 2, name: 'Commercial Carpet Cleaning London', item: 'https://www.vveclean.co.uk/commercial-carpet-cleaning-london' },
      ],
    },
    {
      '@type': 'Service',
      name: 'Commercial Carpet Cleaning London',
      description:
        'Professional commercial carpet cleaning for offices, hotels and retail units across London. Out-of-hours visits can be arranged and RAMS are available on request — priced from the area and agreed scope, with a written quote before work starts.',
      provider: { '@type': 'LocalBusiness', name: 'VVE Clean', url: 'https://www.vveclean.co.uk', telephone: '+442080502233' },
      areaServed: 'London',
      url: 'https://www.vveclean.co.uk/commercial-carpet-cleaning-london',
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAQS.map((faq) => ({
        '@type': 'Question',
        name: faq.q,
        acceptedAnswer: { '@type': 'Answer', text: faq.a },
      })),
    },
  ],
});

/** What we need for a written commercial carpet quote (shown on the page and used to start the enquiry). */
export const COMMERCIAL_CARPET_NEEDS = [
  ['Site address', 'And the floors or rooms with carpet to clean.'],
  ['Approximate floor area', 'Square metres if you know them, or the number and size of rooms.'],
  ['Carpet type and condition', 'Tiles, loop or cut pile; traffic lanes, spills and stains, with photos if you can.'],
  ['Access', 'Floor, lift, parking or loading, keys and any alarm.'],
  ['The hours available', 'When the space can be cleared, and when people need it back.'],
  ['Site documents', 'RAMS, insurance certificate or sign-in rules your site needs.'],
] as const;

export const COMMERCIAL_CARPET_ENQUIRY = ['Commercial carpet cleaning', ...COMMERCIAL_CARPET_NEEDS.map(([label]) => `${label}:`)].join('\n');
