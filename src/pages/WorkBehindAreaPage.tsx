import { Link } from 'react-router-dom';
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
import { CARPET_ITEM_PRICES_P, CARPET_MIN_BOOKING_P, EOT_BASE_PRICES_P, MOVEIN_BASE_PRICES_P, penceToDisplay as gbp } from '../data/pricing';
import '../styles/wb-services.css';
import '../styles/wb-areas.css';

// The shared /cleaning-{slug} template in "The Work Behind" design. Coverage,
// indexing and canonical links are unchanged (areas.ts, routeMetadata.ts).
// Covered areas lead directly to the calculator. An area outside the published
// list (Highgate today) asks for the full postcode first. Local reviews and
// job photos require explicit neighbourhood proof, never a postcode alone.

const SERVICES = [
  { title: 'End of tenancy', price: `Complete from ${gbp(EOT_BASE_PRICES_P.studio)}`, scope: 'Studio flat with one bathroom', detail: 'A full move-out clean, oven included. Tailored is available if you only need selected tasks.', to: '/end-of-tenancy-cleaning-london#quote' },
  { title: 'Carpets', price: `Bedroom ${gbp(CARPET_ITEM_PRICES_P.bedroom)}`, scope: `${gbp(CARPET_MIN_BOOKING_P)} minimum visit`, detail: 'Bedrooms, living rooms, stairs and hallways, with the fibre checked before treatment.', to: '/carpet-cleaning-london#quote-start' },
  { title: 'Sofas', price: `2-seater ${gbp(CARPET_ITEM_PRICES_P.sofa_2)}`, scope: `${gbp(CARPET_MIN_BOOKING_P)} minimum visit`, detail: 'Sofas, armchairs and mattresses, with the fabric checked first. Send a photo if unsure.', to: '/sofa-cleaning-london#quote-start' },
];

export default function WorkBehindAreaPage({ area }: { area: AreaInfo }) {
  const covered = area.coverageConfirmed !== false;
  const review = REVIEWS.find(item => matchesNamedArea(item.location, area.name));
  const videos = useResolvedWebsiteMedia(getAreaShowcaseVideos(area.slug).map(video => ({ ...video, type: 'video' as const })));
  const nearby = AREAS.filter(entry => entry.coverageConfirmed !== false && area.neighbourAreas.includes(entry.name));
  const faqs = buildAreaFaqs(area);
  const whatsapp = `https://wa.me/447845451111?text=${encodeURIComponent(`Hi VVE Clean, I would like a cleaning quote in ${area.name}. My full postcode is `)}`;
  const postcodes = area.postcodes.join(', ');

  return (
    <BookingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: buildAreaSchema(area) }} />
      <WbPage>
        <WbHeader ctaHref={covered ? '/#quote' : '#postcode'} ctaLabel={covered ? 'Get my price' : 'Check my postcode'} />
        <main id="main-content">
          <section className="wbs-open wbs-open--area" aria-labelledby="wba-title">
            <div className="wb-w wbs-open__grid">
              <div className="wbs-open__text">
                {covered ? (
                  <>
                    <h1 id="wba-title" className="wbo-h1"><span className="wbo-kick">East and North London</span> Cleaning in {area.name}.</h1>
                    <p className="wbs-open__sub">Choose your rooms or furniture and see the price as you go. Send your request without paying.</p>
                    <ul className="wba-codes" aria-label={`${area.name} postcode districts we cover`}>{area.postcodes.map(code => <li key={code}>{code}</li>)}</ul>
                    <div className="wb-acts">
                      <WbLink className="wb-btn" href="/#quote">Get my price</WbLink>
                      <a className="wb-btn wb-btn--line wba-line" href={whatsapp} target="_blank" rel="noopener noreferrer" data-track-location="area_hero_whatsapp">Ask on WhatsApp</a>
                    </div>
                  </>
                ) : (
                  <>
                    <h1 id="wba-title" className="wbo-h1"><span className="wbo-kick">East and North London</span> Check cleaning availability in {area.name}.</h1>
                    <p className="wbs-open__sub">{area.name} is outside our currently published postcode list. Send your full postcode and the service you need, and we will check whether a visit is possible before you book.</p>
                  </>
                )}
              </div>
              {covered ? (
                review ? (
                  <blockquote className="wba-quote">
                    <p>“{review.text}”</p>
                    <cite>{review.name}, {review.location}. Google review{/\d{4}/.test(review.date) ? `, ${review.date}` : ''}</cite>
                  </blockquote>
                ) : (
                  <div className="wba-check wba-check--intro" id="postcode">
                    <p className="wba-check-title">Planning a visit in {postcodes}?</p>
                    <OutwardPostcodeCheck key={area.slug} areaName={area.name} />
                  </div>
                )
              ) : (
                <FullPostcodeCheck key={area.slug} areaName={area.name} />
              )}
            </div>
          </section>

          {covered && (
            <section className="wb-sec" id="area-services" aria-labelledby="wba-services">
              <div className="wb-w">
                <h2 className="wb-h2" id="wba-services">What would you like cleaned in {area.name}?</h2>
                <p className="wb-sub">The same published prices across our coverage area. {VAT_NOTE}</p>
                <div className="wba-services">
                  {SERVICES.map(service => (
                    <article key={service.title}>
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
                <h2 className="wb-h2" id="wba-videos">The work, in progress</h2>
                <p className="wb-sub">Clips from our work across London.</p>
                <div className="wba-videos">
                  {videos.map(video => (
                    <figure key={video.id} style={{ margin: 0 }}>
                      <LazyVideo video={{ ...video, label: undefined }} className="aspect-video w-full" />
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
                <h2 className="wb-h2" id="wba-visit">{covered ? `Planning a clean in ${area.name}` : `Once we have checked ${area.name}`}</h2>
                <p className="wb-sub">{area.planningNote}</p>
                <p className="wb-sub">We’ll agree any parking costs or Congestion Charge with you separately before the appointment.</p>
                <p className="wb-sub">{BOOKING_REQUEST_NOTE}</p>
              </div>
              <div>
                {covered && review && <div className="wba-check" id="postcode"><OutwardPostcodeCheck key={area.slug} areaName={area.name} /></div>}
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
          ? <WbDock quoteHref="/#quote" whatsappHref={whatsapp} />
          : <WbDock quoteHref="#postcode" label="Check my postcode" whatsappHref={whatsapp} />}
      </WbPage>
    </BookingProvider>
  );
}
