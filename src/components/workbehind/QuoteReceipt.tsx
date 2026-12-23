import { ArrowRight, ArrowUpLeft } from 'lucide-react';
import { CARPET_MIN_BOOKING, type CarpetPriceResult } from '../../data/carpetPricing';
import { formatQuotePrice as money } from '../../lib/formatQuotePrice';
import { scrollToHashTarget } from '../../lib/scrollToHash';
import PriceTaxNote from '../PriceTaxNote';

type Row = { label: string; target: string; qty: number; amount: number };
interface ReceiptProps {
  offer?: React.ReactNode;
  carpet: CarpetPriceResult | null;
  property: Row[];
  price: number;
  manual: boolean;
  estimate: boolean;
  rugOnly: boolean;
  waLink: string;
  request: () => void;
}

/** Read the same calculated amounts as the booking handoff. The receipt never prices a job. */
export default function QuoteReceipt({carpet, property, price, manual, estimate, rugOnly, waLink, request, offer}: ReceiptProps) {
  const lines = carpet ? carpet.lines.map(({key, label, qty, lineTotal}) =>
    ({label, qty, target: 'quote-item-'+key, amount:lineTotal})) : property;
  const ready = lines.length > 0 && !manual && price > 0;
  const heading = manual ? 'Photo quote' : !ready ? 'Your visit' : estimate ? 'Cleaning estimate' : 'Cleaning price';
  const value = ready ? money(price) : manual ? 'By assessment' : money(CARPET_MIN_BOOKING)+' minimum';
  return <aside className="vve-receipt" id="quote-review" aria-label="Review your quote">
    <div className="vve-receipt-head">
      <h3>{heading}</h3>
      <strong aria-live="polite" aria-atomic="true">{value}</strong>
    </div>
    <div className="vve-receipt-body">
      {lines.length === 0 ? <p>{manual ? 'Choose the items you’d like us to assess.' : 'Use the + controls to see your items and any savings here.'}</p> :
        <ul>{lines.map(line =>
          <li key={line.target}>
            <button type="button" aria-label={'Edit '+line.label} onClick={()=>scrollToHashTarget('#'+line.target)}>
              <ArrowUpLeft size={16} aria-hidden="true" />
              <span>{line.qty > 1 && line.qty+' × '}{line.label}</span>
            </button>
            {!manual && <span>{money(line.amount)}</span>}
          </li>)}</ul>}
      {ready && carpet && <div className="vve-adjustments">
        {carpet.heavySurcharge > 0 && <p>Heavy staining (20%)<b>+{money(carpet.heavySurcharge)}</b></p>}
        {carpet.showSaving && <p>{carpet.bundle.source === 'promo' ? 'Leaflet saving' : 'Same-visit saving'}<b>−{money(carpet.bundle.saving)}</b></p>}
        {carpet.minApplied && <p className="vve-visit-min">The minimum visit is {money(CARPET_MIN_BOOKING)}. Your selected work is included in that price.</p>}
      </div>}
      {ready && <><p className="vve-total">{estimate ? 'Estimated clean' : 'Cleaning total'} <strong>{money(price)}</strong></p>
        <p className="vve-extra">Parking and the Congestion Charge are separate if needed.</p></>}
      {manual ? <p>{rugOnly ? 'Rugs are an add-on. Choose another cleaning item or ask us about your rug.' :
        'Send a photo of the whole item and its care label so we can confirm the method and price.'}</p> :
        ready && <><button type="button" className="wb-btn vve-request" aria-label="Request a time — no payment" onClick={request}>Request a time <ArrowRight size={20} aria-hidden="true" /></button>
        <p className="vve-extra">No payment now. We’ll check the details with you before confirming.</p></>}
      <a className="vve-message" href={waLink} target="_blank" rel="noopener noreferrer" data-track-location="quote-whatsapp">
        {manual ? 'Ask for a photo quote on WhatsApp' : 'Chat on WhatsApp'}
      </a>
      <PriceTaxNote compact />
      {offer}
    </div>
  </aside>;
}
