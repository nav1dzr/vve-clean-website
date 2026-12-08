import type { GalleryBeforeAfterItem, GalleryItem } from '../../data/galleryMedia';
import { SOFA_BEFORE_AFTER } from '../../data/sofaMedia';
import { useManagedServiceHeroMedia, useManagedWebsiteMedia } from '../../lib/managedGalleryMedia';
import { useWebsiteMediaPosition } from '../../lib/websiteMediaPositions';

import { SOFA_OPENING_PHOTO, type WbStill } from '../../data/workBehindPhotos';
export { WB_PHOTO, type WbStill } from '../../data/workBehindPhotos';

function toStill(item: GalleryItem | null | undefined): WbStill | null {
  if (!item) return null;
  // A CRM selection brings its own label, used as the caption under the photo.
  if (item.type === 'photo') return { src: item.src, srcSet: item.srcSet, alt: item.alt, caption: item.label };
  if (item.type === 'before-after') return { src: item.after, alt: item.afterAlt, caption: item.label };
  return null;
}

// A photo published from CRM Media for the same position still takes over, so
// "replace this photo" keeps working on the redesigned pages.
export function useHomeHeroPhoto(): WbStill | null {
  return toStill(useManagedWebsiteMedia('homepage-hero-image'));
}

export function useHomeServicePhoto(topic: 'end-of-tenancy' | 'sofa', fallback: WbStill): WbStill {
  const card = useWebsiteMediaPosition(`homepage-service-${topic}`, null);
  const legacy = useWebsiteMediaPosition(`homepage-${topic}-image`, null);
  const service = useManagedServiceHeroMedia(topic === 'sofa' ? 'sofa-upholstery' : 'end-of-tenancy');
  return toStill(card ?? legacy ?? service) ?? fallback;
}

/** The carpet page's CRM hero position, the same one the current carpet page reads. */
export function useCarpetHeroPhoto(fallback: WbStill): WbStill {
  const named = useWebsiteMediaPosition('service-carpet-hero', null);
  const service = useManagedServiceHeroMedia('carpet');
  return toStill(named ?? service) ?? fallback;
}

/** A single opening photo changes desktop; a complete service pair also leads on mobile. */
export function useSofaOpening() {
  const named = useWebsiteMediaPosition('service-sofa-hero', null);
  const service = useManagedServiceHeroMedia('sofa-upholstery');
  const seat = SOFA_BEFORE_AFTER[0];
  const shared = useWebsiteMediaPosition<GalleryBeforeAfterItem>(`builtin-sofa-upholstery-${seat.id}`, seat);
  const hero = named ?? service;
  const pair = hero?.type === 'before-after' ? hero : shared ?? seat;
  const stripe: WbStill = toStill(hero) ?? SOFA_OPENING_PHOTO;
  return { pair, stripe, originalSeat: pair === seat };
}

/** React 18 has no camelCase prop for this attribute; pass it through as-is. */
export const HIGH_PRIORITY = { fetchpriority: 'high' } as Record<string, string>;

/** srcSet for a built-in carpet result photo, using its 640px web copy; a CRM-replaced photo keeps its own file. */
export function carpetResultSrcSet(src: string): string | undefined {
  const match = src.match(/^\/carpet\/before-after\/web\/carpet-(\w+-(?:before|after))\.jpg$/);
  return match ? `/images/work-behind/carpet-${match[1]}-640.webp 640w, ${src} 1600w` : undefined;
}
