import { verifyMediaAdminRequest } from "../_lib/adminAuth.js";
import { corsHeaders } from "../_lib/cors.js";
import { readJsonBody } from "../_lib/body.js";
import { getMediaServiceClient } from "../_lib/supabaseAdmin.js";
import {
  createDownloadUrl,
  createImageDeliveryTemplate,
  getMediaConfig,
  muxAuthHeader,
  inspectOriginal,
  createUploadUrl,
} from "../_lib/mediaConfig.js";
import {
  normaliseMetadata,
  toMediaSummary,
  validMediaUuid,
} from "../_lib/mediaFields.js";
import {
  MEDIA_ASSETS_TABLE,
  MEDIA_ASSIGNMENTS_TABLE,
  MEDIA_GALLERY_SLOTS_TABLE,
  MEDIA_REFERENCES_TABLE,
  MEDIA_WEBSITE_SLOTS_TABLE,
} from "../_lib/mediaTables.js";
import { findWebsiteMediaPosition } from "../../shared/mediaWebsitePositions.js";
import { isPublicMediaText, MEDIA_PRIVACY_MESSAGE } from "../../shared/publicMediaText.js";
import { applyMuxVideoState, findMuxVideoByPassthrough } from './mediaVideoState.js';

export const config = { api: { bodyParser: false } };
const MAX_BODY_BYTES = 16 * 1024;

export async function mediaAssetHandler(req, res) {
  const headers = {
    ...corsHeaders(req.headers.origin || ""),
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, headers);
    return res.end();
  }
  if (!["POST", "PATCH"].includes(req.method)) {
    res.writeHead(405, headers);
    return res.end(JSON.stringify({ error: "Method not allowed" }));
  }
  const auth = await verifyMediaAdminRequest(req);
  if (!auth.ok) {
    res.writeHead(auth.status, headers);
    return res.end(JSON.stringify({ error: auth.error }));
  }
  const supabase = getMediaServiceClient();
  if (!supabase) {
    res.writeHead(500, headers);
    return res.end(JSON.stringify({ error: "Server misconfiguration" }));
  }
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!validMediaUuid(id)) {
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: "Invalid media item." }));
  }
  let body;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch {
    res.writeHead(400, headers);
    return res.end(
      JSON.stringify({ error: "The request details were invalid." }),
    );
  }
  try {
    if (req.method === "POST" && body.action === "history")
      return await positionHistory(res, headers, supabase, body);
    if (req.method === "POST" && body.action === "unpublish")
      return await unpublishPosition(res, headers, supabase, body, auth.admin.id);
    if (req.method === "POST" && body.action === "assign" && body.historyId)
      return await assignMedia(res, headers, supabase, null, body, auth.admin.id);
    const { data: asset, error } = await supabase
      .from(MEDIA_ASSETS_TABLE)
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error || !asset) {
      res.writeHead(404, headers);
      return res.end(JSON.stringify({ error: "Media item not found." }));
    }
    if (body.action === "details" && req.method === "POST")
      return reply(res, headers, 200, { asset: toMediaSummary(asset, []) });
    if (req.method === "PATCH")
      return await updateMetadata(res, headers, supabase, asset, body);
    if (body.action === "complete")
      return await completeUpload(res, headers, supabase, asset);
    if (body.action === "sync")
      return await syncVideo(res, headers, supabase, asset);
    if (body.action === "retry-upload")
      return await retryUpload(res, headers, supabase, asset);
    if (body.action === "fail")
      return await failUpload(res, headers, supabase, asset);
    if (body.action === "archive" || body.action === "restore")
      return await archiveAsset(
        res,
        headers,
        supabase,
        asset,
        body,
        auth.admin.id,
      );
    if (body.action === "assign")
      return await assignMedia(
        res,
        headers,
        supabase,
        asset,
        body,
        auth.admin.id,
      );
    res.writeHead(400, headers);
    return res.end(JSON.stringify({ error: "Unknown media action." }));
  } catch (error) {
    console.error("[admin/media] item route failed:", error?.message);
    res.writeHead(500, headers);
    return res.end(
      JSON.stringify({ error: "Could not update that media item." }),
    );
  }
}

