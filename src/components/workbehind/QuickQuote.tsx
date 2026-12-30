import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, HardHat } from 'lucide-react';
import { Link } from 'react-router-dom';
import QuoteIllustration from './QuoteIllustration';
import { CARPET_ITEM_PRICES_P } from '../../lib/runtimePriceCatalogue';
import QuoteCalculator from '../QuoteCalculator';
import type { HomepageQuoteService } from '../HomeServiceSelector';
import { scrollToHashTarget } from '../../lib/scrollToHash';
import { CARPET_MIN_BOOKING_P, EOT_BASE_PRICES_P, MOVEIN_BASE_PRICES_P, penceToDisplay as gbp } from '../../data/pricing';
import '../../styles/quick-quote.css';

const choices = [
  { service: 'carpet', label: 'Carpets', note: 'Bedroom ' + gbp(CARPET_ITEM_PRICES_P.bedroom), mode: 'carpet' },
  { service: 'upholstery', label: 'Sofas & upholstery', note: '3-seater ' + gbp(CARPET_ITEM_PRICES_P.sofa_3), mode: 'upholstery' },
  { service: 'end_of_tenancy', label: 'End of tenancy', note: 'Studio Complete ' + gbp(EOT_BASE_PRICES_P.studio), mode: 'eot' },
  { service: 'move_in', label: 'Move-in clean', note: 'Studio ' + gbp(MOVEIN_BASE_PRICES_P.studio), mode: 'move-in' },
] as const;

// Choosing a priced service opens its real calculator in place. Bespoke work
// uses the same assessment forms as the service pages, never a pretend total.
export default function QuickQuote() {
  const [selection, setSelection] = useState<HomepageQuoteService | null>(null);
  const [choosing, setChoosing] = useState(false);
  const shouldFocus = useRef(false);
  const pick = (next: HomepageQuoteService | null) => {
    shouldFocus.current = true;
    setChoosing(!next);
    setSelection(next);
  };
  useEffect(() => {
    if (shouldFocus.current) {
      shouldFocus.current = false;
      scrollToHashTarget('#quote');
    }
  }, [selection, choosing]);

  const active = choices.find(option => option.service === selection);
  const panel = (
    <section className="qq" id="quote" aria-labelledby="qq-heading">
      <div className="wb-w qq-inner">
        <div className="qq-lead">
          <span className="qq-kicker">VVE Clean · London</span>
          <h2 className="wb-h2" id="qq-heading">What needs cleaning?</h2>
          <p>Pick your rooms or furniture and see the price as you go.</p>
          <p className="qq-hint">No payment to request a visit.</p>
        </div>
        <div className="qq-controls">
          <div className="qq-options">
            {choices.map(({service, label, note}) => (
              <button key={service} type="button" className="qq-option" data-service={service} onClick={() => pick(service)}>
                <QuoteIllustration service={service} />
                <span className="qq-name"><b>{label}</b><small>{note}</small></span>
                <ArrowRight aria-hidden="true" size={19} />
              </button>
            ))}
          </div>
          <p className="qq-min">Carpets and upholstery share a {gbp(CARPET_MIN_BOOKING_P)} minimum per visit.</p>
          <div className="qq-bespoke">
            <Link to="/after-builders-cleaning-london#builders-quote"><HardHat aria-hidden="true" size={21} />After builders<ArrowRight size={16} aria-hidden="true" /></Link>
            <Link to="/commercial#enquiry"><Building2 aria-hidden="true" size={21} />Commercial<ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          <small className="qq-assessment">We’ll check the site details and send a written quote for these services.</small>
        </div>
      </div>
    </section>
  );
  return (
    <div className="wb-legacy qq-shell" id="quote-flow">
      <QuoteCalculator key={selection ?? (choosing ? 'choose' : 'restore')} aboveFold homepageMode
        mode={active?.mode} homepageService={selection} chooseFresh={choosing}
        onHomepageServiceChange={setSelection} entryPanel={panel}
        changeControl={<div className="qq-edit">
          <h2>{active?.label || 'Your cleaning quote'}</h2>
          <button type="button" onClick={() => pick(null)}>Change service</button>
        </div>} />
    </div>
  );
}
