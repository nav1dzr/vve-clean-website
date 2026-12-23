import type { GalleryItem } from "../../../src/data/galleryMedia";
import { WEBSITE_MEDIA_POSITIONS, findWebsiteMediaPosition, type WebsiteMediaPosition } from "../../shared/mediaWebsitePositions.js";
import type { GallerySlot, MediaAsset, MediaLibrary, WebsiteSlot } from "../types/media";
import { isCurrentMediaUsage } from "./mediaStatus";
import { publicationArea } from "./areaPublication";
import { comparisonCaption, isPublicMediaText } from "../../shared/publicMediaText.js";

// The CRM build permits an alternative website origin only in a preview.
export const WEBSITE_ORIGIN = import.meta.env.VITE_MEDIA_PREVIEW_WEBSITE_ORIGIN || "https://www.vveclean.co.uk";
export const INVENTORY_PAGES = ["Homepage", ...new Set(WEBSITE_MEDIA_POSITIONS.flatMap(position => position.pages.map(page => page.label)).filter(label => label !== "Homepage"))];
export type InventoryPosition = {
  id: string;
  page: string;
  section: string;
  href: string;
  media: GalleryItem | null;
  kind: "photo" | "video" | "before_after";
  source: "built-in" | "crm" | "empty";
  note?: string;
  fallback?: GalleryItem;
  gallerySlot?: GallerySlot;
  websiteSlot?: WebsiteSlot;
  /** The optional slot is the separate, shared source of a page-specific position. */
  shared?: { pages: string[]; slot?: GallerySlot };
};

const SERVICES = [
  { category: "carpet", label: "Carpet cleaning", path: "/carpet-cleaning-london", main: "carpet-main-results", gallery: "gallery-carpet", anchor: "results" },
  { category: "sofa-upholstery", label: "Sofa & upholstery", path: "/sofa-cleaning-london", main: "sofa-main-results", gallery: "gallery-sofa", anchor: "results" },
  { category: "end-of-tenancy", label: "End of tenancy", path: "/end-of-tenancy-cleaning-london", main: "end-of-tenancy-main-results", gallery: "gallery-end-of-tenancy", anchor: "results" },
];

const photo = (id: string, src: string, alt: string, label = alt): GalleryItem => ({ type: "photo", id, src, alt, label });

/** Same validity rules as public referenceToItem: half-pairs and unfinished media are not photos. */
export function inventorySlotMedia(slot: GallerySlot | WebsiteSlot, assets: Map<string, MediaAsset>): GalleryItem | null {
  const find = (role: string) => {
    const value = assets.get(slot.assignments.find(assignment => assignment.role === role)?.assetId ?? "");
    return value?.status === "ready" && isPublicMediaText(value.title) && isPublicMediaText(value.altText)
      ? value : undefined;
  };
  if ("kind" in slot && slot.kind === "before_after") {
    const before = find("before");
    const after = find("after");
    if (!before?.imageUrl || !after?.imageUrl || before.mediaType !== "image" || after.mediaType !== "image") return null;
    const label = comparisonCaption(before, after);
    return { type: "before-after", id: slot.id, label, before: before.imageUrl, after: after.imageUrl,
      beforeAlt: before.altText || `${label} before cleaning`, afterAlt: after.altText || `${label} after cleaning` };
  }
  const asset = find("primary");
  if (asset?.mediaType === "image" && asset.imageUrl) return photo(slot.id, asset.imageUrl, asset.altText || asset.title, asset.title);
  if (asset?.mediaType === "video" && asset.muxPlaybackId) return { type: "video", id: slot.id, label: asset.title, src: `https://stream.mux.com/${asset.muxPlaybackId}.m3u8`, playerUrl: `https://player.mux.com/${asset.muxPlaybackId}`, poster: `https://image.mux.com/${asset.muxPlaybackId}/thumbnail.jpg?time=1&width=480`, description: asset.altText };
  return null;
}

