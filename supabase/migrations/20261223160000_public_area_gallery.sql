-- Optional neighbourhood display for explicitly tagged, already published
-- gallery jobs. Existing free-text labels, postcodes and website placements
-- never opt in. No existing asset, position or media RPC is changed.
CREATE OR REPLACE FUNCTION public.public_area_media_references(area_slug text)
RETURNS SETOF jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH approved AS (
    SELECT r.reference_key
    FROM public.media_page_references AS r
    JOIN public.media_gallery_slots AS slot ON slot.id = r.gallery_slot_id
    JOIN public.media_assignments AS a ON a.gallery_slot_id = r.gallery_slot_id
    JOIN public.media_assets AS asset ON asset.id = a.asset_id
    WHERE r.active
      AND r.page_key IN ('gallery-end-of-tenancy', 'gallery-carpet', 'gallery-sofa', 'gallery-property-services')
      AND area_slug IN ('angel', 'bethnal-green', 'bow', 'camden', 'canary-wharf',
                        'dalston', 'finsbury-park', 'hackney', 'islington', 'shoreditch',
                        'stoke-newington', 'stratford', 'tottenham', 'walthamstow')
    GROUP BY r.reference_key, slot.slot_kind
    HAVING bool_and(asset.location_label = 'vve-area/' || area_slug
                    AND asset.status = 'ready' AND asset.website_visible
                    AND CASE WHEN slot.slot_kind = 'video'
                      THEN asset.media_type = 'video' AND asset.mux_playback_id IS NOT NULL
                      ELSE asset.media_type = 'image' AND asset.delivery_url IS NOT NULL END)
       AND CASE WHEN slot.slot_kind = 'before_after'
         THEN count(*) = 2 AND bool_and(a.media_role IN ('before', 'after'))
         ELSE count(*) = 1 AND bool_and(a.media_role = 'primary') END
  )
  -- The only returned data is from the existing public projection. Even
  -- before/after content is sourced there, never from private storage fields.
  SELECT to_jsonb(item)
  FROM public.public_media_references() AS item
  JOIN approved AS ok ON ok.reference_key = item.reference_key
  WHERE item.source_type = 'gallery'
  ORDER BY item.sort_order, item.reference_key, item.media_role
$$;

REVOKE ALL ON FUNCTION public.public_area_media_references(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_area_media_references(text) TO anon, authenticated;