async function updateMetadata(res, headers, supabase, asset, body) {
  if (typeof body.updatedAt !== "string" || body.updatedAt !== asset.updated_at)
    return reply(res, headers, 409, {
      error: "This media changed. Refresh before editing it.",
    });
  const changingCategory = typeof body.category === "string" && body.category !== asset.category;
  const fields = normaliseMetadata({
    title: asset.title,
    altText: asset.alt_text,
    category: asset.category,
    beforeAfter: asset.before_after,
    pairKey: asset.pair_key,
    locationLabel: asset.location_label,
    // A caption-only PATCH must not replace the existing service with a default.
    // When changing service, derive its matching defaults unless supplied.
    placement: changingCategory ? undefined : asset.placement,
    service: changingCategory ? undefined : asset.service,
    ...body,
  });
  if (!fields.title || !fields.altText)
    return reply(res, headers, 400, {
      error: "Add a visible caption and an accessibility description.",
    });
  if (!isPublicMediaText(fields.title) || !isPublicMediaText(fields.altText))
    return reply(res, headers, 400, { error: MEDIA_PRIVACY_MESSAGE });
  if (
    fields.category !== asset.category ||
    fields.beforeAfter !== asset.before_after
  ) {
    const { data: uses, error: usesError } = await supabase
      .from(MEDIA_ASSIGNMENTS_TABLE)
      .select("id")
      .eq("asset_id", asset.id);
    if (usesError) throw usesError;
    if (uses?.length)
      return reply(res, headers, 409, {
        error:
          "Replace this media in its published positions before changing its service or stage.",
      });
  }
  const { data: updated, error } = await supabase
    .from(MEDIA_ASSETS_TABLE)
    .update({
      title: fields.title,
      alt_text: fields.altText,
      service: fields.service,
      category: fields.category,
      placement: fields.placement,
      before_after: fields.beforeAfter,
      pair_key: fields.pairKey,
      location_label: fields.locationLabel,
      updated_at: new Date().toISOString(),
    })
    .eq("id", asset.id)
    .eq("updated_at", body.updatedAt)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!updated)
    return reply(res, headers, 409, {
      error: "This media changed. Refresh before editing it.",
    });
  return reply(res, headers, 200, { asset: toMediaSummary(updated, []) });
}

function reply(res, headers, status, body) {
  res.writeHead(status, headers);
  return res.end(JSON.stringify(body));
}

async function retryUpload(res, headers, supabase, asset) {
  // Completion may have succeeded after the browser stopped waiting. Reuse
  // that result (or sync an existing video handoff), never sign another PUT.
  if (asset.status === 'ready' || (asset.media_type === 'video' && asset.status === 'processing'))
    return reply(res, headers, 200, { id: asset.id, alreadyStored: true });
  if (
    !["uploading", "failed"].includes(asset.status) ||
    asset.mux_asset_id ||
    asset.delivery_url
  )
    return reply(res, headers, 409, {
      error:
        "This original is already processed. Upload a new file to replace it.",
    });
  const mediaConfig = getMediaConfig(asset.media_type);
  if (!mediaConfig)
    return reply(res, headers, 503, {
      error: "Hosting for this media type is not configured.",
    });
  const original = await inspectOriginal(mediaConfig, asset.r2_key, asset);
  if (original.status === 'verified')
    return reply(res, headers, 200, { id: asset.id, alreadyStored: true });
  if (original.status !== 'missing')
    return originalVerificationFailure(res, headers, supabase, asset, original);
  const uploadUrl = await createUploadUrl(
    mediaConfig,
    asset.r2_key,
    asset.original_content_type,
  );
  // Preparing a retry URL can overlap the original transfer's completion.
  // A stale retry must not reopen a claimed/processed video for another create.
  const { data: retryable, error } = await supabase
    .from(MEDIA_ASSETS_TABLE)
    .update({
      status: "uploading",
      processing_error: "",
      updated_at: new Date().toISOString(),
    })
    .eq("id", asset.id)
    .in('status', ['uploading', 'failed'])
    .is('mux_asset_id', null)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!retryable) return reply(res, headers, 409, {
    error: 'This upload has moved on. Refresh the library and check its processing status before retrying.',
  });
  return reply(res, headers, 200, {
    id: asset.id,
    uploadUrl,
    expiresInSeconds: 900,
  });
}

