import type { MediaAsset, MediaUsage } from "../types/media";
import { isPublicMediaText, MEDIA_PRIVACY_MESSAGE } from "../../shared/publicMediaText.js";

export type MediaStatusTone = "live" | "ready" | "waiting" | "problem" | "muted";

export interface MediaStatusSummary {
  label: string;
  tone: MediaStatusTone;
  help: string;
}

// Both historical references point to the retired homepage carousel slot.
// Keep its assignment in history while counting only images a visitor can see.
export const isCurrentMediaUsage = (usage: MediaUsage) =>
  usage.pageKey !== "homepage-hero" && usage.pageKey !== "homepage-hero-image";

/** One plain-English answer to "is this on the website?" for a library item. */
export function mediaStatusSummary(
  asset: Pick<MediaAsset, "status" | "usages" | "mediaType" | "title" | "altText">,
): MediaStatusSummary {
  const noun = asset.mediaType === "video" ? "video" : "photo";
  if (asset.status === "ready" && (!isPublicMediaText(asset.title) || !isPublicMediaText(asset.altText)))
    return { label: "Needs attention", tone: "problem", help: MEDIA_PRIVACY_MESSAGE };
  if (asset.status === "ready" && asset.usages.some(isCurrentMediaUsage))
    return {
      label: "Live on website",
      tone: "live",
      help: `Visitors can see this ${noun} now.`,
    };
  if (asset.status === "ready")
    return asset.title && asset.altText
      ? {
          label: "Not on website",
          tone: "ready",
          help: "Ready to use. Choose a position to publish it.",
        }
      : {
          label: "Not on website",
          tone: "ready",
          help: "Add a caption and description before it can be published.",
        };
  if (asset.status === "processing")
    return {
      label: "Processing video",
      tone: "waiting",
      help: "Usually a few minutes. This page checks for updates; use Check processing if it is taking longer.",
    };
  if (asset.status === "uploading")
    return {
      label: "Upload not finished",
      tone: "problem",
      help: "Retry processing checks the stored file first. Use Retry file only if the original is missing.",
    };
  if (asset.status === "failed")
    return {
      label: "Needs attention",
      tone: "problem",
      help: "Retry processing checks the stored file first. Use Retry file only if the original is missing.",
    };
  return {
    label: "Archived",
    tone: "muted",
    help: "Hidden from your choices. Restore it to use it again.",
  };
}

export const MEDIA_FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "live", label: "Live on website" },
  { value: "unassigned", label: "Not on website" },
  { value: "ready", label: "Ready to use" },
  { value: "processing", label: "Processing" },
  { value: "failed", label: "Needs attention" },
  { value: "archived", label: "Archived" },
];

export function matchesMediaFilter(asset: MediaAsset, filter: string) {
  if (filter === "all") return true;
  if (filter === "live") return mediaStatusSummary(asset).tone === "live";
  if (filter === "unassigned") return !asset.usages.some(isCurrentMediaUsage) && asset.status !== "archived";
  if (filter === "failed") return mediaStatusSummary(asset).tone === "problem";
  return asset.status === filter;
}

export function formatMediaDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
