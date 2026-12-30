import { isPublicMediaText, MEDIA_PRIVACY_MESSAGE } from "../../shared/publicMediaText.js";

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
]);
const VIDEO_TYPES = new Set(["video/mp4", "video/quicktime", "video/webm"]);
export const CATEGORY_VALUES = ["end-of-tenancy", "carpet", "sofa-upholstery", "property-services"];
export const BEFORE_AFTER_VALUES = ["before", "after", "during", "none"];
export const PLACEMENT_VALUES = [
  "main-home",
  "gallery-end-of-tenancy",
  "gallery-carpet",
  "gallery-sofa",
  "gallery-property-services",
  "carpet-page",
  "sofa-page",
  "end-of-tenancy-page",
];
const PLACEMENT_DEFAULTS = {
  "main-home": { category: "end-of-tenancy", service: "VVE Clean" },
  "gallery-end-of-tenancy": {
    category: "end-of-tenancy",
    service: "End of tenancy cleaning",
  },
  "gallery-carpet": { category: "carpet", service: "Carpet cleaning" },
  "gallery-property-services": { category: "property-services", service: "Property services" },
  "gallery-sofa": {
    category: "sofa-upholstery",
    service: "Sofa & upholstery cleaning",
  },
  "carpet-page": { category: "carpet", service: "Carpet cleaning" },
  "sofa-page": {
    category: "sofa-upholstery",
    service: "Sofa & upholstery cleaning",
  },
  "end-of-tenancy-page": {
    category: "end-of-tenancy",
    service: "End of tenancy cleaning",
  },
};
const MAX_TITLE = 120;
const MAX_TEXT = 300;
const MAX_PAIR_KEY = 64;
const MAX_SIZE_BYTES = 500 * 1024 * 1024;
// Cloudflare's Images binding input limit applies before transformation.
// This only limits new admissions; existing originals are never rewritten.
const MAX_PHOTO_BYTES = 20_000_000;
const EXTENSIONS = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/avif": ["avif"],
  "image/heic": ["heic"],
  "image/heif": ["heif"],
  "video/mp4": ["mp4", "m4v"],
  "video/quicktime": ["mov"],
  "video/webm": ["webm"],
};
export const validMediaUuid = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function text(value, max = MAX_TEXT) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function validateNewAsset(body) {
  const filename = text(body.filename, 180);
  const contentType = text(body.contentType, 100).toLowerCase();
  const size = Number(body.size);
  const mediaType = IMAGE_TYPES.has(contentType)
    ? "image"
    : VIDEO_TYPES.has(contentType)
      ? "video"
      : "";
  if (
    !filename ||
    /[\\/]/.test(filename) ||
    [...filename].some((char) => char.charCodeAt(0) < 32) ||
    !mediaType ||
    !EXTENSIONS[contentType]?.includes(
      filename.split(".").pop().toLowerCase(),
    ) ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > MAX_SIZE_BYTES ||
    (mediaType === "image" && size > MAX_PHOTO_BYTES)
  ) {
    return {
      ok: false,
      error:
        "Choose a supported photo up to 20 MB or video up to 500 MB, with its original file extension.",
    };
  }
  const metadata = normaliseMetadata(body);
  if (!isPublicMediaText(metadata.title) || !isPublicMediaText(metadata.altText))
    return { ok: false, error: MEDIA_PRIVACY_MESSAGE };
  return {
    ok: true,
    value: {
      filename,
      contentType,
      size,
      mediaType,
      ...metadata,
    },
  };
}

export function normaliseMetadata(body) {
  const categoryPlacement = {
    carpet: "gallery-carpet",
    "sofa-upholstery": "gallery-sofa",
    "end-of-tenancy": "gallery-end-of-tenancy",
    "property-services": "gallery-property-services",
  };
  const chosenCategory = CATEGORY_VALUES.includes(body.category) ? body.category : "end-of-tenancy";
  const placement = PLACEMENT_VALUES.includes(body.placement)
    ? body.placement
    : categoryPlacement[chosenCategory];
  const defaults = PLACEMENT_DEFAULTS[placement];
  const category = CATEGORY_VALUES.includes(body.category)
    ? body.category
    : defaults.category;
  const beforeAfter = BEFORE_AFTER_VALUES.includes(body.beforeAfter)
    ? body.beforeAfter
    : "none";
  return {
    title: text(body.title, MAX_TITLE),
    altText: text(body.altText, MAX_TEXT),
    service: text(body.service, 100) || (category === defaults.category
      ? defaults.service
      : PLACEMENT_DEFAULTS[categoryPlacement[category]].service),
    category,
    placement,
    beforeAfter,
    pairKey: text(body.pairKey, MAX_PAIR_KEY)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, ""),
    locationLabel: text(body.locationLabel, 100),
    websiteVisible: false,
    googleEnabled: body.googleEnabled === true,
    socialEnabled: body.socialEnabled === true,
    // Uploading creates an unassigned library asset. Position assignment is a
    // separate, explicit action through the Gallery or Website tab.
    requestedSlotKey: null,
  };
}

export function toMediaSummary(row, usages = []) {
  return {
    id: row.id,
    mediaType: row.media_type,
    status: row.status,
    title: row.title,
    altText: row.alt_text,
    service: row.service,
    category: row.category,
    placement: row.placement,
    beforeAfter: row.before_after,
    pairKey: row.pair_key,
    locationLabel: row.location_label,
    websiteVisible: row.website_visible,
    googleEnabled: row.google_enabled,
    socialEnabled: row.social_enabled,
    requestedSlotKey: row.requested_slot_key,
    activeSlotKey: row.requested_slot_key || null,
    usages,
    imageUrl:
      row.media_type === "image" && row.delivery_url
        ? row.delivery_url.replace("{width}", "768")
        : null,
    muxPlaybackId: row.mux_playback_id || null,
    processingError: row.processing_error || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    filename: row.original_filename,
    size: row.original_size_bytes,
    contentType: row.original_content_type,
  };
}
