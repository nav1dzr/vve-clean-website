import { useId, useState, type FormEvent, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { COVERAGE_POSTCODES } from '../../data/pricing';

const COVERED = COVERAGE_POSTCODES as readonly string[];
const FULL_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
const tidy = (value: string) => value.toUpperCase().replace(/\s+/g, '');
const DISTRICT = /^[A-Z]{1,2}\d[A-Z\d]?$/;
const outwardOf = (compact: string) => (compact.length >= 5 ? compact.slice(0, -3) : compact);
const SERVICES = ['End of tenancy cleaning', 'Move-in cleaning', 'Carpet cleaning', 'Sofa and upholstery cleaning', 'After builders cleaning', 'Commercial cleaning'];

/** The homepage and covered area pages check the outward code against the published coverage list. Nothing is sent anywhere. */
export function OutwardPostcodeCheck({ inputId }: { inputId?: string }) {
  const generatedId = useId();
  const id = inputId ?? generatedId;
  const [message, setMessage] = useState('');
  const [canQuote, setCanQuote] = useState<boolean | null>(null);
  const check = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const compact = tidy(String(new FormData(event.currentTarget).get('postcode') || ''));
    if (!DISTRICT.test(compact) && !FULL_POSTCODE.test(compact)) {
      setCanQuote(null);
      setMessage('Enter a postcode district or a full postcode, such as N1 or N1 2AB.');
      return;
    }
    const outward = outwardOf(compact);
    const covered = COVERED.includes(outward);
    setCanQuote(covered);
    setMessage(covered
      ? `Yes, we cover ${outward}. We’ll check the exact address and date when you send your request.`
      : `We’ll check availability for ${outward}. Send your full postcode, the service you need and your preferred date.`);
  };
  return (
    <form className="wb-pc" onSubmit={check} noValidate>
      <label htmlFor={id}>Check your postcode</label>
      <div className="wb-pc__row">
        <input id={id} name="postcode" autoComplete="postal-code" placeholder="N1 2AB" maxLength={8}
          onChange={() => { setMessage(''); setCanQuote(null); }} />
        <button className="wb-btn wb-btn--dark" type="submit">Check</button>
      </div>
      <output aria-live="polite">{message}</output>
      {canQuote && <Link className="wb-link" to="/#quote">Get my price</Link>}
      {canQuote === false && <Link className="wb-link" to="/contact#enquiry">Ask about availability</Link>}
    </form>
  );
}

/**
 * Areas outside the published list: asks for the full postcode and the
 * service, then opens WhatsApp with both filled in so we can check
 * availability. Nothing is stored or sent by the page itself.
 */
export function FullPostcodeCheck({ areaName }: { areaName: string }) {
  const postcodeId = useId();
  const serviceId = useId();
  const [postcode, setPostcode] = useState('');
  const [service, setService] = useState(SERVICES[0]);
  const [message, setMessage] = useState('');
  const compact = tidy(postcode);
  const valid = FULL_POSTCODE.test(compact);
  const pretty = valid ? `${compact.slice(0, -3)} ${compact.slice(-3)}` : postcode.trim();
  const href = `https://wa.me/447845451111?text=${encodeURIComponent(`Hi VVE Clean, please check availability in ${areaName}. Full postcode: ${pretty}. Service: ${service}.`)}`;
  const onSend = (event: MouseEvent<HTMLAnchorElement>) => {
    if (valid) { setMessage(''); return; }
    event.preventDefault();
    setMessage('Please type the full postcode, such as N6 5AB, so we can check the exact address area.');
  };
  return (
    <div className="wba-check" id="postcode">
      <div className="wba-field">
        <label htmlFor={postcodeId}>Your full postcode</label>
        <input id={postcodeId} value={postcode} onChange={event => { setPostcode(event.target.value); setMessage(''); }} autoComplete="postal-code" placeholder="N6 5AB" maxLength={8} aria-describedby={`${postcodeId}-msg`} />
      </div>
      <div className="wba-field">
        <label htmlFor={serviceId}>The service you need</label>
        <select id={serviceId} value={service} onChange={event => setService(event.target.value)}>{SERVICES.map(item => <option key={item}>{item}</option>)}</select>
      </div>
      <a className="wb-btn" href={href} target="_blank" rel="noopener noreferrer" onClick={onSend} data-track-location="area_postcode_check_whatsapp">Check availability on WhatsApp</a>
      <output id={`${postcodeId}-msg`} aria-live="polite">{message || (valid && COVERED.includes(outwardOf(compact)) ? `${outwardOf(compact)} is in our published area, so you can also choose a service and request a time.` : '')}</output>
    </div>
  );
}
