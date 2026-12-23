import { useEffect, useState } from 'react';
import type { GalleryItem } from '../data/galleryMedia';
import { AREAS } from '../data/areas';
import { referenceToItem, type PublishedReference } from './managedGalleryMedia';
import { mediaSupabase } from './mediaSupabase';

// The RPC returns only public gallery references explicitly approved for this
// neighbourhood. Never infer a location from captions, filenames or postcodes.
export function areaGalleryItems(references: PublishedReference[]): GalleryItem[] {
  const grouped = new Map<string, PublishedReference[]>();
  for (const row of references) {
    if (row.source_type !== 'gallery' || !row.page_key.startsWith('gallery-')) continue;
    const group = grouped.get(row.reference_key) ?? [];
    group.push(row);
    grouped.set(row.reference_key, group);
  }
  const seen = new Set<string>();
  const items: GalleryItem[] = [];
  for (const group of grouped.values()) {
    const item = referenceToItem(group);
    if (!item) continue;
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
