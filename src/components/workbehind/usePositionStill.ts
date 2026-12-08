import type { GalleryBeforeAfterItem, GalleryPhotoItem } from '../../data/galleryMedia';
import { type WbStill } from '../../data/workBehindPhotos';
import { useWebsiteMediaPosition } from '../../lib/websiteMediaPositions';

/** The published caption and alt text travel together when an original is replaced. */
export function usePositionStill(key: string, original: WbStill): WbStill;
export function usePositionStill(key: string, original: null): WbStill | null;
export function usePositionStill(key: string, original: WbStill | null): WbStill | null {
  const selected = useWebsiteMediaPosition<GalleryPhotoItem>(key, null);
  return selected ? { src: selected.src, srcSet: selected.srcSet, alt: selected.alt, caption: selected.label } : original;
}

export function usePositionPair(key: string, sharedKey: string): GalleryBeforeAfterItem | null {
  const shared = useWebsiteMediaPosition<GalleryBeforeAfterItem>(sharedKey, null);
  return useWebsiteMediaPosition<GalleryBeforeAfterItem>(key, shared);
}
