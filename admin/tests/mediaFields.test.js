import { describe, expect, it } from "vitest";
import { isPublicMediaText } from "../shared/publicMediaText.js";
import {
  normaliseMetadata,
  validateNewAsset,
  toMediaSummary,
} from "../api/_lib/mediaFields.js";

describe("media upload fields", () => {
  it.each([
    "Example @ example.test", "example＠example.test", "https://example.test/contact",
    "Flat #2", "Apt. 12B", "1a, Example Road", "7 St James’s Mews", "SW1A 1AA", "EC1A1BB",
    "020.7946.0123", "07700-900-123", "+44 (0)20 7946 0123", "Customer: Example", "Door code: 1234",
  ])("blocks contact or identifying text in both public upload fields (%s)", text => {
    for (const field of ["title", "altText"]) {
      expect(validateNewAsset({ filename: "photo.jpg", contentType: "image/jpeg", size: 100, [field]: text }))
        .toMatchObject({ ok: false, error: expect.stringContaining("contact details") });
    }
  });
  it.each(["Three seats", "3 bedroom house, N1", "2 bedroom flat", "Carpet in Angel, N1", "Sofa & upholstery cleaning"])(
    "allows ordinary captions and district-only wording (%s)", text => expect(isPublicMediaText(text)).toBe(true)
  );
  it.each([
    ["carpet", "Carpet cleaning", "gallery-carpet"],
    ["sofa-upholstery", "Sofa & upholstery cleaning", "gallery-sofa"],
    ["end-of-tenancy", "End of tenancy cleaning", "gallery-end-of-tenancy"],
    ["property-services", "Property services", "gallery-property-services"],
  ])("derives %s upload service and placement from the chosen category", (category, service, placement) => {
    const result = validateNewAsset({ filename: "photo.jpg", contentType: "image/jpeg", size: 100, category });
    expect(result.value).toMatchObject({ category, service, placement });
  });

  it("accepts browser-safe iPhone photo details and keeps a new upload unassigned", () => {
    const result = validateNewAsset({
      filename: "Living room.jpg",
      contentType: "image/jpeg",
      size: 1234,
      category: "carpet",
      beforeAfter: "after",
      pairKey: "Job August 2026!",
      websiteVisible: true,
      placement: "gallery-carpet",
      slotKey: "gallery-carpet-01",
      altText: "Clean carpet after extraction",
    });
    expect(result.ok).toBe(true);
    expect(result.value.mediaType).toBe("image");
    expect(result.value.pairKey).toBe("job-august-2026");
    expect(result.value.requestedSlotKey).toBe(null);
  });

  it("does not accept an untrusted content type or arbitrary slot key", () => {
    expect(
      validateNewAsset({
        filename: "script.svg",
        contentType: "image/svg+xml",
        size: 100,
      }).ok,
    ).toBe(false);
    expect(normaliseMetadata({ slotKey: "gallery-99" }).requestedSlotKey).toBe(
      null,
    );
    expect(normaliseMetadata({ category: "__proto__" })).toMatchObject({ category: "end-of-tenancy", placement: "gallery-end-of-tenancy" });
  });
});

describe("media integrity limits", () => {
  it('matches the 20 MB image-processing admission limit without changing the video limit', () => {
    const photo = { filename: 'photo.jpg', contentType: 'image/jpeg' };
    expect(validateNewAsset({ ...photo, size: 20_000_000 }).ok).toBe(true);
    const oversized = validateNewAsset({ ...photo, size: 20_000_001 });
    expect(oversized.ok).toBe(false);
    expect(oversized.error).toContain('20 MB');
    expect(validateNewAsset({ filename: 'video.mp4', contentType: 'video/mp4', size: 500 * 1024 * 1024 }).ok).toBe(true);
  });
  it("rejects file extension/type mismatch, traversal and oversized originals", () => {
    for (const row of [
      { filename: "photo.svg", contentType: "image/jpeg", size: 100 },
      { filename: "../photo.jpg", contentType: "image/jpeg", size: 100 },
      {
        filename: "photo.jpg",
        contentType: "image/jpeg",
        size: 41 * 1024 * 1024,
      },
      {
        filename: "video.mov",
        contentType: "video/quicktime",
        size: 501 * 1024 * 1024,
      },
    ])
      expect(validateNewAsset(row).ok).toBe(false);
  });
  it("keeps publication unavailable to upload metadata", () => {
    expect(
      validateNewAsset({
        filename: "photo.jpg",
        contentType: "image/jpeg",
        size: 100,
        websiteVisible: true,
      }).value.websiteVisible,
    ).toBe(false);
  });
  it("uses a supported thumbnail width without returning original storage paths", () => {
    const summary = toMediaSummary({
      media_type: "image",
      delivery_url: "https://media.example/image/{width}/id.jpg",
      r2_key: "private",
      original_filename: "photo.jpg",
    });
    expect(summary.imageUrl).toContain("/768/");
    expect(summary).not.toHaveProperty("r2_key");
  });
});
