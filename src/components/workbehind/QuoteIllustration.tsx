// Spot illustrations for the four instant-quote services. Shared ink, paper and brass
// keep the tools and furniture legible at both sizes without fetching gallery photos.
import type { HomepageQuoteService } from '../HomeServiceSelector';

export default function QuoteIllustration({service}: {service: HomepageQuoteService}) {
  return <svg viewBox="0 0 152 92" aria-hidden="true" focusable="false" className="qq-art"
    fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="76" cy="77" rx="60" ry="7" stroke="none" fill="currentColor" opacity=".13" />
    {service === 'carpet' ? <>
      <path d="m18 68 34-23 84 11-36 24z" fill="#fdfaf3"/>
      <path d="m42 71 33-23 28 4-33 22Z" fill="#75a2d5" stroke="none"/>
      <path d="m24 71-4 3m11-2-4 3m11-2-4 3m11-2-4 3m11-2-4 3m11-2-4 3m11-2-4 3m11-2-4 3m11-2-4 3m11-2-4 3m11-2-4 3" strokeWidth="1.4"/>
      <path d="M103 32C146 18 146 66 112 64" strokeWidth="6"/>
      <path d="M103 32C146 18 146 66 112 64" stroke="#fdfaf3" strokeWidth="2"/>
      <path d="m77 51 34-42q4-4 8 0l4 4-6 6-3-3-31 40Z" fill="#fff"/>
      <path d="m93 32 7 6 11-14-7-6Z" fill="#f2ae1c"/>
      <path d="M56 59 73 45l11 1 10 18Z" fill="#f2ae1c"/>
      <path d="m56 59 38 5-2 5-39-5Z" fill="currentColor"/>
      <path d="M48 23v14m-7-7h14M35 15v7m-3.5-3.5h7"/>
    </> : service === 'upholstery' ? <>
      <path d="M30 64 25 30Q23 18 35 18h81q12 0 11 12l-5 34Z" fill="#fff8ea"/>
      <path d="M34 48v-17q0-7 7-7h26q7 0 7 7v18m3 0V31q0-7 7-7h27q7 0 7 7v17" fill="#f8cc69"/>
      <path d="m26 68 2 10h7l3-10m76 0 3 10h7l2-10" fill="currentColor"/>
      <path d="M24 69V52h104v17Z" fill="#f8cc69"/>
      <rect x="31" y="46" width="45" height="13" rx="5" fill="#fff8ea"/>
      <rect x="76" y="46" width="45" height="13" rx="5" fill="#fff8ea"/>
      <rect x="15" y="37" width="18" height="33" rx="6" fill="#fff8ea"/>
      <rect x="119" y="37" width="18" height="33" rx="6" fill="#fff8ea"/>
      <path d="m40 30 18-5 6 18-19 3Z" fill="#628fc1"/>
      <path d="M105 31v9m-4-5h8M124 6v13m-6-6h12m-36-5v5m-2-3h4"/>
    </> : service === 'end_of_tenancy' ? <>
      <path d="M29 77V25L63 9l35 16v52Z" fill="#fbf9ef"/>
      <path d="M23 28 63 8l40 20m-65-6v-9h8v5" strokeWidth="3"/>
      <path d="M38 77V35h36v42Z" fill="#679f93"/>
      <path d="M43 39h26v29H43zM62 54h6M82 35h9v14h-9z"/>
      <path d="M111 47a15 15 0 1 0-12-12L74 60l1 12 10-1 2-8 8-1 1-6 6-1Z" fill="#f2ae1c"/>
      <circle cx="117" cy="29" r="5" fill="#fbf9ef"/>
      <path d="m122 29 8-8q6-7 1-11t-11 1l-8 8M12 77h128m-60-14 20-20"/>
    </> : <>
      <path d="m31 37 41 8 51-9v34L75 82l-44-9Z" fill="#fff8ec"/>
      <path d="m74 46 49-10v34L75 82Z" fill="#eba579"/>
      <path d="m32 37 42-10 49 9-49 10Z" fill="currentColor"/>
      <path d="m32 37-9-11 42-10 9 11m0 0 16-10 40 9-7 10" fill="#fff8ec"/>
      <path d="M68 40Q45 34 50 13q16-1 18 27ZM71 39q-4-23 12-29 8 15-12 29ZM72 41q6-19 21-16 1 10-21 16Z" fill="#67a99b"/>
      <path d="m32 37 42 9-11 13-44-9ZM74 46l49-10 14 13-48 11Z" fill="#f9d59a"/>
      <path d="M44 62v9m-4-5 4-5 4 5m8 0v7m-4-4 4-5 4 5M97 67l15-4"/>
    </>}
  </svg>;
}