async function failUpload(res, headers, supabase, asset) {
  // Completion may already have recorded a useful verification/delivery error.
  // The browser's catch-all transfer callback must not replace it with a false
  // claim that uploading was interrupted.
  if (asset.status === "uploading" && !asset.processing_error)
    await markFailed(
      supabase,
      asset.id,
      "Transfer interrupted. Choose the same file and retry, or check whether the original finished uploading.",
      { expectedStatus: 'uploading', expectedUpdatedAt: asset.updated_at },
    );
  return reply(res, headers, 200, { saved: true });
}

async function archiveAsset(res, headers, supabase, asset, body, adminId) {
  const { error } = await supabase.rpc("archive_media_asset", {
    p_asset_id: asset.id,
    p_admin_id: adminId,
    p_restore: body.action === "restore",
  });
  if (error)
    return reply(res, headers, 409, {
      error:
        "Replace all uses before archiving. Only completed media can be archived or restored.",
    });
  return reply(res, headers, 200, { saved: true });
}

async function positionHistory(res, headers, supabase, body) {
  if (
    !validMediaUuid(body.targetId) ||
    !["gallery", "website"].includes(body.targetType)
  )
    return reply(res, headers, 400, { error: "Choose a valid position." });
  const { data, error } = await supabase
    .from("media_publication_history")
    .select("id, previous_assignments, published_assignments, created_at")
    .eq("target_type", body.targetType)
    .eq("target_id", body.targetId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) throw error;
  return reply(res, headers, 200, { history: data || [] });
}

async function changedUploadResponse(res, headers, db, id) {
  const latest = await db.from(MEDIA_ASSETS_TABLE).select('*').eq('id', id).maybeSingle();
  if (latest.error) throw latest.error;
  if (latest.data?.status === 'ready')
    return reply(res, headers, 200, { id: latest.data.id, alreadyStored: true, asset: toMediaSummary(latest.data, []) });
  return reply(res, headers, 409, {
    code: 'MEDIA_UPLOAD_CHANGED',
    error: 'This media changed while it was being checked. Refresh the library before trying again.',
  });
}

async function savePendingFailure(db, asset, message, failed = true) {
  return db.from(MEDIA_ASSETS_TABLE).update({
    ...(failed ? { status: 'failed' } : {}),
    processing_error: message,
    updated_at: new Date().toISOString(),
  }).eq('id', asset.id).in('status', ['uploading', 'failed'])
    .eq('updated_at', asset.updated_at).select('*').maybeSingle();
}

async function originalVerificationFailure(res, headers, db, asset, result) {
  const failures = {
    missing: {
      status: 422, code: 'MEDIA_ORIGINAL_MISSING',
      error: 'No stored original was found for this item. Choose the same file and retry the upload.',
    },
    mismatch: {
      status: 409, code: 'MEDIA_ORIGINAL_MISMATCH',
      error: 'The stored file does not match the expected size or file type. It has been kept unchanged. Upload the correct file as a new item, or ask support to check this original.',
    },
    unavailable: {
      status: 503, code: 'MEDIA_ORIGINAL_UNAVAILABLE',
      error: result.reason === 'access'
        ? 'Storage access could not be verified. Your file may already be stored. Use Retry processing; if this continues, storage access needs checking. Do not upload another copy yet.'
        : 'Storage could not be checked just now. Your file may already be stored. Use Retry processing in a moment; you do not need to upload another copy.',
    },
  };
  const failure = failures[result.status] || failures.unavailable;
  const saved = await savePendingFailure(db, asset, failure.error, ['missing', 'mismatch'].includes(result.status));
  if (saved.error) throw saved.error;
  if (!saved.data) return changedUploadResponse(res, headers, db, asset.id);
  return reply(res, headers, failure.status, { error: failure.error, code: failure.code });
}

async function photoDeliveryFailure(res, headers, db, asset) {
  const message = 'The original photo is stored safely, but its preview could not be prepared. Use Retry processing; do not upload another copy.';
  const saved = await savePendingFailure(db, asset, message);
  if (saved.error) throw saved.error;
  if (!saved.data) return changedUploadResponse(res, headers, db, asset.id);
  return reply(res, headers, 503, { error: message, code: 'MEDIA_PHOTO_DELIVERY_UNAVAILABLE' });
}

