import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, ChevronRight, HardHat, BedDouble, PaintRoller } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import { WbFooter, WbHeader, WbPage } from '../components/workbehind/WbChrome';
import QuoteIllustration from '../components/workbehind/QuoteIllustration';
import OfferEditor from '../components/workbehind/OfferEditor';
import { OFFER_GROUPS, savingP, type OfferGroup } from '../data/weeklyOffers';
import { ALL_OFFERS, WEEKS, type WeeklyOffer, type Week } from '../data/offerRotation';
import { trialLabel, trialStatus } from '../data/offerCalendar';
import { penceToDisplay as gbp } from '../data/pricing';
import '../styles/offers.css';

function OfferPrices({offer}: {offer:WeeklyOffer}) {
  if (offer.benefit) return <strong className="of-written">{offer.benefit}</strong>;
  if (offer.usualP===null || offer.proposedP===null || !savingP(offer)) return <strong className="of-written">Price under review</strong>;
  return <div className="of-price">
    <b>{gbp(offer.proposedP)}</b>
    <del aria-label={'Usual price ' + gbp(offer.usualP)}>{gbp(offer.usualP)}</del>
    <span>Save {gbp(savingP(offer))}</span>
  </div>;
}

function Art({offer}: {offer:WeeklyOffer}) {
  return <div className="of-art" aria-hidden="true">
    {offer.group==='After builders' ? (offer.id==='w4-builders' ? <PaintRoller/> : <HardHat/>)
      : offer.id==='mattresses' ? <BedDouble/>
      : <QuoteIllustration service={offer.group==='Carpets'?'carpet':offer.group==='Sofas'?'upholstery':offer.group==='Move-in'?'move_in':'end_of_tenancy'}/>}
  </div>;
}

function CalendarPreview({week,monday,paused,setMonday,setPaused}:{
  week:Week; monday:string; paused:boolean; setMonday:(day:string)=>void; setPaused:(value:boolean)=>void;
}) {
  const [today,setToday]=useState(()=>new Date());
  const valid=trialLabel(monday,week);
  return <details className="of-calendar" onToggle={e=>{ if(e.currentTarget.open)setToday(new Date()); }}>
    <summary><CalendarDays size={18}/> Try a start date</summary>
    <div className="of-trial">
      <label>First Monday <input type="date" value={monday} onChange={e=>{setMonday(e.target.value);setToday(new Date());}}/></label>
      <label><input type="checkbox" disabled={!valid} checked={paused} onChange={e=>setPaused(e.target.checked)}/> Simulate a pause</label>
    </div>
    <div role="status">
      {valid ? <ol>{WEEKS.map(n=><li key={n} aria-current={week===n?'true':undefined}>
        <b>Week {n}</b><span>{trialLabel(monday,n)}</span><span>{trialStatus(monday,n,today,paused)}</span>
      </li>)}</ol> : monday && <p>Choose a Monday to see all four weeks.</p>}
    </div>
    <p>Simulation only. The request date in London determines the week. Visit dates depend on availability. Nothing is saved or scheduled.</p>
  </details>;
}

function matchesGroup(offer:WeeklyOffer, group:OfferGroup) {
  return group==='All offers' || offer.group===group ||
    (group==='Carpets' && ['lounge','w2-pair','w3-pair','w3-return','w4-pair'].includes(offer.id));
}
function listUrl(week:Week,group:OfferGroup) {
  const params=new URLSearchParams();
  if (week!==1) params.set('week',String(week));
  if (group!=='All offers') params.set('service',group);
  return '/offers'+(params.size?'?'+params:'');
}

