import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./api/_lib/fakeSupabase.js";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  client: vi.fn(),
  config: vi.fn(),
  exists: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("../api/_lib/adminAuth.js", () => ({
  verifyMediaAdminRequest: mocks.auth,
}));
vi.mock("../api/_lib/supabaseAdmin.js", () => ({
  getMediaServiceClient: mocks.client,
}));
vi.mock("../api/_lib/mediaConfig.js", () => ({
  getMediaConfig: mocks.config,
  originalExists: mocks.exists,
  inspectOriginal: async (...args) => ({ status: await mocks.exists(...args) ? 'verified' : 'missing' }),
  createUploadUrl: mocks.upload,
  createDownloadUrl: vi.fn(),
  createImageDeliveryTemplate: vi.fn(
    () => "https://media.example/image/{width}/test.jpg",
  ),
  muxAuthHeader: () => "Basic test",
}));
import { mediaAssetHandler } from "../api/_lib/mediaAssetActions.js";
const A = "11111111-2222-3333-4444-555555555555",
  B = "22222222-2222-3333-4444-555555555555",
  T = "33333333-2222-3333-4444-555555555555";
const asset = (id, stage = "before") => ({
  id,
  media_type: "image",
  status: "ready",
  title: "Carpet cleaning",
  alt_text: "Carpet fibres",
  category: "carpet",
  before_after: stage,
  updated_at: "2026-09-08T10:00:00Z",
  website_visible: false,
  delivery_url: "https://example.test/{width}/photo.jpg",
});
let db;
async function call(body, method = "POST", id = A) {
  const raw = JSON.stringify(body);
  const req = {
    method,
    query: { id },
    headers: {},
    on(event, cb) {
      if (event === "data") cb(Buffer.from(raw));
      if (event === "end") cb();
    },
  };
  const res = {
    statusCode: 0,
    body: "",
    writeHead(status) {
      this.statusCode = status;
    },
    end(body) {
      this.body = JSON.parse(body);
    },
  };
  await mediaAssetHandler(req, res);
  return res;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MEDIA_POSITION_UNPUBLISH_ENABLED", "false");
  mocks.auth.mockResolvedValue({ ok: true, admin: { id: A } });
  db = createFakeSupabase({
    media_assets: [asset(A), asset(B, "after")],
    media_gallery_slots: [
      { id: T, topic_key: "carpet", slot_kind: "before_after" },
    ],
    media_assignments: [],
    media_page_references: [
      {
        gallery_slot_id: T,
        active: true,
        reference_key: "carpet-one",
        page_key: "carpet-page",
        page_label: "Carpet service",
        component_label: "First pair",
      },
    ],
  });
  db.rpc = vi
    .fn()
    .mockResolvedValue({ data: { published: true }, error: null });
  mocks.client.mockReturnValue(db);
  mocks.config.mockReturnValue({});
});
const assignment = {
  action: "assign",
  targetType: "gallery",
  targetId: T,
  assignments: [
    { assetId: A, role: "before" },
    { assetId: B, role: "after" },
  ],
};
describe("authenticated atomic media publication", () => {
  it.each(["title", "alt_text"])("blocks private %s at preview, confirmation and history restoration", async key => {
    db._tables.media_assets[1][key] = "Call +44 (0)7700 900123";
    db._tables.media_publication_history = [{ id: A, target_type: "gallery", target_id: T, previous_assignments: assignment.assignments }];
    for (const options of [{ preview: true }, { confirm: true, expected: [] }, { historyId: A, preview: true }]) {
      const response = await call({ ...assignment, ...options });
      expect(response.statusCode).toBe(409);
      expect(response.body.error).toContain("contact details");
      expect(response.body.error).not.toContain("7700");
    }
    expect(db._tables.media_assignments).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it.each(["title", "altText"])("rejects unsafe partial %s edits after publication and permits repair", async field => {
    const live = db._tables.media_assets[0];
    Object.assign(live, { website_visible: true, location_label: "vve-area/angel" });
    db._tables.media_assignments.push({ asset_id: A, gallery_slot_id: T, media_role: "before" });
    const original = structuredClone(live);
    const updatedAt = live.updated_at;
    const result = await call({ [field]: "client@example.test", updatedAt }, "PATCH");
    expect(result.statusCode).toBe(400);
    expect(result.body.error).toContain("contact details");
    expect(db._tables.media_assets[0]).toEqual(original);
    live.alt_text = "N1 1AA";
    expect((await call({ title: "New title", updatedAt }, "PATCH")).statusCode).toBe(400);
    expect((await call({ altText: "Hallway carpet", updatedAt }, "PATCH")).statusCode).toBe(200);
    expect(db._tables.media_assets[0]).toMatchObject({ alt_text: "Hallway carpet", website_visible: true });
  });

  it.each([false, true])("rejects a standalone position without a real consumer (seeded reference: %s)", async (seededReference) => {
    db._tables.media_website_slots = [{ id: T, slot_key: "about-team-photo" }];
    if (seededReference) db._tables.media_page_references = [{ website_slot_id: T, active: true, page_key: "about-team-photo", reference_key: "website-about-team-photo" }];
    const current = [{ asset_id: B, website_slot_id: T, media_role: "primary" }];
    db._tables.media_assignments = current;
    const result = await call({ action: "assign", targetType: "website", targetId: T, assignments: [{ assetId: A, role: "primary" }], preview: true });
    expect(result.statusCode).toBe(409);
    expect(result.body.error).toContain("not connected");
    expect(db._tables.media_assignments).toEqual(current);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("accepts photographs for connected website positions and rejects videos", async () => {
    db._tables.media_website_slots = [{ id: T, slot_key: "homepage-work-behind-opening" }];
    db._tables.media_page_references = [{ website_slot_id: T, active: true, page_key: "homepage-work-behind-opening", reference_key: "hero" }];
    const request = { action: "assign", targetType: "website", targetId: T, assignments: [{ assetId: A, role: "primary" }], preview: true };
    expect((await call(request)).statusCode).toBe(200);
    db._tables.media_assets[0].media_type = "video";
    const result = await call(request);
    expect(result.statusCode).toBe(400);
    expect(result.body.error).toContain("photographs only");
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("accepts a ready video for an original website film and rejects a still photo in the same position", async () => {
    const key = "builtin-carpet-carpet-stairs";
    db._tables.media_website_slots = [{ id: T, slot_key: key }];
    db._tables.media_page_references = [{ website_slot_id: T, active: true, page_key: key, reference_key: "stairs" }];
    const request = { action: "assign", targetType: "website", targetId: T, assignments: [{ assetId: A, role: "primary" }], preview: true };
    expect((await call(request)).statusCode).toBe(400);
    Object.assign(db._tables.media_assets[0], { media_type: "video", mux_playback_id: "synthetic-playback" });
    const preview = await call(request);
    expect(preview.statusCode).toBe(200);
    expect(preview.body.assets[0].mediaType).toBe("video");
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("continues to accept ready videos in gallery video positions", async () => {
    Object.assign(db._tables.media_assets[0], { media_type: "video", mux_playback_id: "synthetic-video" });
    db._tables.media_gallery_slots[0].slot_kind = "video";
    const result = await call({ action: "assign", targetType: "gallery", targetId: T, assignments: [{ assetId: A, role: "primary" }], preview: true });
    expect(result.statusCode).toBe(200);
    expect(result.body.assets[0].mediaType).toBe("video");
  });

  it("keeps omitted metadata in a partial caption PATCH", async () => {
    Object.assign(db._tables.media_assets[0], { service: "Carpet cleaning", placement: "gallery-carpet", pair_key: "audit-job", location_label: "Test area" });
    const result = await call({ title: "New title only", updatedAt: "2026-09-08T10:00:00Z" }, "PATCH");
    expect(result.statusCode).toBe(200);
    expect(result.body.asset).toMatchObject({ title: "New title only", altText: "Carpet fibres", service: "Carpet cleaning", category: "carpet", beforeAfter: "before", pairKey: "audit-job", locationLabel: "Test area" });
  });

  it("preserves an existing service and placement when only its caption is edited", async () => {
    Object.assign(db._tables.media_assets[0], { service: "Carpet cleaning", placement: "carpet-page" });
    const result = await call({ title: "Updated carpet caption", altText: "Updated description", category: "carpet", beforeAfter: "before", updatedAt: "2026-09-08T10:00:00Z" }, "PATCH");
    expect(result.statusCode).toBe(200);
    expect(result.body.asset).toMatchObject({ service: "Carpet cleaning", placement: "carpet-page", category: "carpet" });
  });

  it("updates category defaults together when an unused asset changes service", async () => {
    Object.assign(db._tables.media_assets[0], { service: "Carpet cleaning", placement: "gallery-carpet" });
    const result = await call({ title: "Sofa caption", altText: "Sofa description", category: "sofa-upholstery", beforeAfter: "before", updatedAt: "2026-09-08T10:00:00Z" }, "PATCH");
    expect(result.statusCode).toBe(200);
    expect(result.body.asset).toMatchObject({ service: "Sofa & upholstery cleaning", placement: "gallery-sofa", category: "sofa-upholstery" });
  });

  it("rejects unauthenticated callers before storage access", async () => {
    mocks.auth.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Unauthorised",
    });
    expect((await call(assignment)).statusCode).toBe(401);
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it("rejects invalid asset IDs", async () => {
    expect(
      (await call(assignment, "POST", "------------------------------------"))
        .statusCode,
    ).toBe(400);
  });
  it("previews all uses without publishing or making assets visible", async () => {
    const result = await call({ ...assignment, preview: true });
    expect(result.statusCode).toBe(200);
    expect(result.body.impact[0].pageLabel).toBe("Carpet service");
    expect(result.body.expected).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db._tables.media_assets.every((row) => !row.website_visible)).toBe(
      true,
    );
  });
  it("rejects half a pair and duplicate pair photos", async () => {
    expect(
      (
        await call({
          ...assignment,
          assignments: [assignment.assignments[0]],
          preview: true,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await call({
          ...assignment,
          assignments: [
            { assetId: A, role: "before" },
            { assetId: A, role: "after" },
          ],
          preview: true,
        })
      ).statusCode,
    ).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects a during photo labelled as an after result", async () => {
    db._tables.media_assets[1].before_after = "during";
    expect((await call({ ...assignment, preview: true })).statusCode).toBe(400);
  });
  it.each(["preview", "publish"])("rejects different nonempty job keys during %s without writes", async (stage) => {
    db._tables.media_assets[0].pair_key = "job-a";
    db._tables.media_assets[1].pair_key = "job-b";
    const originalAssets = structuredClone(db._tables.media_assets);
    const originalAssignments = structuredClone(db._tables.media_assignments);
    const result = await call({
      ...assignment,
      ...(stage === "preview" ? { preview: true } : { confirm: true, expected: [] }),
    });
    expect(result.statusCode).toBe(409);
    expect(result.body.error).toContain("same job");
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db._tables.media_assignments).toEqual(originalAssignments);
    expect(db._tables.media_assets).toEqual(originalAssets);
  });
  it.each([[null, null], ["", "job-a"], ["job-a", ""], ["job-a", "job-a"]])(
    "preserves matching and unkeyed legacy pairs (%s / %s)", async (beforeKey, afterKey) => {
      db._tables.media_assets[0].pair_key = beforeKey;
      db._tables.media_assets[1].pair_key = afterKey;
      expect((await call({ ...assignment, preview: true })).statusCode).toBe(200);
      expect(db.rpc).not.toHaveBeenCalled();
      expect((await call({ ...assignment, confirm: true, expected: [] })).statusCode).toBe(200);
      expect(db.rpc).toHaveBeenCalledTimes(1);
    },
  );
  it("requires ready media with actual captions", async () => {
    db._tables.media_assets[1].alt_text = "";
    expect((await call({ ...assignment, preview: true })).statusCode).toBe(409);
  });
  it("requires review and submits both replacements to one transaction", async () => {
    expect((await call(assignment)).statusCode).toBe(409);
    const result = await call({ ...assignment, confirm: true, expected: [] });
    expect(result.statusCode).toBe(200);
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith("publish_media_position", {
      p_target_type: "gallery",
      p_target_id: T,
      p_assignments: [
        { assetId: B, role: "after" },
        { assetId: A, role: "before" },
      ],
      p_expected: [],
      p_admin_id: A,
    });
  });
  it("does not overwrite a position changed by another staff member", async () => {
    db.rpc.mockResolvedValue({ error: { code: "40001" } });
    expect(
      (await call({ ...assignment, confirm: true, expected: [] })).statusCode,
    ).toBe(409);
    expect(db._tables.media_assignments).toEqual([]);
  });
  it("metadata does not change publication flags and rejects stale edits", async () => {
    expect(
      (
        await call(
          { title: "Caption", altText: "Description", updatedAt: "old" },
          "PATCH",
        )
      ).statusCode,
    ).toBe(409);
    const result = await call(
      {
        title: "Caption",
        altText: "Description",
        category: "carpet",
        beforeAfter: "before",
        updatedAt: asset(A).updated_at,
        websiteVisible: true,
      },
      "PATCH",
    );
    expect(result.statusCode).toBe(200);
    expect(db._tables.media_assets[0].website_visible).toBe(false);
  });
  it("does not relabel media used by a published pair", async () => {
    db._tables.media_assignments.push({
      asset_id: A,
      gallery_slot_id: T,
      media_role: "before",
    });
    expect(
      (
        await call(
          {
            title: "Caption",
            altText: "Description",
            category: "carpet",
            beforeAfter: "during",
            updatedAt: asset(A).updated_at,
          },
          "PATCH",
        )
      ).statusCode,
    ).toBe(409);
  });
  it("completed retries are idempotent and cannot overwrite a ready original", async () => {
    expect((await call({ action: "complete" })).statusCode).toBe(200);
    expect(mocks.config).not.toHaveBeenCalled();
    const retry = await call({ action: "retry-upload" });
    expect(retry.statusCode).toBe(200);
    expect(retry.body).toEqual({ id: A, alreadyStored: true });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("keeps a failed transfer recoverable in the saved library", async () => {
    db._tables.media_assets[0].status = "uploading";
    expect((await call({ action: "fail" })).statusCode).toBe(200);
    expect(db._tables.media_assets[0].status).toBe("failed");
    expect(db._tables.media_assets[0].processing_error).toContain("retry");
  });
});


describe("removing a published position", () => {
  it("is disabled until its migration is approved and activated", async () => {
    expect((await call({ action: "unpublish", targetType: "gallery", targetId: T, preview: true })).statusCode).toBe(503);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("previews every affected page without writing and requires deliberate confirmation", async () => {
    vi.stubEnv("MEDIA_POSITION_UNPUBLISH_ENABLED", "true");
    db._tables.media_assignments = [{ asset_id: A, gallery_slot_id: T, media_role: "before" },
      { asset_id: B, gallery_slot_id: T, media_role: "after" }];
    const preview = await call({ action: "unpublish", targetType: "gallery", targetId: T, preview: true });
    expect(preview.statusCode).toBe(200);
    expect(preview.body.expected).toHaveLength(2);
    expect(preview.body.impact).toHaveLength(1);
    expect(db.rpc).not.toHaveBeenCalled();
    expect((await call({ action: "unpublish", targetType: "gallery", targetId: T })).statusCode).toBe(409);
    const applied = await call({ action: "unpublish", targetType: "gallery", targetId: T,
      expected: preview.body.expected, confirm: true });
    expect(applied.statusCode).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("unpublish_media_position", expect.objectContaining({
      p_target_id: T, p_expected: preview.body.expected, p_admin_id: A,
    }));
  });

  it("reports stale reviewed selections and lets history load without an assigned asset", async () => {
    vi.stubEnv("MEDIA_POSITION_UNPUBLISH_ENABLED", "true");
    db.rpc.mockResolvedValueOnce({ error: { code: "40001" } });
    expect((await call({ action: "unpublish", targetType: "gallery", targetId: T,
      expected: [{ assetId: A, role: "primary" }], confirm: true })).statusCode).toBe(409);
    expect((await call({ action: "history", targetType: "gallery", targetId: T }, "POST", T)).statusCode).toBe(200);
  });
});