async function completeUpload(res, headers, supabase, asset) {
  if (asset.media_type === 'video' && asset.status === 'processing')
    return syncVideo(res, headers, supabase, asset);
  if (asset.status === 'ready')
    return reply(res, headers, 200, { asset: toMediaSummary(asset, []) });
  if (!["uploading", "failed"].includes(asset.status)) {
    res.writeHead(409, headers);
    return res.end(
      JSON.stringify({
        error: "This upload has already been handed off for processing.",
      }),
    );
  }
  const mediaConfig = getMediaConfig(asset.media_type);
  if (!mediaConfig) {
    res.writeHead(503, headers);
    return res.end(
      JSON.stringify({ error: "Media hosting is not configured yet." }),
    );
  }
  if (asset.media_type === "image") {
    const original = await inspectOriginal(mediaConfig, asset.r2_key, asset);
    if (original.status !== 'verified')
      return originalVerificationFailure(res, headers, supabase, asset, original);
    const deliveryUrl = createImageDeliveryTemplate(
      mediaConfig,
      asset.id,
      asset.r2_key,
    );
    let delivery;
    try {
      delivery = await fetch(deliveryUrl.replace("{width}", "480"), {
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      return photoDeliveryFailure(res, headers, supabase, asset);
    }
    if (
      !delivery.ok ||
      !delivery.headers.get("content-type")?.startsWith("image/")
    ) {
      await delivery.body?.cancel();
      return photoDeliveryFailure(res, headers, supabase, asset);
    }
    await delivery.body?.cancel();
    const { data: updated, error } = await supabase
      .from(MEDIA_ASSETS_TABLE)
      .update({
        status: "ready",
        // The immutable R2 key is reconstructed only inside the Cloudflare
        // Worker. A new upload never overwrites a live image, so a slot swap
        // remains an atomic metadata change and cached old imagery cannot win.
        delivery_url: createImageDeliveryTemplate(
          mediaConfig,
          asset.id,
          asset.r2_key,
        ),
        ready_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        processing_error: "",
      })
      .eq("id", asset.id)
      .in('status', ['uploading', 'failed'])
      .eq('updated_at', asset.updated_at)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!updated) return changedUploadResponse(res, headers, supabase, asset.id);
    res.writeHead(200, headers);
    return res.end(JSON.stringify({ asset: toMediaSummary(updated, []) }));
  }

  const original = await inspectOriginal(mediaConfig, asset.r2_key, asset);
  if (original.status !== 'verified')
    return originalVerificationFailure(res, headers, supabase, asset, original);
  if (asset.mux_asset_id)
    return reply(res, headers, 409, {
      error: 'This original has already been sent for video processing. Upload a replacement if it could not be processed.',
    });
  // Signing is local preparation: a failure here must not strand a claimed row.
  const sourceUrl = await createDownloadUrl(mediaConfig, asset.r2_key);
  // An atomic claim prevents repeated Complete clicks creating two Mux assets.
  const { data: claimed, error: claimError } = await supabase
    .from(MEDIA_ASSETS_TABLE)
    .update({ status: "processing", updated_at: new Date().toISOString() })
    .eq("id", asset.id)
    .in("status", ["uploading", "failed"])
    .is('mux_asset_id', null)
    .select("*")
    .maybeSingle();
  if (claimError) throw claimError;
  if (!claimed) return reply(res, headers, 202, { status: "processing" });
  let response, payload;
  try {
    response = await fetch("https://api.mux.com/video/v1/assets", {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: muxAuthHeader(mediaConfig),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      inputs: [{ url: sourceUrl }],
      playback_policies: ["public"],
      video_quality: "plus",
      passthrough: asset.id,
    }),
    });
    payload = await response.json();
  } catch {
    return uncertainVideoHandoff(res, headers, supabase, asset.id);
  }
  if (!response.ok || !payload.data?.id) {
    // Only definite request rejection may reopen the create path. A 5xx,
    // timeout, malformed response or ambiguous result might already have
    // created a billable asset, so recovery must remain read-only.
    if (![400, 401, 403, 404, 413, 415, 422].includes(response.status))
      return uncertainVideoHandoff(res, headers, supabase, asset.id);
    await markFailed(
      supabase,
      asset.id,
      "Mux could not start processing this video.",
      { expectedStatus: 'processing', noMuxAsset: true },
    );
    res.writeHead(422, headers);
    return res.end(
      JSON.stringify({
        error:
          "Mux could not start processing this video. Check the video format and try again.",
      }),
    );
  }
  // A ready webhook may arrive before this response; the conditional helper
  // reads its winning state rather than downgrading the video to processing.
  const updated = await applyMuxVideoState(supabase, claimed, {
    ...payload.data,
    passthrough: asset.id,
    status: payload.data.status || 'preparing',
  });
  res.writeHead(updated.status === 'ready' ? 200 : 202, headers);
  return res.end(JSON.stringify({ asset: toMediaSummary(updated, []) }));
}