export default function OffersPage() {
  const [params, setParams]=useSearchParams();
  const [monday,setMonday]=useState('');
  const [paused,setPaused]=useState(false);
  const selected=ALL_OFFERS.find(o=>o.id===params.get('offer'));
  const week=selected?.week ?? WEEKS.find(n=>String(n)===params.get('week')) ?? 1;
  const group=OFFER_GROUPS.find(g=>g===params.get('service') && (!selected || matchesGroup(selected,g))) ?? 'All offers';
  const heading=useRef<HTMLHeadingElement>(null);
  const last=useRef<string>();
  const list=ALL_OFFERS.filter(row=>row.week===week && matchesGroup(row,group));
  function filter(nextWeek:Week, nextGroup:OfferGroup) {
    setParams(listUrl(nextWeek,nextGroup).split('?')[1] || '', {replace:true,preventScrollReset:true});
  }

  useEffect(()=>{
    if(selected) {
      last.current=selected.id;
      window.scrollTo({top:0,behavior:'instant'});
      heading.current?.focus({preventScroll:true});
    } else if (last.current) {
      const el=document.getElementById('view-'+last.current);
      el?.focus({preventScroll:true});
      el?.scrollIntoView({block:'center'});
      last.current=undefined;
    }
  },[selected]);

  return <BookingProvider><WbPage dock={false}>
    <WbHeader ctaHref="/#quote" ctaLabel="Standard quote" />
    <main id="main-content" className="of-main">
      <p className="of-flag">Private preview · Draft offers · No bookings or payments</p>
      {selected ? <section className="wb-w of-detail" data-group={selected.group}>
        <Link to={listUrl(week,group)} className="of-back"><ArrowLeft size={19}/> Back to week {week}</Link>
        <div className="of-detail-grid">
          <div className="of-brief">
            <div className="of-ident"><Art offer={selected}/><span className="of-kicker">{selected.group} · Week {week}</span></div>
            <h1 tabIndex={-1} ref={heading} className="wb-h2">{selected.title}</h1>
            {!selected.review && <><p className="of-kicker">Original package</p><OfferPrices offer={selected}/></>}
            <p className="of-check"><Check size={21}/>{selected.basket}</p>
            {!selected.review && <p>{selected.terms}</p>}
            <p>One offer per visit at one address. We’ll confirm the work and any parking or Congestion Charge separately before we ask for a deposit.</p>
          </div>
          <OfferEditor key={selected.id} offer={selected}/>
        </div>
      </section> : <>
        <section className="of-hero">
          <div className="wb-w">
            <div>
              <span className="of-kicker">VVE Clean · London</span>
              <h1 className="wb-h2">Weekly offers</h1>
              <p>See what’s included, change the items and compare your total with our usual price.</p>
            </div>
            <div className="of-weeks">
              <span className="of-kicker">Preview the four weeks</span>
              <div role="group" aria-label="Choose a week">
                {WEEKS.map(n=><button key={n} type="button" aria-pressed={n===week} onClick={()=>filter(n,group)}>Week {n}</button>)}
              </div>
              <CalendarPreview week={week} monday={monday} paused={paused} setMonday={setMonday} setPaused={setPaused}/>
            </div>
          </div>
        </section>
        <section className="wb-w of-collection" aria-label="Compare packages">
          <div className="of-tabs" role="group" aria-label="Filter offers">
            {OFFER_GROUPS.map(label=><button key={label} type="button" aria-pressed={group===label} onClick={()=>filter(week,label)}>{label}</button>)}
          </div>
          {params.has('offer') && <p role="status">That package is unavailable. Compare the other options below.</p>}
          <h2 className="of-heading" aria-live="polite">Week {week}<span>{list.length} {list.length===1?'offer':'offers'} · Dates to be agreed</span></h2>
          <div className="of-grid">
            {list.map(offer=><article key={offer.id} data-group={offer.group} className="of-card">
              <div className="of-copy">
                <span className="of-kicker">{offer.id==='mattresses'?'Mattresses':offer.group}</span>
                <h3>{offer.title}</h3>
                <p>{offer.basket}</p>
              </div>
              <Art offer={offer}/>
              <div className="of-foot">
                <OfferPrices offer={offer} />
                <Link id={'view-'+offer.id} to={'/offers?offer='+offer.id+(group==='All offers'?'':'&service='+encodeURIComponent(group))}
                  aria-label={'Check package for '+offer.title}>Check package <ArrowUpRight size={19} aria-hidden="true" /></Link>
              </div>
            </article>)}
          </div>
          <p className="of-info">Usual prices include standard multi-item savings. We’ll use the better eligible discount for one visit, with parking and any Congestion Charge shown separately.</p>
          <Link className="of-back" to="/pricing">Compare standard prices <ChevronRight size={17} /></Link>
        </section>
      </>}
    </main>
    <WbFooter />
  </WbPage></BookingProvider>;
}