/** Use reference order, not the library filter or the file's upload date. */
function slotsOnPage(library: MediaLibrary, pageKey: string, includeEmpty = false): GallerySlot[] {
  const references = library.references.filter(reference => reference.pageKey === pageKey && reference.gallerySlotId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key));
  if (references.length) return references.flatMap(reference => {
    const slot = library.gallerySlots.find(candidate => candidate.id === reference.gallerySlotId);
    return slot && (includeEmpty || slot.assignments.length) ? [slot] : [];
  });
  // Older API snapshots include usages on each slot but no separate references.
  return library.gallerySlots.filter(slot => (includeEmpty || slot.assignments.length) && slot.usages.some(usage => usage.pageKey === pageKey))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
}


export function serviceOpeningPhoto(library: MediaLibrary, assets: Map<string, MediaAsset>, category: string) {
  const service = SERVICES.find(entry => entry.category === category);
  if (!service) return null;
  const slot = slotsOnPage(library, service.main)[0] ?? slotsOnPage(library, service.gallery)[0];
  const media = slot && inventorySlotMedia(slot, assets);
  if (media?.type === "before-after") return photo(media.id, media.after, media.afterAlt, media.label);
  return media?.type === "photo" ? media : null;
}

function positionSlots(entry: WebsiteMediaPosition, library: MediaLibrary) {
  const websiteSlot = entry.targetType === "website" ? library.websiteSlots.find(slot => slot.usages.some(usage => usage.pageKey === entry.key)) : undefined;
  const gallerySlot = entry.targetType === "gallery" ? library.gallerySlots.find(slot => slot.code === entry.slotKey && slot.usages.some(usage => usage.pageKey === entry.key)) : undefined;
  return { websiteSlot, gallerySlot };
}

export function positionAssignment(key: string, library: MediaLibrary, assets: Map<string, MediaAsset>) {
  const entry = findWebsiteMediaPosition(key);
  if (!entry) return null;
  const { websiteSlot, gallerySlot } = positionSlots(entry, library);
  const slot = websiteSlot ?? gallerySlot;
  const media = slot && inventorySlotMedia(slot, assets);
  return media?.type === (entry.kind === "before_after" ? "before-after" : entry.kind) ? media : null;
}

export function inheritedPositionMedia(entry: WebsiteMediaPosition, library: MediaLibrary, assets: Map<string, MediaAsset>) {
  const shared = entry.fallbackKey ? positionAssignment(entry.fallbackKey, library, assets) : null;
  return shared ?? (entry.fallbackService ? serviceOpeningPhoto(library, assets, entry.fallbackService) : null);
}

// Only explicit placement links count. Reusing a file, title or thumbnail
// elsewhere is not permission to overwrite an unrelated position.
export function linkedDestinations(entry: WebsiteMediaPosition, library: MediaLibrary, assets: Map<string, MediaAsset>) {
  return entry.pages.filter(page =>
    !(page.overriddenBy && positionAssignment(page.overriddenBy, library, assets))
    && !(page.section.endsWith(" · Tagged job") && positionAssignment(entry.key, library, assets)));
}

function sharedPlacement(entry: WebsiteMediaPosition, local: GallerySlot | undefined, library: MediaLibrary, assets: Map<string, MediaAsset>): InventoryPosition["shared"] {
  // Videos can be shared across the gallery, a service and several local
  // pages even though they are website slots rather than gallery pairs.
  const source = entry.fallbackKey && local ? findWebsiteMediaPosition(entry.fallbackKey) : entry;
  if (!source || (local && source.kind !== local.kind)) return;
  const linked = linkedDestinations(source, library, assets);
  const pages = [...new Set(linked.map(page => page.label === "Local area pages" ? page.section.split(" · ")[0] : page.label))];
  if (pages.length < 2) return;
  if (source === entry) return { pages };
  if (!local || local.assignments.length || !linked.some(page => page.overriddenBy === entry.key)) return;
  const { gallerySlot: slot } = positionSlots(source, library);
  if (slot && slot.id !== local.id && slot.kind === local.kind && slot.topicKey === local.topicKey) return { pages, slot };
}

