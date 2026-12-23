import { useState } from 'react';
import { ArrowLeft, Check, Minus, Plus, RotateCcw } from 'lucide-react';
import { compareOffer, offerBasket, type OfferBasket } from '../../data/offerEligibility';
import { checkedReference, type WeeklyOffer } from '../../data/offerRotation';
import { CARPET_MIN_BOOKING_P, penceToDisplay as gbp } from '../../data/pricing';
import { CARPET_ITEM_DEFS } from '../../data/carpetPricing';

function Quantity({ label, value, onChange, min = 0, max = 5 }:
  {label: string; value: number; onChange: (n:number)=>void; min?:number; max?:number}) {
  return <div className="of-row">
    <span>{label}</span>
    <div className="of-step">
      <button type="button" aria-label={'Remove '+label} disabled={value <= min} onClick={()=>onChange(value-1)}><Minus size={17}/></button>
      <b>{value}</b>
      <button type="button" aria-label={'Add '+label} disabled={value >= max} onClick={()=>onChange(value+1)}><Plus size={17}/></button>
    </div>
  </div>;
}

function Tick({label,value,onChange}: {label: string; value:boolean; onChange: (next:boolean)=>void}) {
  return <label className="of-tick"><input type="checkbox" checked={value} onChange={e=>onChange(e.target.checked)} />{label}</label>;
}

function Settings({basket, change}: {basket:OfferBasket; change:(next:OfferBasket)=>void}) {
  if (basket.kind === 'carpet') return <>
    {Object.entries(basket.items).map(([key,value])=>
      <Quantity key={key} label={CARPET_ITEM_DEFS.find(row=>row.key===key)?.label ?? key} value={value}
        onChange={n=>change({...basket,items:{...basket.items,[key]:n}})} />)}
    <Tick label="Heavy staining" value={basket.condition==='heavy'} onChange={v=>change({...basket,condition:v?'heavy':'normal'})} />
  </>;
  if (basket.kind==='builders') return null;
  return <>
    <Quantity label="Full bathrooms" min={1} value={basket.extraBathrooms+1} onChange={n=>change({...basket,extraBathrooms:n-1})} />
    <Quantity label="Separate WCs" value={basket.extraWcs} onChange={n=>change({...basket,extraWcs:n})} />
    {basket.kind==='moving' && <>
      <Tick label="Inside oven" value={!!basket.oven} onChange={v=>change({...basket,oven:v})} />
      <Tick label="Inside fridge" value={!!basket.fridge} onChange={v=>change({...basket,fridge:v})} />
    </>}
  </>;
}

function Assessment({offer}: {offer:WeeklyOffer}) {
  const reference = checkedReference(offer.id);
  const builders = offer.group==='After builders';
  return <div className="of-receipt">
    <span className="of-kicker">{builders ? 'Written assessment' : 'Eligibility check'}</span>
    <h2>{offer.benefit}</h2>
    {reference && <p>{reference.label} · {gbp(reference.priceP)}</p>}
    <p>{offer.terms}</p>
    <h3>What we’ll need</h3>
    <p>{builders ? 'Photos, the areas to clean, what the builders did and when they finish. We’ll agree the full cost with you in writing.'
      : offer.id==='w3-corner' ? 'A photo of the full sofa and the fabric label, if available.'
      : offer.id==='w4-weekday' ? 'Your preferred weekday and the sofa dimensions.'
      : offer.id==='w2-bath' ? 'Your property type, number of bedrooms and full bathrooms.'
      : offer.id==='w3-credit' ? 'The tenancy package and the rooms needing carpet cleaning.'
      : 'Your booking history and the items you’d like us to clean.'}</p>
    <p className="of-notice">Preview only. No quote or availability has been agreed.</p>
  </div>;
}

