import { describe, expect, it } from "vitest";
import { GALLERY_MEDIA } from "../../../src/data/galleryMedia";
import { getAreaShowcaseVideos } from "../../../src/data/areaShowcase";
import { WEBSITE_MEDIA_POSITIONS } from "../../shared/mediaWebsitePositions.js";
import { AREAS } from "../../../src/data/areas";
import { buildWebsiteMediaInventory, inventorySlotMedia } from "./websiteMediaInventory";
import { matchesMediaFilter, mediaStatusSummary } from "./mediaStatus";
import type { GallerySlot, MediaAsset, MediaLibrary } from "../types/media";

const empty = (): MediaLibrary => ({ assets: [], topics: [], gallerySlots: [], websiteSlots: [], references: [] });
const asset = (id: string, extra: Partial<MediaAsset> = {}): MediaAsset => ({ id, mediaType: "image", status: "ready", title: id, altText: id, service: "Carpet", category: "carpet", placement: "gallery-carpet", beforeAfter: "none", pairKey: "", locationLabel: "", websiteVisible: true, googleEnabled: false, socialEnabled: false, requestedSlotKey: null, activeSlotKey: null, usages: [], imageUrl: `https://images.example/${id}.jpg`, muxPlaybackId: null, processingError: "", createdAt: "", updatedAt: "", filename: `${id}.jpg`, size: 50, contentType: "image/jpeg", ...extra });
const slot = (id: string, assetId: string, extra: Partial<GallerySlot> = {}): GallerySlot => ({ id, topicKey: "carpet", code: id, kind: "photo", label: id, sortOrder: 1, assignments: [{ role: "primary", assetId }], usages: [{ key: id, pageKey: "carpet-main-results", pageLabel: "Carpet", componentLabel: "Results" }], ...extra });