export function buildWebsiteMediaInventory(library: MediaLibrary, assets: Map<string, MediaAsset>): InventoryPosition[] {
  const positions: InventoryPosition[] = [];
  for (const entry of WEBSITE_MEDIA_POSITIONS) {
    const { websiteSlot, gallerySlot } = positionSlots(entry, library);
    const current = positionAssignment(entry.key, library, assets);
    const inherited = inheritedPositionMedia(entry, library, assets);
    const underlying = inherited ?? entry.defaultMedia;
    const media = current ?? underlying;
    const shared = websiteSlot || gallerySlot ? sharedPlacement(entry, gallerySlot, library, assets) : undefined;
    for (const page of entry.pages) {
      // A replacement has no verified location from the original job.
      if (current && page.label === "Local area pages" && page.section.endsWith(" · Tagged job")) continue;
      // The page-specific card shows the effective photo and controls an override.
      // Shared gallery positions remain editable from their own page in the inventory.
      if (page.overriddenBy) continue;
      const note = shared?.slot ? "A page-only choice stays independent when the shared pair changes."
        : inherited && !current ? "This page uses a shared selection. Choose a replacement here to change this position only."
        : current && entry.fallbackKey && gallerySlot ? "This pair is specific to this page. Remove the choice to use the shared comparison again."
        : page.label === "Local area pages" && entry.kind === "video" ? "This area page shows a selection of cleaning videos from across London."
        : shared ? "The shared selection changes only the linked pages shown above." : undefined;
      positions.push({
        id: [entry.key, page.path, page.section].join("|"), page: page.label, section: page.section, href: page.path, kind: entry.kind,
        media, source: current || inherited ? "crm" : media ? "built-in" : "empty",
        fallback: current ? underlying ?? undefined : inherited ? entry.defaultMedia ?? undefined : undefined,
        websiteSlot, gallerySlot, note, shared,
      });
    }
  }
  for (const service of SERVICES) {
    const routes = [[service.main, service.label, `${service.path}#${service.anchor}`], [service.gallery, "Gallery", `/gallery?category=${service.category}#gallery-collection`]];
    if (service.category === "carpet") routes.push(["carpet-process-results", "How we clean carpets", "/how-we-clean-carpets#results"]);
    for (const [pageKey, page, href] of routes) {
      for (const slot of slotsOnPage(library, pageKey)) {
        const media = inventorySlotMedia(slot, assets);
        if (!media) continue;
        const area = publicationArea(slot.usages, slot.assignments, assets);
        const pages = [...new Set(slot.usages.filter(isCurrentMediaUsage).map(usage => usage.pageLabel))];
        if (area) pages.push(area.name);
        const info = { media, kind: slot.kind, source: "crm" as const, gallerySlot: slot, shared: pages.length > 1 ? { pages } : undefined };
        positions.push({ id: `${pageKey}-${slot.id}`, page, href, section: `${service.label} · ${slot.label}`, ...info });
        if (area && pageKey === service.gallery) positions.push({
          id: `area-${pageKey}-${slot.id}`, page: "Local area pages", section: `${area.name} · ${slot.label}`, href: area.path, ...info,
        });
      }
    }
  }
  // Follow the order that a customer sees on the homepage.
  const homeSections = ["/#cleaning-photos", "/#work", "/#extraction-tank", "/#services", "/#gallery", "/#equipment", "/#commercial"];
  const home = positions.filter(position => position.page === "Homepage")
    .sort((a, b) => homeSections.indexOf(a.href) - homeSections.indexOf(b.href));
  return [...home, ...positions.filter(position => position.page !== "Homepage")];
}
