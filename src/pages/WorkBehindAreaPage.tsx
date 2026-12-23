import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, MapPin } from 'lucide-react';
import { GOOGLE_READ_REVIEWS_LINK, GoogleIcon } from '../components/GoogleBrand';
import LondonStreet from '../components/areas/LondonStreet';
import QuoteIllustration from '../components/workbehind/QuoteIllustration';
import { AREA_GUIDES, localRoutes } from '../data/areaGuides';
import { BookingProvider } from '../context/BookingContext';
import LazyVideo from '../components/media/LazyVideo';
import RecentJobsByArea from '../components/gallery/RecentJobsByArea';
import { WbDock, WbFooter, WbHeader, WbLink, WbPage, WB_PHONE_DISPLAY, WB_PHONE_HREF } from '../components/workbehind/WbChrome';
import { FullPostcodeCheck, OutwardPostcodeCheck } from '../components/workbehind/PostcodeChecks';
import { AREAS, type AreaInfo } from '../data/areas';
import { buildAreaFaqs, buildAreaSchema } from '../data/areaContent';
import { getAreaShowcaseVideos } from '../data/areaShowcase';
import { REVIEWS } from '../data/reviews';
import { BOOKING_REQUEST_NOTE, VAT_NOTE } from '../data/businessPolicy';
import { matchesNamedArea } from '../lib/areaMatch';
import { useResolvedWebsiteMedia } from '../lib/websiteMediaPositions';
import { CARPET_ITEM_PRICES_P, CARPET_MIN_BOOKING_P, EOT_BASE_PRICES_P, MOVEIN_BASE_PRICES_P, calculateEotQuote, penceToDisplay as gbp } from '../data/pricing';
import '../styles/wb-services.css';
import '../styles/wb-areas.css';

// The shared /cleaning-{slug} template in "The Work Behind" design. Coverage,
// indexing and canonical links are unchanged (areas.ts, routeMetadata.ts).
// Covered areas lead directly to the calculator. An area outside the published
// list (Highgate today) asks for the full postcode first. Local reviews and
// job photos require explicit neighbourhood proof, never a postcode alone.

const SERVICES = [
  { title: 'End of tenancy', art: 'end_of_tenancy', price: `Complete from ${gbp(EOT_BASE_PRICES_P.studio)}`, scope: 'Studio flat with one bathroom', detail: 'A full move-out clean, oven included. Tailored is available if you only need selected tasks.', to: '/end-of-tenancy-cleaning-london#quote' },
  { title: 'Carpets', art: 'carpet', price: `Bedroom ${gbp(CARPET_ITEM_PRICES_P.bedroom)}`, scope: `${gbp(CARPET_MIN_BOOKING_P)} minimum visit`, detail: 'Bedrooms, living rooms, stairs and hallways, with the fibre checked before treatment.', to: '/carpet-cleaning-london#quote-start' },
  { title: 'Sofas', art: 'upholstery', price: `2-seater ${gbp(CARPET_ITEM_PRICES_P.sofa_2)}`, scope: `${gbp(CARPET_MIN_BOOKING_P)} minimum visit`, detail: 'Sofas, armchairs and mattresses, with the fabric checked first. Send a photo if unsure.', to: '/sofa-cleaning-london#quote-start' },
] as const;

function HandoverExample({ extraWc }: { extraWc: boolean }) {
  const price = calculateEotQuote({
    size: 'bed2', package: 'complete', isHouse: false, extraBathrooms: 0,
    extraWcs: extraWc ? 1 : 0, rooms: [], carpetRoomIds: [],
  });
  return (
    <aside className="wba-example">
      <div><b>Example · Two-bedroom flat</b>
        <p>Complete clean with one bathroom and the oven{extraWc && `, plus a separate WC (${gbp(price.wcsAddP)})`}. Carpet cleaning and access costs are extra.</p>
      </div>
      <strong>{gbp(price.totalP)}</strong>
    </aside>
  );
}