async function uncertainVideoHandoff(res, headers, db, id) {
  const result = await db.from(MEDIA_ASSETS_TABLE).update({
    processing_error: 'The video is stored, but the processing handoff is not yet confirmed. Use Check processing; this will not upload or charge for another copy.',
  }).eq('id', id).eq('status', 'processing').is('mux_asset_id', null).select('*').maybeSingle();
  if (result.error) throw result.error;
  const current = result.data || (await db.from(MEDIA_ASSETS_TABLE).select('*').eq('id', id).maybeSingle()).data;
  return reply(res, headers, current?.status === 'ready' ? 200 : 202, current
    ? { asset: toMediaSummary(current, []) } : { status: 'processing' });
}

async function syncVideo(res, headers, supabase, asset) {
  if (asset.media_type === 'video' && asset.status === 'ready')
    return reply(res, headers, 200, { asset: toMediaSummary(asset, []) });
  if (asset.media_type !== "video" || asset.status !== "processing") {
    res.writeHead(409, headers);
    return res.end(
      JSON.stringify({
        error: "This item is not waiting for video processing.",
      }),
    );
  }
  const mediaConfig = getMediaConfig(asset.media_type);
  if (!mediaConfig) {
    res.writeHead(503, headers);
    return res.end(
      JSON.stringify({ error: "Media hosting is not configured yet." }),
    );
  }
  if (!asset.mux_asset_id) {
    // Recover an accepted Mux create whose response was lost, without another
    // create request. The original remains stored and unpublished throughout.
    const recovered = await findMuxVideoByPassthrough(mediaConfig, asset.id, muxAuthHeader);
    if (!recovered) {
      const { error } = await supabase
        .from(MEDIA_ASSETS_TABLE)
        .update({
          processing_error:
            "Video handoff is still unconfirmed. Check processing again later. Your original is stored; no second processing request has been sent. If this continues, support must check the provider before retrying.",
        })
        .eq("id", asset.id).eq('status', 'processing').is('mux_asset_id', null);
      if (error) throw error;
      return reply(res, headers, 202, { status: "processing" });
    }
    const updated = await applyMuxVideoState(supabase, asset, recovered);
    return reply(res, headers, updated.status === 'ready' ? 200 : updated.status === 'failed' ? 422 : 202,
      { asset: toMediaSummary(updated, []), ...(updated.status === 'failed' ? { error: updated.processing_error } : {}) });
  }
  const response = await fetch(
    `https://api.mux.com/video/v1/assets/${asset.mux_asset_id}`,
    {
      headers: { Authorization: muxAuthHeader(mediaConfig) },
      signal: AbortSignal.timeout(12000),
    },
  );
  const payload = await response.json();
  if (!response.ok || !payload.data) throw new Error("Mux asset lookup failed");
  const updated = await applyMuxVideoState(supabase, asset, payload.data);
  return reply(res, headers, updated.status === 'ready' ? 200 : updated.status === 'failed' ? 422 : 202,
    { asset: toMediaSummary(updated, []), ...(updated.status === 'failed' ? { error: updated.processing_error } : {}) });
}

function sortedAssignments(rows) {
  return [...rows]
    .map((row) => ({
      assetId: row.assetId || row.asset_id,
      role: row.role || row.media_role,
    }))
    .sort((a, b) => a.role.localeCompare(b.role));
}

