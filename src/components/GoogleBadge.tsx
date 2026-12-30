import { Star } from 'lucide-react';
import { GOOGLE_READ_REVIEWS_LINK, GoogleIcon } from './GoogleBrand';
import { useGoogleRating } from '../hooks/useGoogleRating';
import { googleRatingSourceLabel, googleReviewCountLabel } from '../lib/googleRatingDisplay';

type GoogleBadgeProps = { className?: string; variant?: 'default' | 'compact' | 'inline' | 'score' };

export default function GoogleBadge({ className = '', variant = 'default' }: GoogleBadgeProps) {
  const rating = useGoogleRating();
  const source = googleRatingSourceLabel(rating);
  const compact = variant === 'compact';
  const countLabel = rating && googleReviewCountLabel(rating.count);
  const label = rating ? `VVE Clean is rated ${rating.value.toFixed(1)} out of 5 on Google from ${countLabel}. ${source}. Read our Google reviews (opens in a new tab)` : 'Read our reviews on Google (opens in a new tab)';
  if (variant === 'inline' || variant === 'score') {
    return (
      <a className={`wb-rating wb-rating--${variant} ${className}`} href={GOOGLE_READ_REVIEWS_LINK}
        target="_blank" rel="noopener noreferrer" aria-label={label}>
        {rating ? <>
          <span className="wb-rating__summary">
            <strong className="wb-rating__value">{rating.value.toFixed(1)}<Star size={16} fill="currentColor" aria-hidden="true" /></strong>
            <span className="wb-rating__count">{countLabel}</span>
          </span>
          <span className="wb-rating__source"><span translate="no" className="inline-block rounded bg-white px-1 font-normal not-italic tracking-normal text-[#5e5e5e]">Google Maps</span> · {source}</span>
        </> : <span className="wb-rating__summary"><span className="wb-rating__count">Read our reviews on Google</span></span>}
      </a>
    );
  }
  return <a href={GOOGLE_READ_REVIEWS_LINK} target="_blank" rel="noopener noreferrer" aria-label={label}
    className={`inline-flex w-fit max-w-full items-center gap-2.5 border border-slate-200 bg-white min-h-[44px] shadow-sm hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-royal-600 sm:w-[18rem] ${compact ? 'rounded-xl px-3 py-2' : 'rounded-2xl px-4 py-2.5'} ${className}`}>
    <span className="shrink-0"><GoogleIcon size={compact ? 18 : 22} /></span>
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-1.5">
        {rating && <>
          <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-navy-950">
            {rating.value.toFixed(1)}
            <Star size={15} className="shrink-0 fill-amber-400 text-amber-400" aria-hidden="true" />
          </span>
          <span className="whitespace-nowrap text-xs text-slate-700">{countLabel}</span>
        </>}
        <span className="text-xs font-semibold text-slate-700">
          {rating ? <span translate="no" className="whitespace-nowrap font-normal not-italic tracking-normal text-[#5e5e5e]">Google Maps</span> : 'Google Reviews'}
        </span>
      </span>
      {rating && <span className="text-xs text-slate-600">{source}</span>}
    </span>
  </a>;
}
