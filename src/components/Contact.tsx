import { MOBILE_SERVICE } from '../data/companyDisclosure';
import { useEffect, useRef, useState } from 'react';
import { Phone, Mail, MapPin, Clock, Send, CheckCircle2 } from 'lucide-react';
import { useReveal } from '../hooks/useReveal';
import { submissionIdentity, clearSubmissionIdentity } from '../lib/submissionIdentity';
import { getAttribution, getBookingAttribution } from '../lib/attribution';
import { trackContactFormSubmitted, trackFunnelStep } from '../lib/analytics';

const WA_LINK = 'https://wa.me/447845451111?text=Hi%20VVE%20Clean%2C%20I%27d%20like%20to%20get%20a%20quote.';

// Matches the services in the sitewide `hasOfferCatalog` (index.html) — the
// six VVE Clean actually sells, using the same names. "Something else" keeps
// the field from forcing a wrong answer for an unusual enquiry.
const SERVICE_OPTIONS = [
  'End of tenancy cleaning',
  'Carpet cleaning',
  'Sofa & upholstery cleaning',
  'After builders cleaning',
  'Move-in deep clean',
  'Commercial cleaning',
  'Something else',
] as const;

function WhatsAppIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: size, height: size }}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

// initialMessage is a fixed, code-owned starting note (never raw URL text), such as the commercial carpet headings.
export default function Contact({ standalone = false, formOnly = false, initialService, initialMessage = '' }: { standalone?: boolean; formOnly?: boolean; initialService?: typeof SERVICE_OPTIONS[number]; initialMessage?: string }) {
  const { ref, visible } = useReveal();
  // Server-rendered fields must not accept work before their handlers attach.
  const [interactive, setInteractive] = useState(false);
  useEffect(() => { setInteractive(true); }, []);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState<string>(initialService ?? '');
  const [message, setMessage] = useState(initialMessage);
  const [subscribe, setSubscribe] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (submitted) successRef.current?.focus(); }, [submitted]);
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interactive || inFlight.current) return;
    if (honeypot) return; // bot filled the hidden field — silently drop
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      document.getElementById('contact-name')?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      document.getElementById('contact-email')?.focus();
      return;
    }
    if (message.trim().length < 5) {
      setError('Please tell us a little more about what you need cleaned.');
      document.getElementById('contact-message')?.focus();
      return;
    }
    inFlight.current = true;
    setLoading(true);
    setError('');

    try {
      const content = { fullName: name.trim(), email: email.trim(), phone: phone.trim(), service: service || '', message: message.trim(), marketingOptIn: subscribe, sourcePage: window.location.pathname, _honeypot: honeypot };
      // The old full payload is only used to recognise retries across releases.
      // Another tab may have changed consent while the digest was being made.
      const requestKey = await submissionIdentity('contact', content, { ...content, attribution: getAttribution() });
      const payload = { ...content, attribution: getBookingAttribution('enquiry') };
      const res = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, requestKey }), signal: AbortSignal.timeout(45000),
      });

      const result = await res.json().catch(() => ({}));
      if (res.ok && result.ok === true) {
        clearSubmissionIdentity('contact');
        setName('');
        setEmail('');
        setPhone('');
        setService('');
        setMessage('');
        setSubscribe(false);
        // Acknowledging a retry must never count as a new enquiry.
        if (result.replayed === false && typeof result.enquiryId === 'string') {
          trackContactFormSubmitted(result.enquiryId);
        }
        setSubmitted(true);
      } else {
        trackFunnelStep('form_error', 'contact');
        setError((result as { error?: string })?.error ?? 'Sorry, something went wrong. Please try again or contact us on WhatsApp.');
      }
    } catch {
      setError('Sorry, something went wrong. Please try again or contact us on WhatsApp.');
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  const formBody = (
submitted ? (
              <div ref={successRef} tabIndex={-1} role="status" aria-labelledby="contact-success-heading" className="flex flex-col items-center justify-center h-full text-center py-12">
                <CheckCircle2 className="text-green-500 mb-4" size={56} />
                <h3 id="contact-success-heading" className="text-2xl font-bold text-navy-900 mb-2">Enquiry received</h3>
                <p className="text-silver-600">
                  Your enquiry is saved. Our team will contact you during opening hours to discuss the details.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                <fieldset disabled={!interactive} aria-busy={!interactive} className="min-w-0 space-y-5">
                  <legend className="sr-only">Send us an enquiry</legend>
                {/* Honeypot — hidden from humans, filled by bots */}
                <input
                  type="text"
                  name="_honeypot"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', opacity: 0 }}
                />
                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-name" className="block text-navy-900 font-semibold text-sm mb-1.5">Full Name *</label>
                    <input
                      id="contact-name"
                      type="text"
                      name="name"
                      autoComplete="name"
                      maxLength={150}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="John Smith"
                      className="w-full border-2 border-silver-200 rounded-lg px-4 py-3 text-base focus:outline-none focus:border-royal-500 transition-colors"
                      required
                      aria-required="true"
                      {...(error ? { 'aria-describedby': 'contact-error' } : {})}
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className="block text-navy-900 font-semibold text-sm mb-1.5">Email Address *</label>
                    <input
                      id="contact-email"
                      type="email"
                      name="email"
                      autoComplete="email"
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="john@example.com"
                      className="w-full border-2 border-silver-200 rounded-lg px-4 py-3 text-base focus:outline-none focus:border-royal-500 transition-colors"
                      required
                      aria-required="true"
                      {...(error ? { 'aria-describedby': 'contact-error' } : {})}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-phone" className="block text-navy-900 font-semibold text-sm mb-1.5">Phone Number</label>
                  <input
                    id="contact-phone"
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Your phone number"
                    aria-describedby="contact-phone-hint"
                    className="w-full border-2 border-silver-200 rounded-lg px-4 py-3 text-base focus:outline-none focus:border-royal-500 transition-colors"
                  />
                  <p id="contact-phone-hint" className="sr-only">Optional</p>
                </div>

                <div>
                  <label htmlFor="contact-service" className="block text-navy-900 font-semibold text-sm mb-1.5">
                    Service needed
                  </label>
                  <select
                    id="contact-service"
                    name="service"
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    aria-describedby="contact-service-hint"
                    className="w-full border-2 border-silver-200 rounded-lg px-4 py-3 text-base bg-white focus:outline-none focus:border-royal-500 transition-colors"
                  >
                    <option value="">Please choose (optional)</option>
                    {SERVICE_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  <p id="contact-service-hint" className="sr-only">
                    Optional. Choosing a service helps us reply with the right information.
                  </p>
                </div>

                <div>
                  <label htmlFor="contact-message" className="block text-navy-900 font-semibold text-sm mb-1.5">Message *</label>
                  <textarea
                    id="contact-message"
                    name="message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={5}
                    maxLength={5000}
                    placeholder="What needs cleaning? Include your postcode, the rooms or items, and your preferred date."
                    className="w-full border-2 border-silver-200 rounded-lg px-4 py-3 text-base focus:outline-none focus:border-royal-500 transition-colors resize-none"
                    required
                    aria-required="true"
                    {...(error ? { 'aria-describedby': 'contact-error' } : {})}
                  />
                </div>

                {/* Always present so assistive tech announces the error when it
                    appears, rather than only discovering it on re-navigation. */}
                <p
                  id="contact-error"
                  role="alert"
                  aria-live="assertive"
                  className={error ? 'text-red-500 text-sm' : 'sr-only'}
                >
                  {error}
                </p>

                <label className="flex items-start gap-2.5 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={subscribe}
                    onChange={(e) => setSubscribe(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-silver-300 text-royal-500 focus:ring-royal-400 cursor-pointer flex-shrink-0"
                  />
                  <span className="text-silver-500 text-xs leading-relaxed group-hover:text-silver-700 transition-colors">
                    Send me exclusive discounts and cleaning tips via email
                  </span>
                </label>

                <p className="text-xs leading-relaxed text-slate-600">We use these details to reply to your enquiry. <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Read our privacy policy<span className="sr-only"> (opens in a new tab)</span></a>.</p>

                <button
                  type="submit"
                  disabled={loading}
                  className="wb-cta w-full flex items-center justify-center gap-2 py-3.5 bg-royal-500 hover:bg-royal-600 text-white font-semibold rounded-lg transition-all duration-300 hover:shadow-lg disabled:opacity-60"
                >
                  {loading ? 'Sending...' : 'Send Message'}
                  {!loading && <Send size={16} />}
                </button>

                <p className="text-slate-500 text-xs text-center">
                  Or{' '}
                  <a href={WA_LINK} target="_blank" rel="noopener noreferrer" data-track-location="contact-form-whatsapp" className="text-green-700 font-medium hover:underline">
                    chat with us on WhatsApp
                  </a>{' '}
                  if you would rather message.
                </p>
                </fieldset>
              </form>
            )
  );

  // The redesigned Contact page lays out its own contact details and renders only the form.
  if (formOnly) return <div id="contact-form" className="scroll-mt-28">{formBody}</div>;

  return (
    <section id="contact" ref={ref} className="py-24 bg-white scroll-mt-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div
          className={`text-center mb-14 transition-all duration-700 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
        >
          <div className="inline-flex items-center gap-2 bg-royal-500/10 border border-royal-500/20 rounded-full px-4 py-1.5 mb-4">
            <Mail size={12} className="text-royal-600" />
            <span className="text-royal-600 text-xs tracking-widest font-semibold uppercase">Get in Touch</span>
          </div>
          {standalone ? (
            <h1 className="section-heading mb-4">Contact VVE Clean</h1>
          ) : (
            <h2 className="section-heading mb-4">Contact VVE Clean</h2>
          )}
          <p className="section-subheading mx-auto">
            Tell us what you need and your preferred date. For a quick question, use WhatsApp.
          </p>
        </div>

        <div
          className={`grid lg:grid-cols-5 gap-0 rounded-2xl overflow-hidden shadow-xl transition-all duration-700 delay-200 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
        >
          {/* The form comes first on a phone, where completing the enquiry is
              the visitor's main job. The supporting contact details return to
              the left column on desktop. */}
          <div className="order-2 lg:order-1 lg:col-span-2 navy-gradient p-8 flex flex-col">
            <div>
              {/* h2, not h3: this is the first heading under the page h1, and
                  skipping a level breaks screen-reader outline navigation. */}
              <h2 className="font-display text-2xl font-bold text-white mb-2">Speak to our team</h2>
              <p className="text-silver-300 text-sm mb-8 leading-relaxed">
                Send the property postcode, service and preferred date so we can give you a useful answer.
              </p>

              <div className="space-y-5">
                {/* Phone */}
                <div className="flex items-start gap-4">
                  <div className="glass-card rounded-lg p-2 flex-shrink-0">
                    <Phone className="text-royal-400" size={16} />
                  </div>
                  <div>
                    <div className="text-silver-300 text-xs mb-0.5">Phone</div>
                    <a href="tel:02080502233" data-track-location="contact-phone" className="text-white font-semibold hover:text-silver-200 transition-colors block">
                      020 8050 2233
                    </a>
                  </div>
                </div>

                {/* WhatsApp — sits directly under phone block */}
                <a
                  href={WA_LINK}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-track-location="contact-whatsapp"
                  className="inline-flex items-center gap-2 btn-whatsapp text-sm font-semibold px-4 py-2.5 rounded-lg transition-all duration-200 w-full justify-center"
                >
                  <WhatsAppIcon size={15} />
                  Open WhatsApp Chat · 07845 451111
                </a>

                <div className="flex items-start gap-4">
                  <div className="glass-card rounded-lg p-2 flex-shrink-0">
                    <Mail className="text-royal-400" size={16} />
                  </div>
                  <div>
                    <div className="text-silver-300 text-xs mb-0.5">Email</div>
                    <a href="mailto:contact@vveclean.co.uk" className="text-white font-semibold hover:text-silver-200 transition-colors">
                      contact@vveclean.co.uk
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="glass-card rounded-lg p-2 flex-shrink-0">
                    <MapPin className="text-royal-400" size={16} />
                  </div>
                  <div>
                    <div className="text-silver-300 text-xs mb-0.5">Service area</div>
                    <p className="text-white text-sm">{MOBILE_SERVICE}</p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="glass-card rounded-lg p-2 flex-shrink-0">
                    <Clock className="text-royal-400" size={16} />
                  </div>
                  <div>
                    <div className="text-silver-300 text-xs mb-0.5">Hours</div>
                    <div className="text-white font-semibold text-sm">Mon – Fri: 9:00 AM – 6:00 PM</div>
                    <div className="text-silver-400 text-xs">Sat: 10:00 AM – 3:00 PM</div>
                    <div className="text-silver-400 text-xs">Sun: 10:00 AM – 3:00 PM</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Form panel */}
          <div id="contact-form" className="order-1 scroll-mt-28 lg:order-2 lg:col-span-3 bg-white p-8">
            {formBody}
          </div>
        </div>
      </div>
    </section>
  );
}
