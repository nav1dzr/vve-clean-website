import type { MediaAsset, MediaAssignment, MediaUsage } from "../types/media";
import { isPublicMediaText } from "../../shared/publicMediaText.js";

// Only an explicit choice can opt a published gallery job into an area page.
// Never show or infer a neighbourhood from a legacy location note.
export const PUBLICATION_AREAS = [
  'Angel', 'Bethnal Green', 'Bow', 'Camden', 'Canary Wharf', 'Dalston', 'Finsbury Park',
  'Hackney', 'Islington', 'Shoreditch', 'Stoke Newington', 'Stratford', 'Tottenham', 'Walthamstow',
].map(name => {
  const slug = name.toLowerCase().replace(/ /g, '-');
  return { name, tag: 'vve-area/' + slug, path: '/cleaning-' + slug + '#wba-proof' };
});

const areaGalleries = new Set(['gallery-carpet', 'gallery-sofa', 'gallery-end-of-tenancy', 'gallery-property-services']);

/** Mirror the public area feed when listing a current or proposed selection. */
export function publicationArea(usages: MediaUsage[], assignments: MediaAssignment[], assets: Map<string, MediaAsset>) {
  if (!usages.some(usage => areaGalleries.has(usage.pageKey))) return;
  const roles = assignments.map(item => item.role).sort().join(',');
  if (roles !== 'primary' && roles !== 'after,before') return;
  const area = PUBLICATION_AREAS.find(choice => choice.tag === assets.get(assignments[0].assetId)?.locationLabel);
  if (area && assignments.every(({ assetId }) => {
    const asset = assets.get(assetId);
    return asset?.status === 'ready' && asset.locationLabel === area.tag
      && isPublicMediaText(asset.title) && isPublicMediaText(asset.altText)
      && (asset.mediaType === 'image' ? asset.imageUrl : roles === 'primary' && asset.muxPlaybackId);
  })) return area;
}
