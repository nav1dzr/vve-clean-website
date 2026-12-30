import { useEffect, useMemo, useState } from "react";
import type { GalleryCategory, GalleryItem } from "../data/galleryMedia";
import {
  managedImageSizes,
  mediaImageSrcSet,
  mediaImageUrl,
} from "./responsiveMediaImage";
import { mediaSupabase } from "./mediaSupabase";
import { comparisonCaption, isPublicMediaText } from "../../admin/shared/publicMediaText.js";

export type PublishedReference = {
  reference_key: string;
  page_key: string;
  page_label: string;
  component_label: string;
  sort_order: number;
  source_type: "gallery" | "website";
  topic_key: string | null;
  slot_code: string;
  slot_kind: "before_after" | "video" | "photo" | "website";
  media_role: "before" | "after" | "primary";
  media_type: "image" | "video";
  title: string;
  alt_text: string;
  delivery_url: string | null;
  mux_playback_id: string | null;
};

const empty = (): Record<GalleryCategory, GalleryItem[]> => ({
  "end-of-tenancy": [],
  carpet: [],
  "sofa-upholstery": [],
});
let pending: Promise<PublishedReference[] | null> | null = null;
function fetchReferences() {
  if (!mediaSupabase) return Promise.resolve(null);
  if (pending) return pending;
  pending = (async () => {
    try {
      const { data, error } = await mediaSupabase.rpc(
        "public_media_references",
      );
      return !error && Array.isArray(data)
        ? (data as PublishedReference[])
        : null;
    } catch {
      return null;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

// Public pages only read resolved, published media references. This response
// deliberately contains no R2 key, original filename, upload metadata, or
// private library asset. A Gallery position can therefore be reused by any
// number of page references without duplicating its file.
export function usePublishedReferences() {
  const [references, setReferences] = useState<PublishedReference[]>([]);
  useEffect(() => {
    let live = true;
    if (!mediaSupabase)
      return () => {
        live = false;
      };
    const refresh = async () => {
      const data = await fetchReferences();
      if (live && data) setReferences(data);
    };
    void refresh();
    const onFocus = () => {
      void refresh();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      live = false;
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  return references;
}

export function referenceToItem(
  rows: PublishedReference[],
): GalleryItem | null {
  const first = rows[0];
  // Validate the entire assignment, including the title that won't be used
  // as a comparison caption. Older RPCs can still return unsafe records.
  if (!first || !rows.every(row =>
    [row.title, row.alt_text, row.component_label, row.page_label].every(isPublicMediaText)
  )) return null;
  if (first.slot_kind === "before_after") {
    const before = rows.find((row) => row.media_role === "before");
    const after = rows.find((row) => row.media_role === "after");
    if (rows.length !== 2 || !before?.delivery_url || !after?.delivery_url) return null;
    const label = comparisonCaption(before, after);
    return {
      type: "before-after",
      id: `managed-${first.reference_key}`,
      label,
      before: mediaImageUrl(before.delivery_url, 1200),
      after: mediaImageUrl(after.delivery_url, 1200),
      beforeAlt: before.alt_text || `${label} before cleaning`,
      afterAlt: after.alt_text || `${label} after cleaning`,
    };
  }
  if (rows.length !== 1 || first.media_role !== "primary") return null;
  const row = first;
  const label = row.title || row.component_label || row.slot_code;
  if (row.media_type === "image" && row.delivery_url)
    return {
      type: "photo",
      id: `managed-${row.reference_key}`,
      label,
      alt: row.alt_text || label,
      src: mediaImageUrl(row.delivery_url, 1200),
      srcSet: mediaImageSrcSet(row.delivery_url),
      sizes: managedImageSizes,
      fullSrc: mediaImageUrl(row.delivery_url, 2400),
    };
  if (row.media_type === "video" && row.mux_playback_id)
    return {
      type: "video",
      id: `managed-${row.reference_key}`,
      label,
      src: `https://stream.mux.com/${row.mux_playback_id}.m3u8`,
      poster: `https://image.mux.com/${row.mux_playback_id}/thumbnail.jpg?time=1&width=960&fit_mode=preserve`,
      playerUrl: `https://player.mux.com/${row.mux_playback_id}`,
      description: row.alt_text || label,
    };
  return null;
}

function referenceGroups(references: PublishedReference[], pageKey: string) {
  const groups = new Map<string, PublishedReference[]>();
  for (const reference of references.filter(
    (item) => item.page_key === pageKey,
  ).sort((a, b) => a.sort_order - b.sort_order || a.reference_key.localeCompare(b.reference_key))) {
    groups.set(reference.reference_key, [
      ...(groups.get(reference.reference_key) || []),
      reference,
    ]);
  }
  return [...groups.values()];
}

function toItems(references: PublishedReference[], pageKey: string) {
  return referenceGroups(references, pageKey)
    .map(referenceToItem)
    .filter((item): item is GalleryItem => item !== null);
}

/** Named public placements, reusing existing published references only. */
export const SERVICE_HERO_PLACEMENTS: Record<GalleryCategory, { results: string; gallery: string }> = {
  carpet: { results: 'carpet-main-results', gallery: 'gallery-carpet' },
  'sofa-upholstery': { results: 'sofa-main-results', gallery: 'gallery-sofa' },
  'end-of-tenancy': { results: 'end-of-tenancy-main-results', gallery: 'gallery-end-of-tenancy' },
};

export function selectServiceHeroMedia(references: PublishedReference[], service: GalleryCategory) {
  const placement = SERVICE_HERO_PLACEMENTS[service];
  const first = referenceGroups(references, placement.results)[0]
    ?? referenceGroups(references, placement.gallery)[0];
  // Select the assigned position before validating it. An incomplete pair or
  // video must not silently promote a different job into the first position.
  return first ? referenceToItem(first) : null;
}

export function useManagedServiceHeroMedia(service: GalleryCategory) {
  const references = usePublishedReferences();
  return useMemo(() => selectServiceHeroMedia(references, service), [references, service]);
}

export function useManagedPageMedia(pageKey: string) {
  const references = usePublishedReferences();
  return useMemo(() => toItems(references, pageKey), [references, pageKey]);
}

export function useManagedWebsiteMedia(slotKey: string) {
  const items = useManagedPageMedia(slotKey);
  return items[0] || null;
}

export function useManagedGalleryMedia() {
  const references = usePublishedReferences();
  return useMemo(() => {
    const grouped = empty();
    grouped.carpet = toItems(references, "gallery-carpet");
    grouped["sofa-upholstery"] = toItems(references, "gallery-sofa");
    grouped["end-of-tenancy"] = toItems(references, "gallery-end-of-tenancy");
    return grouped;
  }, [references]);
}
