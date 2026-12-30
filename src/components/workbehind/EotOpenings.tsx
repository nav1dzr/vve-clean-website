import { useState } from 'react';
import { LayoutImg, WbLink } from './WbChrome';
import { HIGH_PRIORITY } from './wbMedia';
import type { GalleryPhotoItem } from '../../data/galleryMedia';
import { EOT_OPENING_PHOTO, EOT_ROOM_DETAILS } from '../../data/eotOpeningPhotos';
import { selectServiceHeroMedia, usePublishedReferences } from '../../lib/managedGalleryMedia';
import { resolveWebsiteMediaPosition } from '../../lib/websiteMediaPositions';
import ServiceProof from './ServiceProof';
import { EOT_BASE_PRICES_P, EOT_TAILORED_START_PRICES_P, EOT_EXTRA_BATH_P, EOT_EXTRA_WC_P, EOT_GUARANTEE_HOURS, penceToDisplay as gbp } from '../../data/pricing';
import { VAT_SHORT_NOTE } from '../../data/businessPolicy';
import { EOT_SIZES } from '../../data/endOfTenancyContent';
import '../../styles/wb-openings.css';

// End of Tenancy opening chosen on 23 November 2026: the checkout sheet on
// phones and tablets (lead photo, then the checklist and price ladder directly
// underneath), the room-by-room layout on desktop (lead photo across the top,
// three supporting photos, each a different part of the clean).
//
// One lead photo serves both layouts. It reads the CRM position
// "End of tenancy · Opening photograph" (service-end-of-tenancy-hero).
//
// The three supporting photos appear on desktop only and are never downloaded
// by phones (see LayoutImg).

const DAYS = EOT_GUARANTEE_HOURS / 24;
const GUARANTEE = `Tell us within ${DAYS} days if we missed agreed work and we come back once to re-clean it.`;

function RoomPhoto({ photo, original, lead = false }: { photo: GalleryPhotoItem; original: GalleryPhotoItem; lead?: boolean }) {
  const [failed, setFailed] = useState('');
  const shown = failed === photo.src ? original : photo;
  const image = { src: shown.src, alt: shown.alt, srcSet: shown.srcSet, onError: () => setFailed(photo.src) };
  return (
    <figure className={lead ? 'wbo-eot__lead' : 'wbo-eot__tile wbo-wide'}>
      {lead ? <img {...image} sizes="(max-width: 1000px) 100vw, (max-width: 1600px) 59vw, 944px" {...HIGH_PRIORITY} />
        : <LayoutImg {...image} only="wide" sizes="(max-width: 1600px) 20vw, 315px" loading="lazy" decoding="async" />}
      <figcaption>{shown.label}</figcaption>
    </figure>
  );
}

export function EotOpening({ included }: { included: readonly string[] }) {
  const references = usePublishedReferences();
  const selected = resolveWebsiteMediaPosition<GalleryPhotoItem>(EOT_OPENING_PHOTO.id, null, references) ?? selectServiceHeroMedia(references, 'end-of-tenancy');
  const lead = selected?.type === 'before-after'
    ? { ...EOT_OPENING_PHOTO, src: selected.after, alt: selected.afterAlt, label: selected.label }
    : selected?.type === 'photo' ? selected : EOT_OPENING_PHOTO;
  return (
    <section className="wbo-eot" aria-labelledby="wbo-eot-title">
      <div className="wbo-eot__in">
        <div className="wbo-eot__head">
          <h1 id="wbo-eot-title" className="wbo-h1">
            <span className="wbo-kick">Moving out in London?</span>{' '}
            End of tenancy cleaning
          </h1>
          <section className="wbo-compare" aria-label="Two-bedroom flat prices">
            <h2>Two-bedroom flat · One bathroom</h2>
            <dl>
              <div><dt>Tailored</dt><dd>from {gbp(EOT_TAILORED_START_PRICES_P.bed2)}</dd></div>
              <div><dt>Complete</dt><dd>{gbp(EOT_BASE_PRICES_P.bed2)}</dd></div>
            </dl>
            <p>Both include the oven, hob and extractor. Complete adds the inside of cupboards, wardrobes and appliances such as the fridge and washing machine.</p>
          </section>
          <ServiceProof />
        </div>

        <div id="room-details" className="wbo-eot__media">
          <RoomPhoto lead photo={lead} original={EOT_OPENING_PHOTO} />
          {EOT_ROOM_DETAILS.map(({ photo }) => {
            const tile = resolveWebsiteMediaPosition(photo.id, photo, references) ?? photo;
            return <RoomPhoto key={photo.id} photo={tile} original={photo} />;
          })}
        </div>

        <div className="wbo-eot__sheet wbo-narrow">
          <div>
            <h2 className="wbo-sheet__h">What’s in a Complete clean</h2>
            <ul className="wbo-ticks">{included.map(item => <li key={item}>{item}</li>)}</ul>
          </div>
          <div>
            <h2 className="wbo-sheet__h">Complete prices · One bathroom</h2>
            <table className="wbo-ladder">
              <tbody>{EOT_SIZES.map(([label, pence]) => <tr key={label}><th scope="row">{label}</th><td>{gbp(pence)}</td></tr>)}</tbody>
            </table>
            <p className="wbo-fine">Extra bathroom +{gbp(EOT_EXTRA_BATH_P)}, separate WC +{gbp(EOT_EXTRA_WC_P)}. Houses and 5+ bedrooms are priced in the quote. {VAT_SHORT_NOTE} {GUARANTEE}</p>
          </div>
        </div>

        <div className="wbo-eot__pitch">
          <p className="wbo-price wbo-wide">Studio Complete {gbp(EOT_BASE_PRICES_P.studio)}</p>
          <p className="wbo-wide">{GUARANTEE}</p>
          <div className="wb-acts"><WbLink className="wb-btn" href="#quote">Get my price</WbLink></div>
        </div>
      </div>
    </section>
  );
}
