import { useEffect, useState } from 'react';
import type { GalleryItem } from '../data/galleryMedia';
import { AREAS } from '../data/areas';
import { referenceToItem, type PublishedReference } from './managedGalleryMedia';
import { mediaSupabase } from './mediaSupabase';
import { isPublicAreaItem } from './localEvidence';

const approvedGalleries = new Set(['gallery-carpet', 'gallery-sofa', 'gallery-end-of-tenancy', 'gallery-property-services']);

function hasCompleteAssignment(rows: PublishedReference[]) {
  const first = rows[0];
  if (first.slot_kind === 'before_after') {
    return rows.length === 2 && rows.every(row => row.page_key === first.page_key
      && row.slot_code === first.slot_code && row.slot_kind === first.slot_kind && row.media_type === 'image')
      && first.delivery_url !== rows[1].delivery_url;
  }
  return rows.length === 1 && first.media_role === 'primary' && (
    (first.slot_kind === 'photo' && first.media_type === 'image')
    || (first.slot_kind === 'video' && first.media_type === 'video')
  );
}

// The RPC returns only public gallery references explicitly approved for this
// neighbourhood. Never infer a location from captions, filenames or postcodes.
export function areaGalleryItems(references: PublishedReference[]): GalleryItem[] {
  const grouped = new Map<string, PublishedReference[]>();
  for (const row of references) {
    if (row.source_type !== 'gallery' || !approvedGalleries.has(row.page_key) || !row.reference_key) continue;
    const group = grouped.get(row.reference_key) ?? [];
    group.push(row);
    grouped.set(row.reference_key, group);
  }
  const seen = new Set<string>();
  const items: GalleryItem[] = [];
  for (const group of grouped.values()) {
    if (!hasCompleteAssignment(group)) continue;
    const item = referenceToItem(group);
    if (!item || !isPublicAreaItem(item)) continue;
    const key = item.type === 'before-after' ? item.before + '|' + item.after : item.src;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return items;
}

export function useAreaGallery(areaName: string) {
  const slug = AREAS.find(area => area.name === areaName && area.coverageConfirmed !== false)?.slug;
  const [result, setResult] = useState<{ slug: string; jobs: GalleryItem[] }>();
  useEffect(() => {
    const client = mediaSupabase;
    if (!slug || !client) return;
    let version = 0;
    const refresh = async () => {
      const request = ++version;
      let jobs: GalleryItem[] = [];
      try {
        const { data, error } = await client.rpc('public_area_media_references', { area_slug: slug });
        if (!error && Array.isArray(data)) jobs = areaGalleryItems(data);
      } catch {
        // On failure clear stale remote content. Verified static proof remains.
      }
      if (request === version) setResult({ slug, jobs });
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      ++version;
      window.removeEventListener('focus', refresh);
    };
  }, [slug]);
  // Never flash the previous neighbourhood's photos during route changes.
  return result && result.slug === slug ? result.jobs : [];
}
