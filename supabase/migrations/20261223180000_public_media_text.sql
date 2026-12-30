BEGIN;

-- Mirrors admin/shared/publicMediaText.js. The gallery and the area feed
-- must enforce this before the response reaches an anonymous browser.
CREATE FUNCTION public.media_text_is_public(input_text text)
RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = ''
AS $guard$
  SELECT value !~* '@|https?://|\m(www\.|mailto:|tel:|wa\.me/)'
     AND value !~ '\d([[:space:]().+/–—-]*\d){7}'
     AND value !~* '\m(gir|[a-z]{1,2}\d[0-9a-z]?)[[:space:]-]*\d[a-z]{2}\M'
     AND value !~* '\m(flat|apartment|apt|unit|suite|house number)\.?\s*(no\.?\s*)?#?\s*\d+[a-z]?\M'
     AND value !~* '\m\d+[a-z]?[[:space:],]+(?!bed(room)?s?\M)([^[:space:],0-9]+[[:space:],]+){1,5}(road|rd|street|st|lane|ln|avenue|ave|close|drive|dr|way|square|place|house|court|gardens|terrace|mews|crescent|grove|park|walk|row|hill|green|rise|parade|boulevard)\M'
     AND value !~* '\m(customer|client|tenant|owner|contact)(\s+name)?\s*[:=]|\m(address|door code|key safe|entry code)\s*[:=]|\m(mr|mrs|miss|ms)\.?\s+[a-z]'
  FROM (SELECT translate(normalize(input_text, NFKC), U&'\200B\200C\200D\200E\200F\2060\FEFF', '') AS value) AS text_to_check
$guard$;
REVOKE ALL ON FUNCTION public.media_text_is_public(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.media_text_is_public(text) TO service_role;

-- publish_media_position sets website_visible inside the same transaction
-- as both assignments and history. This checks that write and every later
-- metadata edit. NOT VALID leaves old records available for private repair.
ALTER TABLE public.media_assets ADD CONSTRAINT media_public_text_guard
  CHECK (NOT website_visible OR
    (public.media_text_is_public(title) AND public.media_text_is_public(alt_text)))
  NOT VALID;

-- Suppress the whole comparison if one side is missing or unsafe, including
-- an unused title. public_area_media_references reads this projection too.
CREATE OR REPLACE FUNCTION public.public_media_references()
RETURNS TABLE (
  reference_key text, page_key text, page_label text, component_label text, sort_order integer,
  source_type text, topic_key text, slot_code text, slot_kind text, media_role text,
  media_type text, title text, alt_text text, delivery_url text, mux_playback_id text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $feed$
  WITH checked AS (
    SELECT r.reference_key, r.page_key, r.page_label, r.component_label, r.sort_order,
      CASE WHEN r.gallery_slot_id IS NOT NULL THEN 'gallery' ELSE 'website' END AS source_type,
      g.topic_key, coalesce(g.slot_code, w.slot_key) AS slot_code,
      coalesce(g.slot_kind, 'website') AS slot_kind, a.media_role,
      asset.media_type, asset.title, asset.alt_text, asset.delivery_url, asset.mux_playback_id,
      count(*) OVER placement AS parts,
      bool_and(public.media_text_is_public(asset.title) AND public.media_text_is_public(asset.alt_text)
        AND CASE WHEN g.slot_kind = 'before_after' THEN a.media_role IN ('before', 'after')
          ELSE a.media_role = 'primary' END) OVER placement AS safe
    FROM public.media_page_references AS r
    LEFT JOIN public.media_gallery_slots AS g ON g.id = r.gallery_slot_id
    LEFT JOIN public.media_website_slots AS w ON w.id = r.website_slot_id
    JOIN public.media_assignments AS a
      ON a.gallery_slot_id = r.gallery_slot_id OR a.website_slot_id = r.website_slot_id
    JOIN public.media_assets AS asset ON asset.id = a.asset_id
    WHERE r.active AND asset.status = 'ready' AND asset.website_visible
      AND public.media_text_is_public(r.page_label) AND public.media_text_is_public(r.component_label)
      AND ((asset.media_type = 'image' AND asset.delivery_url IS NOT NULL)
        OR (asset.media_type = 'video' AND asset.mux_playback_id IS NOT NULL))
    WINDOW placement AS (PARTITION BY r.id)
  )
  SELECT reference_key, page_key, page_label, component_label, sort_order,
    source_type, topic_key, slot_code, slot_kind, media_role, media_type,
    title, alt_text, delivery_url, mux_playback_id
  FROM checked
  WHERE safe AND parts = CASE WHEN slot_kind = 'before_after' THEN 2 ELSE 1 END
  ORDER BY page_key, sort_order, reference_key, media_role
$feed$;
REVOKE ALL ON FUNCTION public.public_media_references() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_media_references() TO anon, authenticated;

COMMIT;