async function assignMedia(res, headers, supabase, asset, body, adminId) {
  if (
    !["gallery", "website"].includes(body.targetType) ||
    !validMediaUuid(body.targetId)
  )
    return reply(res, headers, 400, { error: "Choose a valid position." });
  const targetColumn =
    body.targetType === "gallery" ? "gallery_slot_id" : "website_slot_id";
  const { data: target, error: targetError } = await supabase
    .from(
      body.targetType === "gallery"
        ? MEDIA_GALLERY_SLOTS_TABLE
        : MEDIA_WEBSITE_SLOTS_TABLE,
    )
    .select("*")
    .eq("id", body.targetId)
    .maybeSingle();
  if (targetError || !target)
    return reply(res, headers, 404, { error: "Position not found." });
  const { data: current, error: currentError } = await supabase
    .from(MEDIA_ASSIGNMENTS_TABLE)
    .select("asset_id,media_role")
    .eq(targetColumn, body.targetId);
  if (currentError) throw currentError;
  let selections = body.assignments;
  if (body.historyId) {
    if (!validMediaUuid(body.historyId))
      return reply(res, headers, 400, { error: "Invalid history item." });
    const { data: history, error } = await supabase
      .from("media_publication_history")
      .select("previous_assignments")
      .eq("id", body.historyId)
      .eq("target_type", body.targetType)
      .eq("target_id", body.targetId)
      .maybeSingle();
    if (error || !history)
      return reply(res, headers, 404, { error: "History item not found." });
    selections = history.previous_assignments;
  }
  if (
    !Array.isArray(selections) ||
    selections.length !== (target.slot_kind === "before_after" ? 2 : 1) ||
    selections.some(
      (row) =>
        !validMediaUuid(row.assetId) ||
        !["before", "after", "primary"].includes(row.role),
    )
  )
    return reply(res, headers, 400, {
      error:
        "Select the complete position, including both photographs for a pair.",
    });
  const next = sortedAssignments(selections);
  if (
    target.slot_kind === "before_after"
      ? next[0].role !== "after" ||
        next[1].role !== "before" ||
        next[0].assetId === next[1].assetId
      : next[0].role !== "primary"
  )
    return reply(res, headers, 400, { error: "Check the position roles." });
  const { data: chosen, error: chosenError } = await supabase
    .from(MEDIA_ASSETS_TABLE)
    .select("*")
    .in(
      "id",
      next.map((row) => row.assetId),
    );
  if (chosenError) throw chosenError;
  const category =
    target.topic_key === "sofa" ? "sofa-upholstery" : target.topic_key;
  if (
    chosen?.length !== next.length ||
    chosen.some(
      (row) =>
        row.status !== "ready" ||
        !row.title?.trim() ||
        !row.alt_text?.trim() ||
        (category && row.category !== category),
    )
  )
    return reply(res, headers, 409, {
      error:
        "Choose ready media for this service with a caption and accessibility description.",
    });
  if (chosen.some(row => !isPublicMediaText(row.title) || !isPublicMediaText(row.alt_text)))
    return reply(res, headers, 409, { error: MEDIA_PRIVACY_MESSAGE });
  if (
    chosen.some(
      (row) =>
        (target.slot_kind === "video" && row.media_type !== "video") ||
        (["photo", "before_after"].includes(target.slot_kind) &&
          row.media_type !== "image") ||
        (target.slot_kind === "before_after" &&
          row.before_after !==
            next.find((entry) => entry.assetId === row.id)?.role),
    )
  )
    return reply(res, headers, 400, {
      error: "Check each file type and its before/after stage.",
    });
  if (target.slot_kind === "before_after") {
    const jobKeys = new Set(
      chosen.map((row) => String(row.pair_key || "").trim().toLowerCase()).filter(Boolean),
    );
    if (jobKeys.size > 1)
      return reply(res, headers, 409, {
        error: "Choose before and after photographs from the same job. Their job / pair names are different; check the details before publishing.",
      });
  }
  const { data: references, error: referencesError } = await supabase
    .from(MEDIA_REFERENCES_TABLE)
    .select("reference_key,page_key,page_label,component_label")
    .eq(targetColumn, body.targetId)
    .eq("active", true)
    .order("sort_order");
  if (referencesError) throw referencesError;
  if (body.targetType === "website") {
    const kinds = new Set((references || []).map(row => findWebsiteMediaPosition(row.page_key))
      .filter(position => position?.targetType === "website").map(position => position.kind));
    if (kinds.size !== 1) return reply(res, headers, 409, {
      error: "This position is not connected to a website page yet. Choose another connected position.",
    });
    const requiresVideo = kinds.has("video");
    if (chosen.some(row => row.media_type !== (requiresVideo ? "video" : "image"))) return reply(res, headers, 400, {
      error: requiresVideo ? "This website position displays videos only. Choose a ready video." : "This website position displays photographs only. Choose a ready photo.",
    });
  }
  const expected = sortedAssignments(current || []);
  const impact = (references || []).map((row) => ({
    key: row.reference_key,
    pageKey: row.page_key,
    pageLabel: row.page_label,
    componentLabel: row.component_label,
  }));
  if (body.preview === true)
    return reply(res, headers, 200, {
      replacement: expected.length > 0,
      expected,
      impact,
      selections: next,
      assets: chosen.map((row) => toMediaSummary(row, [])),
    });
  if (body.confirm !== true || !Array.isArray(body.expected))
    return reply(res, headers, 409, {
      error: "Review the affected pages before publishing.",
    });
  const { data, error } = await supabase.rpc("publish_media_position", {
    p_target_type: body.targetType,
    p_target_id: body.targetId,
    p_assignments: next,
    p_expected: sortedAssignments(body.expected),
    p_admin_id: adminId,
  });
  if (error)
    return reply(res, headers, error.code === "40001" ? 409 : 422, {
      error:
        error.code === "40001"
          ? "This position changed. Review it again before publishing."
          : "Publication did not complete. Check the selected media and the media migration.",
    });
  return reply(res, headers, 200, { ...data, impact });
}