export default function OfferEditor({ offer }: {offer:WeeklyOffer}) {
  const [basket,change] = useState(()=>offerBasket(offer.id));
  const [leaflet,setLeaflet] = useState(false);
  const [review,setReview] = useState(false);
  if (offer.review) return <Assessment offer={offer}/>;
  if (!basket) return <p role="status">We need to check this package before quoting.</p>;
  const result = compareOffer(offer.id,basket,{mode:'preview',leaflet});
  const carpet=basket.kind==='carpet';
  const heavy=carpet && basket.condition==='heavy';
  const empty=carpet && !Object.values(basket.items).some(Boolean);
  const label=result.winner==='leaflet'?'Leaflet price':result.winner==='offer'?'Package price':'Standard price';
  const reset=()=>{ change(offerBasket(offer.id)); setReview(false); };
  const summary=carpet ? Object.entries(basket.items).filter(([,n])=>n>0).map(([key,n])=>n+' × '+CARPET_ITEM_DEFS.find(row=>row.key===key)?.label)
    : basket.kind==='builders' ? [] : [
      basket.size==='studio'?'Studio':basket.size==='bed1'?'1 bedroom':basket.size.slice(3)+' bedrooms',
      basket.extraBathrooms+1+' full bathroom'+(basket.extraBathrooms?'s':''),
      ...(basket.extraWcs?[basket.extraWcs+' separate WC'+(basket.extraWcs>1?'s':'')]:[]),
      ...(basket.kind==='eot'?[basket.package==='complete'?'Complete clean':'Tailored clean',
        ...(basket.tailoredAddOns?.fridgeFreezerInside?['Inside fridge/freezer']:[]),
        ...(basket.tailoredAddOns?.cupboards?['Cupboards, drawers and wardrobes']:[])]
        :['Move-in clean',...(basket.oven?['Inside oven']:[]),...(basket.fridge?['Inside fridge']:[]),
          ...(basket.carpetBundle?['Two bedroom carpets and hallway']:[])]),
    ];
  return <div className="of-receipt">
    <span className="of-kicker">{review?'Review only':'Your visit'}</span>
    <h2>{review?'Check your selection':'Adjust the package'}</h2>
    {review ? <ul>{summary.map(line=><li key={line}><Check size={17}/>{line}</li>)}{heavy&&<li>Heavy staining</li>}</ul> : <>
      <Settings basket={basket} change={change}/>
      {carpet && <Tick label="I have a LEAFLET20 code" value={leaflet} onChange={setLeaflet}/>}
    </>}
    <div role="status" aria-live="polite" aria-atomic="true" className="of-result">
      {empty ? <p>Choose at least one item.</p> : result.totalP===null ? <p>We’ll need to assess this combination before pricing it.</p> : <>
        {result.savingP>0 && result.usualP!==null && <>
          <div><span>Usual visit</span><span>{gbp(result.usualP)}</span></div>
          <div><span>{result.winner==='leaflet'?'Leaflet':'Weekly'} saving</span><span>−{gbp(result.savingP)}</span></div>
        </>}
        <div className="of-total"><span>{heavy?'Estimate':label}</span><b>{gbp(result.totalP)}</b></div>
        {result.needsReview && <p className="of-notice">Your selection has changed. The weekly offer is off. We’ll check any extras before confirming a price.</p>}
        {leaflet && <p>{result.winner==='leaflet' ? 'Your leaflet gives you the best available total.' : 'We’ve checked your leaflet and kept the lower price.'} Only one discount applies.</p>}
        {carpet && <p>The {gbp(CARPET_MIN_BOOKING_P)} minimum applies to the whole visit.</p>}
      </>}
    </div>
    {review && <p className="of-notice">Preview complete. No booking has been sent or money taken.</p>}
    <button className="wb-btn" type="button" disabled={empty || result.totalP===null} onClick={()=>setReview(!review)}>
      {review?<><ArrowLeft size={18}/> Edit selection</>:'Preview request'}
    </button>
    {!result.matches && <button className="of-reset" type="button" onClick={reset}><RotateCcw size={16}/> Restore original package</button>}
  </div>;
}
