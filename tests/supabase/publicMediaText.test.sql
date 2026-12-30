-- Run on a disposable media-only database with one synthetic administrator.
BEGIN;
DO $test$
DECLARE
  item text;
  admin_id uuid := (SELECT id FROM public.admin_users LIMIT 1);
  position_id uuid := (SELECT id FROM public.media_gallery_slots WHERE topic_key='carpet' AND slot_code='BA03');
  selected jsonb;
BEGIN
  FOREACH item IN ARRAY ARRAY[
    'Example @ example.test','example＠example.test','https://example.test/contact',
    'Flat #2','Apt. 12B','1a, Example Road','7 St James’s Mews','SW1A 1AA','EC1A1BB',
    '020.7946.0123','07700-900-123','+44 (0)20 7946 0123','Customer: Example','Door code: 1234'
  ] LOOP
    ASSERT NOT public.media_text_is_public(item), 'unsafe text accepted';
  END LOOP;
  FOREACH item IN ARRAY ARRAY['Three seats','3 bedroom house, N1','2 bedroom flat','Carpet in Angel, N1','Sofa & upholstery cleaning'] LOOP
    ASSERT public.media_text_is_public(item), 'safe text rejected';
  END LOOP;
  ASSERT NOT has_function_privilege('anon', 'public.media_text_is_public(text)', 'EXECUTE');
  ASSERT NOT has_function_privilege('authenticated', 'public.media_text_is_public(text)', 'EXECUTE');

  INSERT INTO public.media_assets
    (media_type,status,original_filename,original_content_type,original_size_bytes,r2_key,
     delivery_url,category,before_after,location_label,title,alt_text)
  SELECT 'image','ready','internal.jpg','image/jpeg',100,'fixture-'||stage,
    'https://images.example.test/fixture-'||stage,'carpet',stage,'vve-area/angel',
    CASE stage WHEN 'after' THEN 'Flat 7' ELSE 'Hall carpet' END, stage||' cleaning'
  FROM unnest(ARRAY['before','after']) AS stage;
  SELECT jsonb_agg(jsonb_build_object('assetId',id,'role',before_after))
    INTO selected FROM public.media_assets WHERE r2_key IN ('fixture-before','fixture-after');
  BEGIN
    PERFORM public.publish_media_position('gallery',position_id,selected,'[]',admin_id);
    RAISE EXCEPTION 'Private caption published';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  ASSERT NOT EXISTS (SELECT FROM public.media_assignments WHERE gallery_slot_id=position_id), 'partial assignment';
  ASSERT NOT EXISTS (SELECT FROM public.media_publication_history WHERE target_id=position_id), 'partial history';
  ASSERT NOT EXISTS (SELECT FROM public.media_assets WHERE r2_key LIKE 'fixture-%' AND website_visible), 'partial publication';
  UPDATE public.media_assets SET title='Finished hall' WHERE r2_key='fixture-after';
  PERFORM public.publish_media_position('gallery',position_id,selected,'[]',admin_id);
  BEGIN
    UPDATE public.media_assets SET alt_text='client@example.test' WHERE r2_key='fixture-before';
    RAISE EXCEPTION 'Private description saved on a published photo';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.media_assets SET title='020 7946 0123' WHERE r2_key='fixture-after';
    RAISE EXCEPTION 'Private after title saved on a published photo';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END
$test$;
SET LOCAL ROLE anon;
DO $test$
BEGIN
  ASSERT (SELECT count(*) FROM public.public_media_references()
    WHERE reference_key='gallery-carpet-ba03' AND title IN ('Hall carpet','Finished hall')) = 2;
  ASSERT (SELECT count(*) FROM public.public_area_media_references('angel') item
    WHERE item->>'reference_key'='gallery-carpet-ba03' AND item->>'alt_text' IN ('before cleaning','after cleaning')) = 2;
END
$test$;
ROLLBACK;
