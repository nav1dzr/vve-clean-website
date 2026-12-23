// Shared by the CRM, its API and the website. Keep the SQL publication
// constraint and public projection in sync with these common privacy checks.
// Reviewers must still check for people's names and identifying details.
const privateText = [
  /@|https?:\/\/|\b(?:www\.|mailto:|tel:|wa\.me\/)/i,
  /\d(?:[\s().+/\-–—]*\d){7}/,
  /\b(?:gir|[a-z]{1,2}\d[\da-z]?)[\s-]*\d[a-z]{2}\b/i,
  /\b(?:flat|apartment|apt|unit|suite|house number)\.?\s*(?:no\.?\s*)?#?\s*\d+[a-z]?\b/i,
  /\b\d+[a-z]?[\s,]+(?!bed(?:room)?s?\b)(?:[^\s,\d]+[\s,]+){1,5}(?:road|rd|street|st|lane|ln|avenue|ave|close|drive|dr|way|square|place|house|court|gardens|terrace|mews|crescent|grove|park|walk|row|hill|green|rise|parade|boulevard)\b/i,
  /\b(?:customer|client|tenant|owner|contact)(?:\s+name)?\s*[:=]|\b(?:address|door code|key safe|entry code)\s*[:=]|\b(?:mr|mrs|miss|ms)\.?\s+[a-z]/i,
];

export const MEDIA_PRIVACY_MESSAGE =
  "Remove names, addresses, full postcodes and contact details from the caption and description.";

export function isPublicMediaText(value) {
  if (typeof value !== "string") return false;
  const text = value.normalize("NFKC").replace(/[\u200b-\u200f\u2060\ufeff]/g, "");
  return !privateText.some(pattern => pattern.test(text));
}

// Position order and upload order can both differ from display order.
export function comparisonCaption(before, after) {
  return before.title.trim() || after.title.trim() || "Before and after";
}
