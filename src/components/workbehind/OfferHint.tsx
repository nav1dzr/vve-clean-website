import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Ticket, X } from 'lucide-react';
import { OFFERS, savingP } from '../../data/weeklyOffers';
import { offerBasket } from '../../data/offerBaskets';
import { penceToDisplay as gbp } from '../../data/pricing';
import { computeCarpetPrice, type CarpetCounts } from '../../data/carpetPricing';
import '../../styles/offer-hint.css';

type Context =
  | { service: 'carpet'|'upholstery'; counts: CarpetCounts; condition:string; addHall?:()=>void }
  | { service: 'moving'; size:string; baths:number; wcs:number; hasExtras:boolean }
  | { service: 'tenancy'; tailored:boolean }
  | { service: 'builders' };

// The combined preview uses week one on service pages. Only suggest a package
// that can contain the selected items. Never edit a visitor's quote to fit it.
function suggest(ctx:Context) {
  if (ctx.service==='builders') return 'builders';
  if (ctx.service==='tenancy') return ctx.tailored ? 'fridge' : 'complete-flat';
  if (ctx.service==='moving') return ctx.size==='bed2' && ctx.baths===1 && ctx.wcs===0 && !ctx.hasExtras ? 'moving' : null;
  if (ctx.condition!=='normal') return null;
  const choices = ctx.service==='carpet' ? ['bedrooms-hall','lounge'] : ['two-sofas','lounge','mattresses'];
  return choices.find(id=>{
    const basket=offerBasket(id);
    return basket?.kind==='carpet' && Object.entries(ctx.counts).every(([key,n])=>(n??0)<=(basket.items[key]??0));
  });
}

// Show an everyday saving only if adding the area changes the actual visit
// total by exactly zero. This never inserts an item without a deliberate tap.
function samePriceHallway(ctx:Context) {
  if(ctx.service!=='carpet' || ctx.condition!=='normal' || !ctx.addHall || ctx.counts.hallway ||
    !(ctx.counts.bedroom || ctx.counts.living_room)) return null;
  const before=computeCarpetPrice(ctx.counts,'normal');
  const after=computeCarpetPrice({...ctx.counts,hallway:1},'normal');
  if(!before.minApplied || before.isPhotoQuote || after.isPhotoQuote || before.finalTotal!==after.finalTotal) return null;
  return gbp(Math.round(after.finalTotal*100));
}

export default function OfferHint(ctx:Context) {
  const [hidden,setHidden]=useState(false);
  const [expanded,setExpanded]=useState<string | null>();
  const panel=useRef<HTMLElement>(null);
  const id=suggest(ctx);
  const offer=OFFERS.find(item=>item.id===id);
  const samePrice=samePriceHallway(ctx);
  const key=samePrice ? 'hallway' : id;
  const open=!!key && expanded===key;
  const setOpen=(next:boolean)=>setExpanded(next ? key : undefined);
  useEffect(()=>{
    if (open && !hidden) panel.current?.scrollIntoView?.({block:'nearest',behavior:'instant'});
  },[open,hidden]);
  if (hidden) return null;
  if (samePrice && ctx.service==='carpet') return <aside ref={panel} className="of-hint" data-offer-hint="" aria-label="Make the most of your visit">
    <div>
      <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>
        <Ticket size={21} aria-hidden="true"/>
        <span><small>Within your visit minimum</small>Add the hallway for the same {samePrice}</span>
        <ChevronDown size={18} aria-hidden="true"/>
      </button>
      <button type="button" aria-label="Dismiss offer" onClick={()=>setHidden(true)}><X size={17}/></button>
    </div>
    {open && <div className="of-hint-copy"><p>One standard hallway carpet fits within the minimum for this visit. Your cleaning total stays at {samePrice}.</p>
      <button className="of-add" type="button" onClick={()=>{ctx.addHall?.();setOpen(false);}}>Add one hallway</button>
    </div>}
  </aside>;
  if (!offer || (offer.id!=='builders' && !savingP(offer))) return null;
  return <aside ref={panel} className="of-hint" data-offer-hint="" aria-label="Suggested package">
    <div>
      <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>
        <Ticket size={21} aria-hidden="true"/>
        <span><small>Offer preview</small>{offer.title}{offer.proposedP!==null && ' · '+gbp(offer.proposedP)}</span>
        <ChevronDown size={18} aria-hidden="true"/>
      </button>
      <button type="button" aria-label="Dismiss offer" onClick={()=>setHidden(true)}><X size={17}/></button>
    </div>
    {open && <div className="of-hint-copy">
      <p>{offer.id==='builders' ? 'One suitable bedroom carpet worth up to £50 with an assessed renovation clean of £500 or more. We’ll check a photo first.'
        : offer.basket+'. Usual price '+gbp(offer.usualP!)+'.'}</p>
      <p>This draft leaves your quote unchanged.</p>
      <Link to={'/offers?offer='+offer.id}>See package details →</Link>
    </div>}
  </aside>;
}
