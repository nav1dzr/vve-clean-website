import type { CarpetVideo } from '../data/carpetMedia';
import { GALLERY_MEDIA, type GalleryItem } from '../data/galleryMedia';
import { matchesNamedArea } from './areaMatch';
import { isPublicMediaText } from '../../admin/shared/publicMediaText.js';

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

export function publicJobNotes(notes: string[] = []) {
  return notes.map(note => note.trim()).filter(note => note && isPublicMediaText(note));
}

export function isPublicAreaItem(item: GalleryItem): boolean {
  const captions = item.type === 'before-after'
    ? [item.beforeAlt, item.afterAlt, item.beforeLabel, item.afterLabel]
    : [item.type === 'photo' ? item.alt : item.description];
  return [item.label, ...captions].every(text => text === undefined || isPublicMediaText(text));
}