export default function WorkBehindAreaPage({ area }: { area: AreaInfo }) {
  const covered = area.coverageConfirmed !== false;
  const review = REVIEWS.find(item => matchesNamedArea(item.location, area.name));
  const videos = useResolvedWebsiteMedia(getAreaShowcaseVideos(area.slug).map(video => ({ ...video, type: 'video' as const })));
  const nearby = AREAS.filter(entry => entry.coverageConfirmed !== false && area.neighbourAreas.includes(entry.name));
  const faqs = buildAreaFaqs(area);
  const whatsapp = `https://wa.me/447845451111?text=${encodeURIComponent(`Hi VVE Clean, I would like a cleaning quote in ${area.name}. My full postcode is `)}`;
  const guide = covered ? AREA_GUIDES[area.slug] : undefined;
  const route = guide && localRoutes[guide.focus];

  return (
    <BookingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: buildAreaSchema(area) }} />
      <WbPage>
        <WbHeader ctaHref={covered ? '/#quote' : '#postcode'} ctaLabel={covered ? 'Get my price' : 'Check my postcode'} />
        <main id="main-content">
          <section className="wba-open" aria-labelledby="wba-title">
            <div className="wb-w wba-intro">
              <div className="wbs-open__text">
                <div className="wba-london">
                  <MapPin aria-hidden="true" size={18} /> London
                  {covered && <ul className="wba-codes" aria-label={`${area.name} postcode districts we cover`}>{area.postcodes.map(code => <li key={code}>{code}</li>)}</ul>}
                </div>
                <h1 id="wba-title"><span>{covered ? 'Cleaning in' : 'Check cleaning availability in'}</span> {area.name}</h1>
                <p className="wbs-open__sub">{guide?.lead ?? 'Enter your postcode and choose a service. You can review the WhatsApp message before you send it.'}</p>
                {covered && (
                  <div className="wba-start" id="local-actions">
                    <WbLink className="wb-btn" href="/#quote">Get my price <ArrowRight aria-hidden="true" size={19} /></WbLink>
                    {route && <Link className="wb-link" to={route.to}>{route.label}</Link>}
                  </div>
                )}
                {covered && <p className="wba-free">No payment to request a visit.</p>}
              </div>
              {covered ? <LondonStreet scene={guide?.scene ?? 'mixed'} /> : <FullPostcodeCheck key={area.slug} areaName={area.name} />}
            </div>
          </section>

          {covered && (
            <section className="wba-context" aria-label={`Planning your visit in ${area.name}`}>
              <div className="wb-w wba-context__grid">
                {review ? (
                  <blockquote className="wba-quote">
                    <p>“{review.text}”</p>
                    <cite>{review.name} · {review.location} · {review.service}{/\d{4}/.test(review.date) ? ` · ${review.date}` : ''}</cite>
                    <a href={GOOGLE_READ_REVIEWS_LINK} target="_blank" rel="noopener noreferrer"><GoogleIcon size={16} /> Read our Google reviews <ArrowUpRight size={16} aria-hidden="true" /></a>
                  </blockquote>
                ) : (
                  <div className="wba-advice">
                    <h2>Planning a clean in {area.name}</h2>
                    <p>{area.planningNote}</p>
                  </div>
                )}
                <div className="wba-check wba-check--intro" id="postcode">
                  <OutwardPostcodeCheck key={area.slug} district={area.postcodes[0]} />
                  <p className="wba-elsewhere">Elsewhere in London? We’ll check your area too.</p>
                </div>
              </div>
            </section>
          )}

          {covered && (
            <section className="wb-sec" id="area-services" aria-labelledby="wba-services">
              <div className="wb-w">
                <h2 className="wb-h2" id="wba-services">Cleaning prices in {area.name}</h2>
                <p className="wb-sub">Choose the rooms or items you need. {VAT_NOTE}</p>
                {guide?.focus === 'tenancy' && <HandoverExample extraWc={area.slug === 'stratford'} />}
                <div className="wba-services">
                  {SERVICES.map(service => (
                    <article key={service.title}>
                      <QuoteIllustration service={service.art} />
                      <h3>{service.title}</h3>
                      <p className="wb-price"><b>{service.price}</b><span>{service.scope}</span></p>
                      <p>{service.detail}</p>
                      <Link className="wb-btn" to={service.to} aria-label={`Get my price for ${service.title.toLowerCase()}`}>Get my price</Link>
                    </article>
                  ))}
                </div>
                <p className="wba-more">
                  <Link className="wb-link" to="/move-in-cleaning-london#quote-start">Move-in, from {gbp(MOVEIN_BASE_PRICES_P.studio)}</Link>
                  <Link className="wb-link" to="/after-builders-cleaning-london#builders-quote">After builders quote</Link>
                  <Link className="wb-link" to="/contact?service=commercial#enquiry">Commercial enquiry</Link>
                </p>
              </div>
            </section>
          )}

          {/* The first public job can arrive after hydration even when both
              static manifests are empty. Let the child own the section. */}
          {covered && <RecentJobsByArea key={area.slug} areaName={area.name} jobNotes={area.jobNotes} section />}

          {covered && videos.length > 0 && (
            <section className="wb-sec" aria-labelledby="wba-videos">
              <div className="wb-w">
                <h2 className="wb-h2" id="wba-videos">How we clean</h2>
                <p className="wb-sub">Carpet and sofa demonstrations from our work across London.</p>
                <div className="wba-videos">
                  {videos.map(video => (
                    <figure key={video.id} style={{ margin: 0 }}>
                      <LazyVideo deferPoster video={{ ...video, label: undefined }} className="aspect-video w-full" />
                      <figcaption><b>{video.service}</b>{video.label}</figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            </section>
          )}

          <section className="wb-sec wb-sec--carpet" aria-labelledby="wba-visit">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wba-visit">{covered ? `Before your visit` : `After we check your postcode`}</h2>
                {(!covered || review) && <p className="wb-sub">{area.planningNote}</p>}
                <p className="wb-sub">We’ll agree any parking costs or Congestion Charge with you separately before the appointment.</p>
                <p className="wb-sub">{BOOKING_REQUEST_NOTE}</p>
              </div>
              <div>
                <a className="wb-btn wb-btn--line" href={whatsapp} target="_blank" rel="noopener noreferrer" data-track-location="area_contact_whatsapp">Ask on WhatsApp</a>
                {nearby.length > 0 && (
                  <nav aria-label={`Covered areas near ${area.name}`} style={{ marginTop: 20 }}>
                    <p className="wbs-h3" style={{ color: '#fff' }}>Nearby areas we cover</p>
                    <ul className="wba-nearby">{nearby.map(entry => <li key={entry.slug}><Link className="wb-link" style={{ color: '#fff' }} to={`/cleaning-${entry.slug}`}>{entry.name}</Link></li>)}</ul>
                  </nav>
                )}
                <a className="wb-last__tel" href={WB_PHONE_HREF}>{WB_PHONE_DISPLAY}</a>
              </div>
            </div>
          </section>

          <section className="wb-sec" id="faq" aria-labelledby="wba-faq">
            <div className="wb-w">
              <h2 className="wb-h2" id="wba-faq">Questions</h2>
              <div className="wb-faq">{faqs.map(faq => <details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div>
            </div>
          </section>
        </main>
        <WbFooter />
        {covered
          ? <WbDock quoteHref="/#quote" watch="#local-actions" whatsappHref={whatsapp} />
          : <WbDock quoteHref="#postcode" watch="#postcode" label="Check my postcode" whatsappHref={whatsapp} />}
      </WbPage>
    </BookingProvider>
  );
}
