import { BOOKING_REQUEST_NOTE } from './businessPolicy';
import { COMMERCIAL_CARPET_ENQUIRY } from './commercialCarpetContent';

// Contact page FAQ and the ?service= presets, shared by the current and
// redesigned Contact page.
export const CONTACT_FAQS = [
  { q: 'What details should I send for a quote?', a: 'Send the service you need, the property postcode, property size or items to clean, its current condition and your preferred date. Photos are helpful for unusual staining or after-builders work.' },
  { q: 'Is the Queensway address a walk-in office?', a: 'No. It is the registered office. Cleaning services are delivered at customer premises, so contact VVE Clean before arranging anything in person.' },
  { q: 'How do I confirm a booking?', a: BOOKING_REQUEST_NOTE },
];

type ContactService = 'After builders cleaning' | 'Commercial cleaning' | 'Move-in deep clean';

/** Only a recognised service key can preselect the enquiry. Never render raw URL input. */
export function contactPreset(requested: string | null): { initialService?: ContactService; initialMessage: string } {
  const initialService: ContactService | undefined = requested === 'after_builders' ? 'After builders cleaning'
    : requested === 'commercial' || requested === 'commercial_carpet' ? 'Commercial cleaning'
    : requested === 'move_in' ? 'Move-in deep clean' : undefined;
  // Commercial carpet has no separate option in the form, so its choice carries through as the opening line.
  return { initialService, initialMessage: requested === 'commercial_carpet' ? COMMERCIAL_CARPET_ENQUIRY : '' };
}
