import { useState } from 'react';
import OfferHint from '../components/workbehind/OfferHint';
import { Link } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import AfterBuildersEnquiry from '../components/AfterBuildersEnquiry';
import { WbDock, WbFooter, WbHeader, WbLink, WbPage } from '../components/workbehind/WbChrome';
import { HIGH_PRIORITY } from '../components/workbehind/wbMedia';
import { buildersJobPhotos } from '../data/afterBuildersPhotos';
import {
  BUILDERS_BUDGET_GUIDE, BUILDERS_FAQS, BUILDERS_GUIDE_NOTICE, BUILDERS_LEVELS, BUILDERS_ROOMS, BUILDERS_SCHEMA,
  buildersWhatsAppLink, formatBuildersRange,
} from '../data/afterBuildersContent';
import { afterBuildersPhotoMessage, createAfterBuildersEnquiry } from '../lib/afterBuildersEnquiry';
import { useWebsiteMediaPosition } from '../lib/websiteMediaPositions';
import type { GalleryBeforeAfterItem, GalleryPhotoItem } from '../data/galleryMedia';
import { CONDITIONAL_DEPOSIT_NOTE, VAT_NOTE } from '../data/businessPolicy';
import {
  AFTER_BUILDERS_START_FROM_P, GARDEN_SERVICES_FROM_P, GARDEN_SERVICES_MIN_P, PRESSURE_WASHING_FROM_P,
  WINDOW_CLEANING_FROM_P, WINDOW_CLEANING_MIN_P, penceToDisplay as gbp,
} from '../data/pricing';
import './after-builders.css';
import '../styles/wb-services.css';

// After Builders Cleaning London in "The Work Behind" design. The approved
// guide ranges (shared/afterBuildersGuide.js), the extras, the room checklist,
// the FAQ and schema and the photo-enquiry form are the existing ones. The
// three levels sit side by side at every width. Photos come only from the CRM
// positions this page already had (after-builders-hero and
// after-builders-comparison); with none published, no photo or gallery shows.

const FLAT = BUILDERS_BUDGET_GUIDE[0];
const LEFT_BEHIND = [
  'Fine plaster dust on every ledge',
  'Paint spots on glass and frames',
  'Grout haze across new tiles',
  'Footprints over new floors',
];
const INCLUDED = BUILDERS_ROOMS.filter(room => room.title !== 'Internal windows & glass').map(room => room.title.replace('&', 'and'));
const EXTRAS = [
  ['Driveway, patio and paths', `from ${gbp(PRESSURE_WASHING_FROM_P)}`],
  ['Garden tidy', `from ${gbp(GARDEN_SERVICES_FROM_P)}, ${gbp(GARDEN_SERVICES_MIN_P)} minimum on its own`],
  ['Exterior windows', `from ${gbp(WINDOW_CLEANING_FROM_P)}, ${gbp(WINDOW_CLEANING_MIN_P)} minimum on its own`],
  ['Carpet and sofa cleaning', 'priced per room or item'],
  ['A return visit after more building work', 'quoted separately'],
  ['Parking', 'at actual cost'],
] as const;
const CONFIRM = [
  ['Send the rooms and photos', 'The postcode, size, the work done and a photo of each affected room.'],
  ['We assess the job', 'Dust, residue, finishes, glazing and access. Large projects may need a site visit.'],
  ['You get one fixed written quote', 'The cleaning list, price and any access costs, before you book.'],
];
const STEPS = [
  ['Send your enquiry', 'Share the postcode, size, building work, photos and preferred date. No payment is needed to enquire.'],
  ['We assess the job', 'We review dust, residue, finishes and access. Larger or complex projects may need plans or a site visit.'],
  ['Agree a fixed quote', 'Review the cleaning list, price, access costs and timing. Additional work needs your agreement before it is charged.'],
  ['Confirm the appointment', `${CONDITIONAL_DEPOSIT_NOTE} We’ll email your appointment confirmation.`],
  ['We clean the agreed areas', 'The team brings the products and equipment for the quoted tasks. Let us know if the site has changed since assessment.'],
  ['Check the completed work', 'We check against the agreed list. The balance is due on the cleaning day under your booking terms. Ask about a receipt and record of the work.'],
];
const CLIENTS = [
  ['Homeowners and landlords', 'Tell us when you need to move back in or prepare the property for tenants. Flag occupied rooms, furniture and personal belongings.'],
  ['Agents and property managers', 'Send the access arrangements, handover deadline and required cleaning list. Tell us what receipt or completion record you need.'],
  ['Builders, developers and businesses', 'Share plans, floor area, site rules and the stage of the work. We assess new-build units, commercial spaces and multi-visit requests individually.'],
];