async function markFailed(supabase, assetId, message, { expectedStatus, noMuxAsset = false, expectedUpdatedAt } = {}) {
  let query = supabase
    .from(MEDIA_ASSETS_TABLE)
    .update({
      status: "failed",
      processing_error: message,
      updated_at: new Date().toISOString(),
    })
    .eq("id", assetId);
  if (expectedStatus) query = query.eq('status', expectedStatus);
  if (noMuxAsset) query = query.is('mux_asset_id', null);
  if (typeof expectedUpdatedAt === 'string') query = query.eq('updated_at', expectedUpdatedAt);
  const { error } = await query;
  if (error)
    console.error("[admin/media] failed status write failed:", error.code);
}

async function unpublishPosition(res, headers, db, body, adminId) {
  if (process.env.MEDIA_POSITION_UNPUBLISH_ENABLED !== 'true') {
    return reply(res, headers, 503, { error: 'Removing published positions is not available yet.' });
  }
  if (!['gallery', 'website'].includes(body.targetType) || !validMediaUuid(body.targetId)) {
    return reply(res, headers, 400, { error: 'Choose a valid position.' });
  }
  const column = body.targetType === 'gallery' ? 'gallery_slot_id' : 'website_slot_id';
  const table = body.targetType === 'gallery' ? MEDIA_GALLERY_SLOTS_TABLE : MEDIA_WEBSITE_SLOTS_TABLE;
  const target = await db.from(table).select('id').eq('id', body.targetId).maybeSingle();
  if (target.error) throw target.error;
  if (!target.data) return reply(res, headers, 404, { error: 'Position not found.' });
  const [current, references] = await Promise.all([
    db.from(MEDIA_ASSIGNMENTS_TABLE).select('asset_id,media_role').eq(column, body.targetId),
    db.from(MEDIA_REFERENCES_TABLE).select('reference_key,page_key,page_label,component_label')
      .eq(column, body.targetId).eq('active', true).order('sort_order'),
  ]);
  if (current.error || references.error) throw current.error || references.error;
  const expected = sortedAssignments(current.data || []);
  const impact = (references.data || []).map((row) => ({
    key: row.reference_key, pageKey: row.page_key, pageLabel: row.page_label, componentLabel: row.component_label,
  }));
  if (body.preview === true) return reply(res, headers, 200, { expected, impact });
  if (body.confirm !== true || !Array.isArray(body.expected) || body.expected.length > 2
    || body.expected.some((row) => !validMediaUuid(row?.assetId) || !['before', 'after', 'primary'].includes(row?.role))) {
    return reply(res, headers, 409, { error: 'Preview the affected pages before removing this position.' });
  }
  const result = await db.rpc('unpublish_media_position', {
    p_target_type: body.targetType, p_target_id: body.targetId,
    p_expected: sortedAssignments(body.expected), p_admin_id: adminId,
  });
  if (result.error) return reply(res, headers, result.error.code === '40001' ? 409 : 503, {
    error: result.error.code === '40001'
      ? 'This position changed. Review it again before removing it.'
      : 'Could not confirm removal. Refresh this position and check its history before trying again.',
  });
  return reply(res, headers, 200, { ...result.data, impact });
}
