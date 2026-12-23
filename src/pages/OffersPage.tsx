import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import { WbFooter, WbHeader, WbPage } from '../components/workbehind/WbChrome';
import { WB_PHOTO } from '../data/workBehindPhotos';
import { OFFER_GROUPS, OFFERS, savingP, type OfferGroup } from '../data/weeklyOffers';
import { penceToDisplay as gbp } from '../data/pricing';
import '../styles/offers.css';

function OfferPrices({ offer }: { offer: typeof OFFERS[number] }) {
  const saving = savingP(offer);
  if (offer.proposedP === null) return <strong className="of-written">Written quote</strong>;
  if (!saving || offer.usualP === null) return <strong className="of-written">Price under review</strong>;
  return <div className="of-price">
    <b>{gbp(offer.proposedP)}</b>
    <del aria-label={'Usual price ' + gbp(offer.usualP)}>{gbp(offer.usualP)}</del>
    <span>Save {gbp(saving)}</span>
  </div>;
}

export default function OffersPage() {
  const [params] = useSearchParams();
  const selected = OFFERS.find(row => row.id === params.get('offer'));
  const [group, setGroup] = useState<OfferGroup>('All offers');
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef<string>();
  const list = OFFERS.filter(row => group === 'All offers' || row.group === group || (group === 'Carpets' && row.id === 'lounge'));

  useEffect(() => {
    if (selected) {
      last.current = selected.id;
      window.scrollTo({top:0, behavior:'instant'});
      heading.current?.focus({preventScroll:true});
    } else if (last.current) {
      const el = document.getElementById('view-' + last.current);
      el?.focus({preventScroll:true});
      el?.scrollIntoView({block:'center'});
    }
  }, [selected]);

  return <BookingProvider><WbPage dock={false}>
    <WbHeader ctaHref="/#quote" ctaLabel="Standard quote" />
    <main id="main-content" className="of-main">
      <p className="of-flag">Private preview · Proposed packages only · No orders or payments</p>
      {selected ? <section className="wb-w of-detail">
        <Link to="/offers" className="of-back"><ArrowLeft size={19}/> All offers</Link>
        <div className="of-detail-grid">
          <div>
            <span className="of-kicker">{selected.group}</span>
            <h1 ref={heading} tabIndex={-1} className="wb-h2">{selected.title}</h1>
            <p>{selected.note}</p>
            <div className="of-check"><Check aria-hidden="true"/>{selected.basket}</div>
            <h2>What to check</h2>
            <p>{selected.terms}</p>
            <p>One offer per visit. Parking and any applicable congestion charge are shown separately. We agree the details with you before requesting a deposit.</p>
          </div>
          <aside className="of-card">
            <span className="of-kicker">Your proposed package</span>
            <OfferPrices offer={selected} />
            <p>Dates and availability are awaiting approval. You can review this package here. It cannot be booked yet.</p>
            <Link className="wb-btn wb-btn--dark" to="/offers">Compare other offers</Link>
          </aside>
        </div>
      </section> : <>
        <section className="of-hero">
          <div className="wb-w">
            <div>
              <span className="of-kicker"><CalendarDays size={18}/> Weekly offers</span>
              <h1 className="wb-h2">One visit. <br/>More done.</h1>
              <p>See what’s included and what you’d save when we clean everything together.</p>
            </div>
            <img src={WB_PHOTO.heroWide.src} alt={WB_PHOTO.heroWide.alt} />
          </div>
        </section>
        <section className="wb-w of-collection" aria-labelledby="offers-title">
          <h2 id="offers-title" className="sr-only">Choose a package</h2>
          <div className="of-tabs" role="group" aria-label="Filter offers">
            {OFFER_GROUPS.map(label => <button key={label} type="button" aria-pressed={group===label} onClick={()=>setGroup(label)}>{label}</button>)}
          </div>
          {params.has('offer') && <p role="status">That package is unavailable. Compare the other options below.</p>}
          <div className="of-grid">
            {list.map(offer => <article key={offer.id} className="of-card">
              <span className="of-kicker">{offer.group}</span>
              <h3>{offer.title}</h3>
              <p>{offer.note}</p>
              <OfferPrices offer={offer} />
              <Link id={'view-'+offer.id} to={'/offers?offer='+offer.id} aria-label={'Check package for '+offer.title}>Check package <ArrowUpRight size={21} aria-hidden="true" /></Link>
            </article>)}
          </div>
          <p className="of-info">One package per visit. We’ll confirm the scope and any access costs with you. Offer dates are still to be agreed.</p>
          <Link className="of-back" to="/pricing">Compare standard prices <ChevronRight size={17} /></Link>
        </section>
      </>}
    </main>
    <WbFooter />
  </WbPage></BookingProvider>;
}
