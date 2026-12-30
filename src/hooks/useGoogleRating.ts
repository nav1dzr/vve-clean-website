import { useEffect, useState } from 'react';
import { VERIFIED_GOOGLE_RATING } from '../data/googleRating';
import { parseGoogleRating, type GoogleRating as Rating } from '../lib/googleRatingDisplay';
import { isPrivatePage } from '../lib/privatePage';

const RETRY_DELAY_MS = 30_000;
const MAX_ATTEMPTS = 2;
let cached: Rating | null = VERIFIED_GOOGLE_RATING;
let pending = false;
let attempts = 0;
let finished = false;
let retryAfter = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(rating: Rating | null) => void>();

function scheduleRefresh() {
  if (finished || pending || attempts >= MAX_ATTEMPTS || listeners.size === 0 || isPrivatePage()) return;
  const delay = retryAfter - Date.now();
  if (delay > 0) {
    retryTimer ??= setTimeout(() => {
      retryTimer = undefined;
      scheduleRefresh();
    }, delay);
    return;
  }
  pending = true;
  attempts += 1;
  void (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch('/api/google-rating', {
        credentials: 'omit', cache: 'no-store', signal: controller.signal,
      });
      // Never repeat requests that the provider will reject for quota or configuration.
      if (response.status === 429 || response.status === 403) { finished = true; return; }
      if (!response.ok) throw new Error('Rating unavailable');
      const { rating } = await response.json();
      // Null means the integration is disabled, not a transient network fault.
      if (rating === null) { finished = true; return; }
      const next = parseGoogleRating(rating);
      if (!next) throw new Error('Invalid rating');
      // The endpoint always timestamps a new lookup. Use the server clock if
      // available so an incorrect device clock does not hide a valid update.
      const serverTime = Date.parse(response.headers?.get('date') ?? '');
      const checkedAt = Date.parse(next.verifiedOn);
      const age = (Number.isFinite(serverTime) ? serverTime : Date.now()) - checkedAt;
      if (age < -60_000 || age > 5 * 60_000) throw new Error('Unexpected rating date');
      // The in-memory result is a dated snapshot. Do not keep labelling it live
      // after navigation or a long-running browser visit.
      cached = { value: next.value, count: next.count, verifiedOn: next.verifiedOn, live: false };
      finished = true;
      listeners.forEach(listener => listener(cached));
    } catch {
      retryAfter = Date.now() + RETRY_DELAY_MS;
    } finally {
      clearTimeout(timeout);
      pending = false;
      scheduleRefresh();
    }
  })();
}

/** Share one public snapshot and at most one transient-failure retry per page visit. */
export function useGoogleRating() {
  const [rating, setRating] = useState<Rating | null>(cached);
  useEffect(() => {
    if (isPrivatePage()) return;
    listeners.add(setRating);
    setRating(cached);
    scheduleRefresh();
    return () => {
      listeners.delete(setRating);
      if (listeners.size === 0 && retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
    };
  }, []);
  return rating;
}
