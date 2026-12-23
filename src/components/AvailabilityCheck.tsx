import { useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { availableBookingWindows, isValidBookingDate, todayLondonIsoDate } from '../../shared/bookingRequestValidation.js';
import { trackWhatsAppClick } from '../lib/analytics';

// Accept a London district or a full postcode. The draft needs only the district.
function district(raw: string) {
  const clean = raw.toUpperCase().replace(/\s+/g, '');
  return /^([A-Z]{1,2}\d[\dA-Z]?)(?:\d[A-Z]{2})?$/.exec(clean)?.[1] ?? '';
}

type Props = { number: string; quote: string; now: Date; initialPostcode: string; initialDate: string };

export default function AvailabilityCheck({ number, quote, now, initialPostcode, initialDate }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [area, setArea] = useState<string>();
  const [day, setDay] = useState<string>();
  const [error, setError] = useState('');
  const date = day ?? initialDate;
  const entry = area ?? district(initialPostcode);

  function ask() {
    const code = district(entry);
    if (!code) return setError('Enter the first part of a UK postcode, for example SW11.');
    if (!isValidBookingDate(date) || !availableBookingWindows(date, new Date()).length) {
      return setError('Choose today or a future day with an arrival window remaining.');
    }
    setError('');
    const when = new Date(date+'T12:00:00Z').toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric',timeZone:'Europe/London'});
    const text = 'Hi VVE Clean, do you have availability in '+code+' on '+when+'?\n'+quote+
      '\nPlease confirm the time and any access costs before I book.';
    // Never put the message in an analytics parameter or a trackable outbound href.
    window.open('https://wa.me/'+number+'?text='+encodeURIComponent(text), '_blank', 'noopener,noreferrer');
    trackWhatsAppClick('booking-availability');
  }

  return <div className="mb-4 rounded-xl border border-slate-200 bg-white">
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
      className="flex w-full min-h-[48px] cursor-pointer text-left items-center gap-2 px-3 py-3 text-sm font-semibold text-royal-700">
      <CalendarDays size={18} aria-hidden="true" />Just checking a date? Ask on WhatsApp
      <ChevronDown size={17} className={expanded ? "ml-auto rotate-180" : "ml-auto"} aria-hidden="true"/>
    </button>
    {expanded && <div className="space-y-3 px-4 pb-4 text-sm text-slate-700">
      <p>We’ll check the diary when you message us. This won’t reserve a slot or send a booking request.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0">Postcode district
          <input type="text" autoComplete="off" autoCapitalize="characters" placeholder="e.g. SW11" maxLength={9} value={entry}
            onChange={e=>{setArea(e.target.value);setError('')}} className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base"/>
        </label>
        <label className="min-w-0">Day to check
          <input type="date" min={todayLondonIsoDate(now)} value={date} onChange={e=>{setDay(e.target.value);setError('')}}
            className="mt-1 block min-h-[44px] w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base"/>
        </label>
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <p>You can review the district, date and cleaning quote in WhatsApp before you send.</p>
      <button type="button" className="min-h-[46px] w-full rounded-lg bg-navy-900 px-3 py-2 font-semibold text-white" onClick={ask}>Open WhatsApp draft</button>
    </div>}
  </div>;
}
