// Mirrors the server rules in api/_lib/mediaFields.js so the owner is told
// which file is the problem, and why, before any upload record is created.
// The server remains the authority; this only avoids a vague rejection.
const TYPES: Record<string, { kind: "photo" | "video"; extensions: string[] }> = {
  "image/jpeg": { kind: "photo", extensions: ["jpg", "jpeg"] },
  "image/png": { kind: "photo", extensions: ["png"] },
  "image/webp": { kind: "photo", extensions: ["webp"] },
  "image/avif": { kind: "photo", extensions: ["avif"] },
  "image/heic": { kind: "photo", extensions: ["heic"] },
  "image/heif": { kind: "photo", extensions: ["heif"] },
  "video/mp4": { kind: "video", extensions: ["mp4", "m4v"] },
  "video/quicktime": { kind: "video", extensions: ["mov"] },
  "video/webm": { kind: "video", extensions: ["webm"] },
};

// Cloudflare Images accepts a maximum 20 MB source; use decimal bytes so the
// browser cannot accept a file that the image-processing provider will reject.
export const MAX_PHOTO_BYTES = 20_000_000;
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
// Include extensions as well as MIME names: phone/file-provider pickers may
// know a HEIC or MOV extension without reporting its MIME type.
export const MEDIA_ACCEPT = [
  ...Object.keys(TYPES),
  ...new Set(Object.values(TYPES).flatMap(({ extensions }) => extensions.map((extension) => `.${extension}`))),
].join(",");

export type MediaFileCheck =
  | { ok: true; kind: "photo" | "video"; contentType: string }
  | { ok: false; reason: string };

const extensionOf = (name: string) =>
  name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";

/** An absent or generic binary type carries no format information. */
export function mediaContentType(file: Pick<File, "name" | "type">) {
  const reported = file.type.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(TYPES, reported)) return reported;
  if (reported && reported !== "application/octet-stream") return "";
  const extension = extensionOf(file.name);
  return (
    Object.keys(TYPES).find((type) =>
      TYPES[type].extensions.includes(extension),
    ) || ""
  );
}

export function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

export function checkMediaFile(
  file: Pick<File, "name" | "type" | "size">,
): MediaFileCheck {
  const contentType = mediaContentType(file);
  if (!contentType)
    return {
      ok: false,
      reason:
        "This file type is not supported. Use a JPEG, PNG, WebP, AVIF, HEIC or HEIF photo, or an MP4, M4V, MOV or WebM video.",
    };
  const rule = TYPES[contentType];
  if (!rule.extensions.includes(extensionOf(file.name)))
    return {
      ok: false,
      reason: `The file name must end in .${rule.extensions.join(" or .")} to match its type. Export a copy in that format.`,
    };
  if (/[\\/]/.test(file.name) || [...file.name].some(char => char.charCodeAt(0) < 32))
    return { ok: false, reason: "Rename this file without slashes or control characters." };
  if (file.name.length > 180)
    return { ok: false, reason: "The file name is too long. Rename it to 180 characters or fewer." };
  if (!Number.isSafeInteger(file.size))
    return { ok: false, reason: "The file size is unavailable. Save a local copy and choose it again." };
  if (file.size < 1)
    return { ok: false, reason: "This file is empty. Export it again from your phone or computer." };
  const limit = rule.kind === "photo" ? MAX_PHOTO_BYTES : MAX_VIDEO_BYTES;
  if (file.size > limit)
    return {
      ok: false,
      reason: rule.kind === "photo"
        ? "This photo is too large. The limit is 20 MB. Export a smaller copy."
        : `This video is too large. The limit is ${formatFileSize(limit)}. Export a smaller copy.`,
    };
  return { ok: true, kind: rule.kind, contentType };
}
