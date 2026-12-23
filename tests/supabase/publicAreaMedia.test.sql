-- Disposable database only, with the CRM media migrations applied.
-- No real uploads. Roll back the fixture and all assignments.
BEGIN;
INSERT INTO public.media_assets (media_type,status,original_filename,original_content_type,original_size_bytes,r2_key,delivery_url,location_label,website_visible)
SELECT 'image','ready','internal.jpg','image/jpeg',100,tag,'https://images.example.test/' || tag,
       CASE tag WHEN 'legacy' THEN 'Angel, N1' WHEN 'other' THEN 'vve-area/islington'
                ELSE 'vve-area/angel' END, tag <> 'hidden'
FROM unnest(ARRAY['legacy','local','other','hidden','before','after']) AS tag;
INSERT INTO public.media_assignments (gallery_slot_id,asset_id,media_role)
SELECT slot.id, asset.id, v.role
FROM (VALUES ('PHOTO01','local','primary'),('PHOTO02','legacy','primary'),
             ('PHOTO03','other','primary'),('PHOTO04','hidden','primary'),('BA01','before','before')) AS v(code,tag,role)
JOIN public.media_assets asset ON asset.r2_key = v.tag
JOIN public.media_gallery_slots slot ON slot.slot_code = v.code AND slot.topic_key = 'carpet';

SET LOCAL ROLE anon;
DO $test$
BEGIN
  ASSERT (SELECT count(*) FROM public.public_area_media_references('angel')) = 1, 'Only one opt-in, fully published photo';
  ASSERT (SELECT count(*) FROM public.public_area_media_references('islington')) = 1, 'No postcode sharing';
  ASSERT (SELECT count(*) FROM public.public_area_media_references('N1')) = 0, 'Not a supported area';
  ASSERT (SELECT count(*) FROM public.public_area_media_references('highgate')) = 0, 'Unconfirmed area';
  ASSERT NOT EXISTS (SELECT 1 FROM public.public_area_media_references('angel') item WHERE item ?| ARRAY['r2_key','original_filename','location_label','asset_id']), 'No private fields';
END
$test$;
RESET ROLE;
INSERT INTO public.media_assignments (gallery_slot_id,asset_id,media_role)
SELECT slot.id, asset.id, 'after'
FROM public.media_assets asset CROSS JOIN public.media_gallery_slots slot
WHERE slot.slot_code = 'BA01' AND slot.topic_key = 'carpet' AND asset.r2_key = 'after';
DO $test$
BEGIN
  ASSERT (SELECT count(*) FROM public.public_area_media_references('angel')) = 3, 'Now includes the completed pair';
  UPDATE public.media_assets SET location_label = 'vve-area/islington' WHERE r2_key = 'after';
  ASSERT (SELECT count(*) FROM public.public_area_media_references('angel')) = 1, 'No mixed pair';
  UPDATE public.media_assets SET website_visible = false WHERE r2_key = 'local';
  ASSERT (SELECT count(*) FROM public.public_area_media_references('angel')) = 0, 'Withdrawing the original removes the local use';
END
$test$;
ROLLBACK;