describe("website photograph inventory", () => {
  it("shows the same before title for gallery and area comparisons, preserving both descriptions", () => {
    const library = empty();
    const pair = slot("pair", "before", { kind: "before_after",
      assignments: [{ role: "after", assetId: "after" }, { role: "before", assetId: "before" }],
      usages: [{ key: "g", pageKey: "gallery-carpet", pageLabel: "Gallery", componentLabel: "Results" }] });
    library.gallerySlots = [pair];
    const before = asset("before", { title: "Hall carpet", locationLabel: "vve-area/angel" });
    const after = asset("after", { title: "Finished hall", locationLabel: "vve-area/angel" });
    const assets = new Map([["before", before], ["after", after]]);
    const cards = () => buildWebsiteMediaInventory(library, assets).filter(position => position.gallerySlot === pair);
    for (const order of [pair.assignments, [...pair.assignments].reverse()]) {
      pair.assignments = order;
      for (const page of ["Gallery", "Local area pages"]) {
        expect(cards().find(item => item.page === page)?.media)
          .toMatchObject({ label: before.title, beforeAlt: before.altText, afterAlt: after.altText });
      }
    }
    after.title = "Flat 7";
    after.usages = pair.usages;
    expect(mediaStatusSummary(after).tone).toBe("problem");
    expect(matchesMediaFilter(after, "live")).toBe(false);
    expect(matchesMediaFilter(after, "failed")).toBe(true);
    expect(cards()).toEqual([]);
    expect(inventorySlotMedia(slot("photo", "after"), assets)).toBeNull();
    after.title = "Clean carpet";
    before.altText = "client@example.test";
    expect(cards()).toEqual([]);
  });

  it("changes and restores the homepage and tenancy hero independently even when both use the same upload", () => {
    const home = "homepage-work-behind-opening";
    const tenancy = "service-end-of-tenancy-hero";
    const library = empty();
    const assets = new Map(["common", "new-home"].map(id => [id, asset(id)]));
    library.websiteSlots = [home, tenancy].map(key => ({
      id: key, key, pageLabel: key, purposeLabel: "Opening", description: "", sortOrder: 1,
      assignments: [{ role: "primary", assetId: "common" }],
      usages: [{ key, pageKey: key, pageLabel: key, componentLabel: "Opening" }],
    }));
    const position = (key: string) => buildWebsiteMediaInventory(library, assets).find(item => item.websiteSlot?.key === key)!;
    expect(position(home).shared).toBeUndefined();
    expect(position(tenancy).shared).toBeUndefined();
    library.websiteSlots[0].assignments[0].assetId = "new-home";
    expect(position(home).media).toMatchObject({ src: "https://images.example/new-home.jpg" });
    expect(position(tenancy).media).toMatchObject({ src: "https://images.example/common.jpg" });
    library.websiteSlots[1].assignments = [];
    expect(position(tenancy).source).toBe("built-in");
    expect(position(home).media).toMatchObject({ src: "https://images.example/new-home.jpg" });
    library.websiteSlots[0].assignments = [];
    expect(position(home).source).toBe("built-in");
  });

  it("keeps the old homepage assignment out of the new opening and lets staff reuse or remove the very same photo", () => {
    const previousKeys = ["homepage-hero", "homepage-hero-image"];
    const newKey = "homepage-work-behind-opening";
    const usage = (key: string) => ({ key, pageKey: key, pageLabel: "Homepage", componentLabel: "Opening photograph" });
    const saved = asset("staff-photo", { usages: previousKeys.map(usage) });
    const assets = new Map([[saved.id, saved]]);
    const choices = [{ assetId: saved.id, role: "primary" as const }];
    const oldSlot = { id: "old", key: "homepage-hero", pageLabel: "Homepage", purposeLabel: "Hero", description: "", sortOrder: 0, assignments: choices, usages: saved.usages };
    const newSlot = { ...oldSlot, id: "new", key: newKey, assignments: [] as typeof choices, usages: [usage(newKey)] };
    const library = { ...empty(), websiteSlots: [oldSlot, newSlot] };
    const opening = () => buildWebsiteMediaInventory(library, assets).filter(row => row.page === "Homepage" && row.href === "/#cleaning-photos");
    expect(opening()).toMatchObject([{ source: "built-in", websiteSlot: { id: "new" }, media: { src: "/images/work-behind/hero-action.webp" } }]);
    expect(mediaStatusSummary(saved).label).toBe("Not on website");
    expect(matchesMediaFilter(saved, "live")).toBe(false);
    expect(matchesMediaFilter(saved, "unassigned")).toBe(true);
    newSlot.assignments = choices;
    saved.usages = [...oldSlot.usages, ...newSlot.usages];
    expect(opening()).toMatchObject([{ source: "crm", media: { src: saved.imageUrl } }]);
    expect(mediaStatusSummary(saved).label).toBe("Live on website");
    newSlot.assignments = [];
    expect(opening()).toMatchObject([{ source: "built-in" }]);
    expect(oldSlot.assignments).toEqual(choices);
  });

  it("includes every original gallery item and keeps approved pairs intact", () => {
    const positions = buildWebsiteMediaInventory(empty(), new Map());
    for (const items of Object.values(GALLERY_MEDIA)) for (const item of items) {
      expect(positions.filter(position => position.page === "Gallery" && position.media?.id === item.id)).toHaveLength(1);
      expect(positions.find(position => position.page === "Gallery" && position.media?.id === item.id)?.media).toEqual(item);
    }
    expect(new Set(positions.map(position => position.id)).size).toBe(positions.length);
  });

  it("keeps static gallery images while adding CRM results and changes only the connected hero", () => {
    const library = empty();
    library.gallerySlots = [slot("work-photo", "new")];
    const positions = buildWebsiteMediaInventory(library, new Map([["new", asset("new")]]));
    expect(positions.find(position => position.id.startsWith("service-carpet-hero|"))).toMatchObject({ source: "crm", media: { src: "https://images.example/new.jpg" } });
    expect(positions.find(position => position.id.startsWith("homepage-work-behind-opening|"))).toMatchObject({ source: "built-in", media: { src: "/images/work-behind/hero-action.webp" } });
    expect(positions.find(position => position.id.startsWith("homepage-service-carpet|"))).toMatchObject({ source: "built-in" });
    expect(positions.filter(position => position.page === "Gallery" && position.source === "built-in")).toHaveLength(Object.values(GALLERY_MEDIA).flat().length);
  });

  it("uses public reference order and falls back for a leading video instead of promoting another photo", () => {
    const library = empty();
    library.gallerySlots = [slot("later-photo", "new", { sortOrder: 1 }), slot("first-video", "clip", { kind: "video", sortOrder: 9 })];
    library.references = [
      { id: "r1", key: "first", pageKey: "carpet-main-results", pageLabel: "Carpet", componentLabel: "Results", gallerySlotId: "first-video", websiteSlotId: null, sortOrder: 1 },
      { id: "r2", key: "later", pageKey: "carpet-main-results", pageLabel: "Carpet", componentLabel: "Results", gallerySlotId: "later-photo", websiteSlotId: null, sortOrder: 2 },
    ];
    const positions = buildWebsiteMediaInventory(library, new Map([["new", asset("new")], ["clip", asset("clip", { mediaType: "video", imageUrl: null, muxPlaybackId: "test-playback" })]]));
    expect(positions.find(position => position.id.startsWith("service-carpet-hero|"))).toMatchObject({ source: "built-in", media: { src: "/images/work-behind/carpet-lane-1080.webp" } });
    expect(positions.find(position => position.id === "carpet-main-results-first-video")?.media?.type).toBe("video");
  });

  it("does not present a half-pair or processing upload as a published photograph", () => {
    const pair = slot("pair", "before", { kind: "before_after", assignments: [{ role: "before", assetId: "before" }] });
    expect(inventorySlotMedia(pair, new Map([["before", asset("before")]]))).toBeNull();
    expect(inventorySlotMedia(slot("pending", "pending"), new Map([["pending", asset("pending", { status: "processing" })]]))).toBeNull();
  });

  it("connects an empty named photo independently of other positions sharing its original photograph", () => {
    const library = empty();
    const ref = { key: "home-carpet-card", pageKey: "homepage-service-carpet", pageLabel: "Homepage", componentLabel: "Service card" };
    const card = { id: "card", key: "homepage-service-carpet", pageLabel: "Homepage", purposeLabel: "Carpet card", description: "", sortOrder: 1, assignments: [], usages: [ref] };
    library.websiteSlots = [card];
    const positions = buildWebsiteMediaInventory(library, new Map());
    expect(positions.find(position => position.id.startsWith("homepage-service-carpet|"))).toMatchObject({ websiteSlot: card, source: "built-in" });
    expect(positions.find(position => position.id.startsWith("homepage-work-behind-opening|"))?.websiteSlot).toBeUndefined();
  });

  it("shows the published replacement, records its real fallback, and restores the default after clearing", () => {
    const entry = WEBSITE_MEDIA_POSITIONS.find(position => position.key === "builtin-carpet-carpet-office")!;
    const library = empty();
    const pair = slot("pair", "before", { code: entry.slotKey, kind: "before_after", usages: [{ key: "pair", pageKey: entry.key, pageLabel: "Carpet", componentLabel: "Results" }], assignments: [{ role: "before", assetId: "before" }, { role: "after", assetId: "after" }] });
    library.gallerySlots = [pair];
    const assets = new Map([["before", asset("before")], ["after", asset("after")]]);
    const first = buildWebsiteMediaInventory(library, assets).filter(position => position.id.startsWith(entry.key + "|"));
    expect(first.length).toBeGreaterThan(1);
    expect(first.every(position => position.source === "crm" && position.fallback === entry.defaultMedia)).toBe(true);
    pair.assignments = [];
    const restored = buildWebsiteMediaInventory(library, assets).filter(position => position.id.startsWith(entry.key + "|"));
    expect(restored.every(position => position.source === "built-in" && position.media === entry.defaultMedia)).toBe(true);
  });

  it("shows the after image for a complete leading pair on the sofa opening and the independently editable homepage card", () => {
    const library = empty();
    library.gallerySlots = [slot("pair", "before", { topicKey: "sofa", kind: "before_after", assignments: [{ role: "before", assetId: "before" }, { role: "after", assetId: "after" }], usages: [{ key: "sofa-pair", pageKey: "gallery-sofa", pageLabel: "Gallery", componentLabel: "Pair" }] })];
    const positions = buildWebsiteMediaInventory(library, new Map([["before", asset("before")], ["after", asset("after")]]));
    for (const id of ["service-sofa-hero", "homepage-service-sofa"]) {
      const entry = WEBSITE_MEDIA_POSITIONS.find(position => position.key === id)!;
      expect(positions.find(position => position.id.startsWith(id + "|"))).toMatchObject({ source: "crm", media: { type: "photo", src: "https://images.example/after.jpg" }, fallback: entry.defaultMedia });
    }
  });

  it("shows the shared office comparison until a complete homepage-only pair is published", () => {
    const library = empty();
    function officeSlot(key: string, prefix: string) {
      const entry = WEBSITE_MEDIA_POSITIONS.find(position => position.key === key)!;
      return slot(prefix, prefix + "before", { code: entry.slotKey, kind: "before_after",
        usages: [{ key, pageKey: key, pageLabel: entry.pageLabel, componentLabel: entry.purposeLabel }],
        assignments: [{ role: "before", assetId: prefix + "before" }, { role: "after", assetId: prefix + "after" }],
      });
    }
    const shared = officeSlot("builtin-carpet-carpet-office", "shared");
    const home = officeSlot("homepage-comparison-office", "home");
    library.gallerySlots = [shared, home];
    const assets = new Map(["sharedbefore", "sharedafter", "homebefore", "homeafter"].map(id => [id, asset(id)]));
    const positionIn = (page: string) => buildWebsiteMediaInventory(library, assets).find(position => position.page === page && position.href.endsWith(page === "Homepage" ? "#commercial" : "#main-content"));
    expect(positionIn("Homepage")).toMatchObject({ media: { after: "https://images.example/homeafter.jpg" }, fallback: { after: "https://images.example/sharedafter.jpg" } });
    expect(positionIn("Homepage")?.shared).toBeUndefined();
    const linkedPages = () => buildWebsiteMediaInventory(library, assets).find(item => item.gallerySlot?.id === shared.id)?.shared?.pages;
    expect(linkedPages()).not.toContain("Homepage");
    expect(linkedPages()).toContain("Commercial carpet");
    expect(positionIn("Commercial carpet")).toMatchObject({ media: { after: "https://images.example/sharedafter.jpg" } });
    home.assignments = [];
    expect(positionIn("Homepage")).toMatchObject({ media: { after: "https://images.example/sharedafter.jpg" } });
    expect(positionIn("Homepage")?.shared?.slot).toBe(shared);
    expect(linkedPages()).toContain("Homepage");
  });

  it.each(WEBSITE_MEDIA_POSITIONS.filter(entry => entry.targetType === "gallery" && entry.fallbackKey))(
    "offers two separate scopes only when both editors exist for $key", (entry) => {
      const parent = WEBSITE_MEDIA_POSITIONS.find(item => item.key === entry.fallbackKey)!;
      const makeSlot = (item: typeof entry) => slot(item.key, "", { topicKey: item.topicKey!, code: item.slotKey, kind: "before_after", assignments: [],
        usages: [{ key: item.key, pageKey: item.key, pageLabel: item.pageLabel, componentLabel: item.purposeLabel }] });
      const library = empty();
      const local = makeSlot(entry);
      const linked = makeSlot(parent);
      const selection = () => buildWebsiteMediaInventory(library, new Map()).find(position => position.id.startsWith(entry.key + "|"));
      library.gallerySlots = [local];
      expect(selection()?.shared).toBeUndefined();
      library.gallerySlots.push(linked);
      expect(selection()?.shared?.slot).toBe(linked);
      expect(selection()?.shared?.pages).toContain(entry.pageLabel);
      expect(selection()?.gallerySlot).toBe(local);
      local.assignments = [{ assetId: "missing", role: "before" }];
      expect(selection()?.shared).toBeUndefined();
    });

  it("shows a linked local card only for complete pairs sharing a deliberate public area choice", () => {
    const library = empty();
    const pair = slot("gallery-pair", "before", { kind: "before_after", assignments: [{ role: "before", assetId: "before" }, { role: "after", assetId: "after" }],
      usages: [{ key: "g", pageKey: "gallery-carpet", pageLabel: "Gallery", componentLabel: "Results" }] });
    library.gallerySlots = [pair];
    const local = (before: string, after: string) => buildWebsiteMediaInventory(library, new Map([
      ["before", asset("before", { locationLabel: before })], ["after", asset("after", { locationLabel: after })],
    ])).filter(position => position.page === "Local area pages" && position.gallerySlot === pair);
    expect(local("Angel, N1", "Angel, N1")).toEqual([]);
    expect(local("vve-area/angel", "vve-area/bow")).toEqual([]);
    expect(local("vve-area/highgate", "vve-area/highgate")).toEqual([]);
    expect(local("vve-area/angel", "vve-area/angel")).toMatchObject([{ href: "/cleaning-angel#wba-proof", shared: { pages: ["Gallery", "Angel"] } }]);
  });

  it("maps the commercial pair and area-specific video selection without inventing local job claims", () => {
    const positions = buildWebsiteMediaInventory(empty(), new Map());
    expect(positions.find(position => position.page === "Commercial carpet")?.media?.id).toBe("carpet-office");
    for (const area of AREAS) {
      const actual = positions.filter(position => position.href === `/cleaning-${area.slug}#wba-videos`);
      expect(actual.map(position => position.media?.id).sort()).toEqual(area.coverageConfirmed === false ? [] : getAreaShowcaseVideos(area.slug).map(video => video.id).sort());
      expect(actual.every(position => position.note?.includes("across London"))).toBe(true);
    }
    expect(positions.find(position => position.page === "Carpet cleaning" && position.media?.id === "carpet-process")?.href).toBe("/carpet-cleaning-london#process");
    expect(positions.find(position => position.page === "Sofa & upholstery" && position.media?.id === "sofa-extraction-feature")).toBeUndefined();
  });

  it("shows the four homepage result pairs and the Move-in room strip in their actual page positions", () => {
    const first = buildWebsiteMediaInventory(empty(), new Map());
    expect(first.filter(position => position.href === "/#gallery").map(position => position.media?.label))
      .toEqual(["Bedroom carpet", "Corner sofa", "Oven", "Shower screen"]);
    expect(first.filter(position => position.page === "Move-in cleaning").map(position => position.media?.label))
      .toEqual(["Kitchen", "Bathroom", "Carpets, if you add them"]);
    const builders = first.filter(position => position.page === "After builders");
    expect(builders).toHaveLength(2);
    expect(builders.every(position => position.source === "empty" && position.media === null)).toBe(true);
  });
});
