import { Link } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import LazyVideo from '../components/media/LazyVideo';
import RecentJobsByArea, { collectAreaJobs } from '../components/gallery/RecentJobsByArea';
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

// The shared /cleaning-{slug} template in "The Work Behind" design. Coverage,
// indexing and canonical links are unchanged (areas.ts, routeMetadata.ts).
// Covered areas lead to service selection; an area outside the published
// list (Highgate today) asks for the full postcode first. Local reviews and
// job photos appear only when the existing records match the area name
// (matchesNamedArea / areaHasRealProof), never by postcode alone.

const SERVICES = [
  { title: 'End of tenancy', price: `Complete from ${gbp(EOT_BASE_PRICES_P.studio)}`, scope: 'Studio flat with one bathroom', detail: 'A full move-out clean, oven included. Tailored is available if you only need selected tasks.', to: '/end-of-tenancy-cleaning-london#quote' },
  { title: 'Carpets', price: `Bedroom ${gbp(CARPET_ITEM_PRICES_P.bedroom)}`, scope: `${gbp(CARPET_MIN_BOOKING_P)} minimum visit`, detail: 'Bedrooms, living rooms, stairs and hallways, with the fibre checked before treatment.', to: '/carpet-cleaning-london#quote-start' },
  { title: 'Sofas', price: `2-seater ${gbp(CARPET_ITEM_PRICES_P.sofa_2)}`, scope: `${gbp(CARPET_MIN_BOOKING_P)} minimum visit`, detail: 'Sofas, armchairs and mattresses, with the fabric checked first. Send a photo if unsure.', to: '/sofa-cleaning-london#quote-start' },
];

export default function WorkBehindAreaPage({ area }: { area: AreaInfo }) {
  const covered = area.coverageConfirmed !== false;
  const review = REVIEWS.find(item => matchesNamedArea(item.location, area.name));
  // Review proof sits in the opening; this section is only for tagged job photos and job notes.
  const showJobs = covered && ((area.jobNotes ?? []).length > 0 || collectAreaJobs(area.name).length > 0);
  const videos = useResolvedWebsiteMedia(getAreaShowcaseVideos(area.slug).map(video => ({ ...video, type: 'video' as const })));
  const nearby = AREAS.filter(entry => entry.coverageConfirmed !== false && area.neighbourAreas.includes(entry.name));
  const faqs = buildAreaFaqs(area);
  const whatsapp = `https://wa.me/447845451111?text=${encodeURIComponent(`Hi VVE Clean, I would like a cleaning quote in ${area.name}. My full postcode is `)}`;
  const postcodes = area.postcodes.join(', ');

  return (
    <BookingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: buildAreaSchema(area) }} />
      <WbPage>
        <WbHeader ctaHref={covered ? '#area-services' : '#postcode'} ctaLabel={covered ? 'Choose my service' : 'Check my postcode'} />
        <main id="main-content">
          <section className="wbs-open wbs-open--area" aria-labelledby="wba-title">
            <div className="wb-w wbs-open__grid">
              <div className="wbs-open__text">
                {covered ? (
                  <>
                    <h1 id="wba-title" className="wbo-h1"><span className="wbo-kick">East and North London</span> Cleaning in {area.name}.</h1>
                    <p className="wbs-open__sub">Carpets, sofas or a full move-out clean in {postcodes}. Choose your service to see the price and request a date.</p>
                    <ul className="wba-codes" aria-label={`${area.name} postcode districts we cover`}>{area.postcodes.map(code => <li key={code}>{code}</li>)}</ul>
                    <div className="wb-acts">
                      <WbLink className="wb-btn" href="#area-services">Choose my service</WbLink>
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
                review && (
                  <blockquote className="wba-quote">
                    <p>“{review.text}”</p>
                    <cite>{review.name}, {review.location}. Google review{/\d{4}/.test(review.date) ? `, ${review.date}` : ''}</cite>
                  </blockquote>
                )
              ) : (
                <FullPostcodeCheck areaName={area.name} />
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
                      <Link className="wb-btn" to={service.to}>Get my price</Link>
                    </article>
                  ))}
                </div>
                <p className="wba-more">
                  <Link className="wb-link" to="/move-in-cleaning-london">Move-in, from {gbp(MOVEIN_BASE_PRICES_P.studio)}</Link>
                  <Link className="wb-link" to="/after-builders-cleaning-london">After builders</Link>
                  <Link className="wb-link" to="/commercial">Commercial</Link>
                </p>
              </div>
            </section>
          )}

          {showJobs && (
            <section className="wb-sec wb-sec--mist" aria-labelledby="wba-proof">
              <div className="wb-w">
                <h2 className="wb-h2" id="wba-proof">Our work in {area.name}</h2>
                {(area.jobNotes ?? []).length > 0 && <ul className="wb-list">{(area.jobNotes ?? []).map(note => <li key={note}>{note}</li>)}</ul>}
                <div className="wb-legacy"><RecentJobsByArea areaName={area.name} /></div>
              </div>
            </section>
          )}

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
                <p className="wb-sub">Include the floor, lift or stair access, and where we can park with the equipment. For a move-out clean, tell us who will provide the keys. {covered ? 'We use the same published prices across our confirmed coverage area. ' : ''}Any parking or Congestion Charge is shown separately and agreed before the appointment.</p>
                <p className="wb-sub">{BOOKING_REQUEST_NOTE}</p>
              </div>
              <div>
                {covered && <div className="wba-check"><OutwardPostcodeCheck areaName={area.name} /></div>}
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
          ? <WbDock quoteHref="#area-services" label="Choose my service" whatsappHref={whatsapp} />
          : <WbDock quoteHref="#postcode" label="Check my postcode" whatsappHref={whatsapp} />}
      </WbPage>
    </BookingProvider>
  );
}