function useBuildersPhotos() {
  const original = buildersJobPhotos;
  const hero = useWebsiteMediaPosition<GalleryPhotoItem>('after-builders-hero', original.hero?.src && original.hero.alt.trim() ? { type: 'photo', id: 'builders-hero', src: original.hero.src, alt: original.hero.alt, label: original.hero.caption || '' } : null);
  const pair = useWebsiteMediaPosition<GalleryBeforeAfterItem>('after-builders-comparison', original.before?.src && original.after?.src && original.before.alt.trim() && original.after.alt.trim() ? { type: 'before-after', id: 'builders-comparison', label: 'Before and after the builders’ clean', before: original.before.src, after: original.after.src, beforeAlt: original.before.alt, afterAlt: original.after.alt } : null);
  return {
    hero: hero?.src && hero.alt.trim() ? hero : null,
    pair: pair?.before && pair.after && pair.beforeAlt.trim() && pair.afterAlt.trim() ? pair : null,
  };
}

function Range({ value }: { value: string }) {
  const [low, high] = value.split('–');
  return <><span>{low}–</span><wbr /><span>{high}</span></>;
}

export default function WorkBehindAfterBuildersPage() {
  const [photoHref, setPhotoHref] = useState(() => buildersWhatsAppLink(afterBuildersPhotoMessage(createAfterBuildersEnquiry(), false)));
  const { hero, pair } = useBuildersPhotos();

  return (
    <BookingProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: BUILDERS_SCHEMA }} />
      <WbPage>
        <WbHeader ctaHref="#builders-quote" ctaLabel="Get my quote" />
        <main id="main-content">
          <section className={`wbs-open wbs-open--builders${hero ? ' has-photo' : ''}`} aria-labelledby="wbs-ab-title">
            <div className="wb-w wbs-open__grid">
              <div className="wbs-open__text">
                <h1 id="wbs-ab-title" className="wbo-h1"><span className="wbo-kick">After builders cleaning London</span> The builders have gone. The dust hasn’t.</h1>
                <p className="wbs-open__sub">Tell us which rooms they worked in. We send one written quote for the clean before you book.</p>
                <p className="wbo-price">Guide: {formatBuildersRange(FLAT.standard)} for a {FLAT.label.toLowerCase()}, standard clean</p>
                <div className="wb-acts">
                  <WbLink className="wb-btn" href="#builders-quote">Get my cleaning quote</WbLink>
                  <a className="wb-btn wb-btn--line" href={photoHref} target="_blank" rel="noopener noreferrer" data-track-location="after_builders_hero_whatsapp">Send photos on WhatsApp</a>
                </div>
              </div>
              {hero ? (
                <figure className="wbs-open__photo">
                  <img src={hero.src} srcSet={hero.srcSet} alt={hero.alt} {...HIGH_PRIORITY} />
                  {hero.label && <figcaption>{hero.label}</figcaption>}
                </figure>
              ) : (
                <div className="wbs-left">
                  <p className="wbs-left__h">What the builders leave</p>
                  <ul>{LEFT_BEHIND.map(item => <li key={item}>{item}</li>)}</ul>
                  <p className="wbs-left__note">We assess the residue and the surface before agreeing treatment. We cannot guarantee removal of every paint, sealant or adhesive mark.</p>
                </div>
              )}
            </div>
          </section>

          <section className="wb-sec wb-sec--mist" id="builders-prices" aria-labelledby="wbs-ab-prices">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-ab-prices">Guide prices, side by side</h2>
              <p className="wb-sub">{BUILDERS_GUIDE_NOTICE}</p>
              <div className="wbs-guide">
                <div>
                  <table className="wbs-levels">
                    <caption className="sr-only">Indicative after-builders cleaning budgets in pounds for light, standard and deep sparkle cleans. Final scope and price are assessed for each property.</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="wbs-levels__prop">Your property</th>
                        {BUILDERS_LEVELS.map(level => <th scope="col" key={level.key} data-level={level.key}>{level.key === 'deep' ? 'Deep sparkle' : level.label.replace(' clean', '')}{level.key === 'standard' && <small>Post-renovation guide</small>}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {BUILDERS_BUDGET_GUIDE.map(row => (
                        <tr key={row.key} data-price-key={row.key}>
                          <th scope="row">{row.label}<small>{row.note}</small></th>
                          {BUILDERS_LEVELS.map(level => <td key={level.key} data-level={level.key}><Range value={formatBuildersRange(row[level.key])} /></td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <dl className="wbs-level-notes">
                    {BUILDERS_LEVELS.map(level => <div key={level.key} data-level={level.key}><dt>{level.label}</dt><dd>{level.description}</dd></div>)}
                  </dl>
                  <p className="wb-cap">{VAT_NOTE} A small renovation or one main area starts from {gbp(AFTER_BUILDERS_START_FROM_P)} after assessment. Large or unusual layouts, extensive glazing and difficult residue need an individual assessment; an additional visit is quoted separately.</p>
                </div>
                <aside className="wbs-beside" aria-label="What the price covers">
                  <div>
                    <h3>Included in the clean</h3>
                    <ul className="wbo-ticks">{INCLUDED.map(item => <li key={item}>{item}</li>)}</ul>
                    <p className="wbs-beside__note">Empty cupboard interiors and safely reachable internal glass are included when they are listed in your quote.</p>
                  </div>
                  <div>
                    <h3>Costs extra</h3>
                    <ul className="wbs-extras">{EXTRAS.map(([name, price]) => <li key={name}><span>{name}</span><span>{price}</span></li>)}</ul>
                    <p className="wbs-beside__note">Building-waste clearance and repairs are not part of the cleaning quote. Each extra is listed separately, so you choose what goes ahead.</p>
                  </div>
                  <div>
                    <h3>How we confirm the price</h3>
                    <ol className="wbs-confirm">{CONFIRM.map(([title, body]) => <li key={title}><b>{title}</b><span>{body}</span></li>)}</ol>
                  </div>
                </aside>
              </div>
            </div>
          </section>

          {pair && (
            <section className="wb-sec" id="builders-results" aria-labelledby="wbs-ab-results">
              <div className="wb-w">
                <h2 className="wb-h2" id="wbs-ab-results">{pair.label || 'Before and after the builders’ clean'}</h2>
                <div className="wb-two wbs-results">
                  <div className="wb-fig"><img src={pair.before} alt={pair.beforeAlt} loading="lazy" decoding="async" /><span className="wb-tape">Before</span></div>
                  <div className="wb-fig"><img src={pair.after} alt={pair.afterAlt} loading="lazy" decoding="async" /><span className="wb-tape">After</span></div>
                </div>
              </div>
            </section>
          )}

          <section className="wb-sec" id="builders-checklist" aria-labelledby="wbs-ab-list">
            <div className="wb-w wbs-split">
              <div>
                <h2 className="wb-h2" id="wbs-ab-list">The cleaning list, room by room</h2>
                <p className="wb-sub">For the rooms we agree to clean, we plan dust removal, reachable surfaces, fittings and suitable floor cleaning together. Your written quote defines the work.</p>
              </div>
              <div className="wb-faq">
                {BUILDERS_ROOMS.map((room, index) => (
                  <details key={room.title} open={index === 0}>
                    <summary>{room.title}</summary>
                    <p>{room.summary}</p>
                    <ul className="wbo-ticks wbs-tasks">{room.tasks.map(task => <li key={task}>{task}</li>)}</ul>
                    <p><b>Check with us: </b>{room.assessment}</p>
                  </details>
                ))}
                <details>
                  <summary>Paint, plaster and stubborn marks</summary>
                  <p>Paint, plaster, grout haze, silicone and adhesive need surface-specific assessment. We cannot guarantee removal of every mark or repair permanent damage. Tell us about natural stone, coated glass, timber and fresh paint.</p>
                </details>
                <details>
                  <summary>Preparing the site</summary>
                  <p>Your builders should remove tools, rubble and excess waste. Building-waste clearance and repairs are not part of the cleaning quote. Flag stairs, lifts, parking, high areas, restricted hours and returning trades before we agree the visit.</p>
                </details>
              </div>
            </div>
          </section>

          <section className="wb-sec wb-sec--carpet" id="builders-process" aria-labelledby="wbs-ab-steps">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-ab-steps">From photos to the final check</h2>
              <ol className="wb-steps wbs-steps6">{STEPS.map(([title, body], index) => <li key={title}><b>{index + 1}</b><h3>{title}</h3><p>{body}</p></li>)}</ol>
              <p className="wb-cap" style={{ color: '#d5e2f5', marginTop: 28 }}>£5m public liability insurance. Please give at least 24 hours’ notice to change a confirmed appointment. <Link to="/terms-of-service" style={{ color: '#fff' }}>Booking terms</Link></p>
            </div>
          </section>

          <section className="wb-sec" aria-labelledby="wbs-ab-clients">
            <div className="wb-w wb-terms-wrap">
              <h2 className="wb-h2" id="wbs-ab-clients">A quote that fits your project</h2>
              <dl className="wb-terms">{CLIENTS.map(([title, body]) => <div key={title}><dt>{title}</dt><dd>{body}</dd></div>)}</dl>
            </div>
          </section>

          <section className="wb-sec wb-sec--mist" id="builders-faq" aria-labelledby="wbs-ab-faq">
            <div className="wb-w">
              <h2 className="wb-h2" id="wbs-ab-faq">Questions</h2>
              <div className="wb-faq">{BUILDERS_FAQS.map(faq => <details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div>
            </div>
          </section>

          <section className="wb-sec" id="builders-quote" aria-labelledby="wbs-ab-quote">
            <div className="wb-w wbs-enquiry">
              <div>
                <h2 className="wb-h2" id="wbs-ab-quote">Tell us what needs cleaning</h2>
                <p className="wb-sub">A few choices help us understand the job. Leave anything you are unsure about and send photos later.</p>
                {import.meta.env.VITE_OFFERS_PREVIEW==='draft' && <OfferHint service="builders"/>}
                <p className="wbs-note"><b>A quote request, not a booking.</b> We’ll check the work, price and date with you. {CONDITIONAL_DEPOSIT_NOTE}</p>
                <p className="wb-cap">Prefer WhatsApp? Send a view of each affected room and a close-up of any residue. Keep people and personal documents out of the photos.</p>
              </div>
              <div className="builders-page wb-legacy wbs-form"><AfterBuildersEnquiry onPhotoLinkChange={setPhotoHref} /></div>
            </div>
          </section>
        </main>
        <WbFooter />
        <WbDock quoteHref="#builders-quote" label="Get my quote" whatsappHref={photoHref} whatsappTrack="after_builders_sticky_whatsapp" />
      </WbPage>
    </BookingProvider>
  );
}
