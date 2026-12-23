import type { CarpetVideo } from '../data/carpetMedia';
import { GALLERY_MEDIA, type GalleryItem } from '../data/galleryMedia';
import { matchesNamedArea } from './areaMatch';

// The gallery already contains all carpet result and process videos. Using
// one list also prevents a replaced clip from reappearing under its old tag.
export const AREA_MEDIA = Object.values(GALLERY_MEDIA).flat();

export function collectAreaJobs(
  areaName: string,
  media: GalleryItem[] = AREA_MEDIA,
  extraClips: CarpetVideo[] = [],
): GalleryItem[] {
  const clips = extraClips.map(clip => ({ ...clip, type: 'video' as const }));
  return [...media, ...clips].filter(item => matchesNamedArea(item.location, areaName) && isPublicAreaItem(item));
}

// Area pages make an otherwise generic caption much more specific. A final
// display guard for common address/contact patterns supplements human review
// of the public text and image at publication time.
const privateText = [
  /\b(?:gir|[a-z]{1,2}\d[\da-z]?)\s*\d[a-z]{2}\b/i,
  /\b(?:flat|apartment|unit)\s+#?\d+[a-z]?\b/i,
  /\b\d+[a-z]?\s+(?!bed(?:room)?s?\b)(?:[\p{L}’'.-]+\s+){1,5}(?:road|rd|street|st|lane|ln|avenue|ave|close|drive|way|square|place|house|court|gardens|terrace|mews|crescent)\b/iu,
  /\S+@\S+|\b(?:44|0)(?:[\s()-]*\d){10}\b/,
];

export function publicJobNotes(notes: string[] = []) {
  return notes.map(note => note.trim()).filter(note => note && !privateText.some(pattern => pattern.test(note)));
}

export function isPublicAreaItem(item: GalleryItem): boolean {
  const captions = item.type === 'before-after'
    ? [item.beforeAlt, item.afterAlt, item.beforeLabel, item.afterLabel]
    : [item.type === 'photo' ? item.alt : item.description];
  return ![item.label, ...captions].some(text => text && privateText.some(pattern => pattern.test(text)));
}
