import { describe, expect, it } from "vitest";
import {
  referenceToItem,
  selectServiceHeroMedia,
  type PublishedReference,
} from "./managedGalleryMedia";
import { areaGalleryItems } from "./useAreaGallery";
const row = (role: "before" | "after"): PublishedReference => ({
  reference_key: "carpet-one",
  page_key: "carpet-page",
  page_label: "Carpet",
  component_label: "First comparison",
  sort_order: 1,
  source_type: "gallery",
  topic_key: "carpet",
  slot_code: "BA01",
  slot_kind: "before_after",
  media_role: role,
  media_type: "image",
  title: "Carpet cleaning",
  alt_text: `${role} cleaning`,
  delivery_url: `https://media.example/image/{width}/${role}.jpg`,
  mux_playback_id: null,
});

describe('named service hero positions', () => {
  const photo = (key: string, order: number, pageKey = 'carpet-main-results'): PublishedReference => ({
    ...row('after'), reference_key: key, page_key: pageKey, sort_order: order,
    slot_kind: 'photo', media_role: 'primary', delivery_url: `https://media.example/${key}.jpg`,
  });

  it('uses stable published order, with a reference-key tie break, regardless of response order', () => {
    const item = selectServiceHeroMedia([photo('later', 2), photo('b', 1), photo('a', 1)], 'carpet');
    expect(item).toMatchObject({ type: 'photo', src: 'https://media.example/a.jpg' });
  });

  it('uses the first gallery assignment only when there is no service-results assignment', () => {
    const gallery = photo('gallery-first', 1, 'gallery-carpet');
    expect(selectServiceHeroMedia([gallery], 'carpet')).toMatchObject({ src: gallery.delivery_url });
    expect(selectServiceHeroMedia([gallery, photo('service-first', 9)], 'carpet')).toMatchObject({ src: 'https://media.example/service-first.jpg' });
  });

  it('does not promote another position or gallery photo when position one is an incomplete pair', () => {
    const incomplete = { ...row('before'), page_key: 'carpet-main-results' };
    expect(selectServiceHeroMedia([incomplete, photo('later', 2), photo('gallery', 1, 'gallery-carpet')], 'carpet')).toBeNull();
  });
});
describe("managed comparisons", () => {
  const before = { ...row("before"), title: "Hall carpet", page_key: "gallery-carpet" };
  const after = { ...row("after"), title: "Finished hall", page_key: "gallery-carpet" };
  it("uses the before caption in both public feeds regardless of response order", () => {
    for (const rows of [[before, after], [after, before]]) {
      const expected = { label: before.title, beforeAlt: before.alt_text, afterAlt: after.alt_text };
      expect(referenceToItem(rows)).toMatchObject(expected);
      expect(areaGalleryItems(rows)).toMatchObject([expected]);
      expect(selectServiceHeroMedia(rows, "carpet")).toMatchObject(expected);
    }
    expect(referenceToItem([after, { ...before, title: " " }])?.label).toBe(after.title);
  });
  it.each(["title", "alt_text", "component_label", "page_label"])("withholds both sides for private %s on either photo", key => {
    for (const index of [0, 1]) {
      const rows = [after, before].map((item, i) => i === index ? { ...item, [key]: "client@example.test" } : item);
      expect(referenceToItem(rows)).toBeNull();
      expect(areaGalleryItems(rows)).toEqual([]);
      expect(selectServiceHeroMedia(rows, "carpet")).toBeNull();
    }
  });
  it.each(["title", "alt_text"])("screens legacy photo and video %s on gallery, area and website placements", key => {
    const photo = { ...before, slot_kind: "photo", media_role: "primary" } as const;
    const video = { ...photo, slot_kind: "video", media_type: "video", delivery_url: null, mux_playback_id: "clip" } as const;
    for (const single of [photo, video]) {
      const legacy = { ...single, [key]: "Job at 12 Example Street" };
      expect(referenceToItem([legacy])).toBeNull();
      expect(areaGalleryItems([legacy])).toEqual([]);
      expect(referenceToItem([{ ...legacy, source_type: "website", slot_kind: "website" }])).toBeNull();
      expect(referenceToItem([single])).toMatchObject({ type: single.slot_kind });
    }
  });
  it("never renders a half-pair", () => {
    expect(referenceToItem([row("before")])).toBeNull();
  });
  it("preserves both photos and their descriptions as one item", () => {
    const item = referenceToItem([row("after"), row("before")]);
    expect(item?.type).toBe("before-after");
    expect(item).toMatchObject({
      before: "https://media.example/image/1200/before.jpg",
      after: "https://media.example/image/1200/after.jpg",
      beforeAlt: "before cleaning",
      afterAlt: "after cleaning",
    });
  });
});
