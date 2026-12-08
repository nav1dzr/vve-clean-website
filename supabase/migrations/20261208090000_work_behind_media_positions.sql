-- Registers empty positions for the redesigned pages. Assets and assignments are preserved.
BEGIN;

CREATE TEMP TABLE work_behind_positions (
  display_order integer NOT NULL,
  page_key text PRIMARY KEY,
  slot_key text NOT NULL,
  pair_topic text,
  page_label text NOT NULL,
  section_label text NOT NULL
) ON COMMIT DROP;

INSERT INTO work_behind_positions VALUES
  (401, 'eot-opening-oven', 'eot-opening-oven', NULL, 'End of tenancy', 'Oven detail · desktop'),
  (402, 'eot-opening-cupboard', 'eot-opening-cupboard', NULL, 'End of tenancy', 'Cupboard detail · desktop'),
  (403, 'eot-opening-bathroom', 'eot-opening-bathroom', NULL, 'End of tenancy', 'Bathroom detail · desktop'),
  (404, 'homepage-carpet-before', 'homepage-carpet-before', NULL, 'Homepage', 'Carpet progress · Before'),
  (405, 'homepage-carpet-during', 'homepage-carpet-during', NULL, 'Homepage', 'Carpet progress · During'),
  (406, 'homepage-carpet-after', 'homepage-carpet-after', NULL, 'Homepage', 'Carpet progress · After'),
  (407, 'homepage-extraction-tank', 'homepage-extraction-tank', NULL, 'Homepage', 'Extraction tank'),
  (408, 'homepage-service-office', 'homepage-service-office', NULL, 'Homepage', 'Service card · Offices and communal areas'),
  (409, 'movein-kitchen-photo', 'movein-kitchen-photo', NULL, 'Move-in cleaning', 'Opening photos · Kitchen'),
  (410, 'movein-bathroom-photo', 'movein-bathroom-photo', NULL, 'Move-in cleaning', 'Opening photos · Bathroom'),
  (411, 'movein-carpet-photo', 'movein-carpet-photo', NULL, 'Move-in cleaning', 'Opening photos · Carpets, if you add them'),
  (412, 'homepage-comparison-carpet', 'BUILTIN_HOME_COMPARISON_CARPET', 'carpet', 'Homepage', 'Before and after · Bedroom carpet'),
  (413, 'homepage-comparison-sofa', 'BUILTIN_HOME_COMPARISON_SOFA', 'sofa', 'Homepage', 'Before and after · Corner sofa'),
  (414, 'homepage-comparison-oven', 'BUILTIN_HOME_COMPARISON_OVEN', 'end-of-tenancy', 'Homepage', 'Before and after · Oven'),
  (415, 'homepage-comparison-shower', 'BUILTIN_HOME_COMPARISON_SHOWER', 'end-of-tenancy', 'Homepage', 'Before and after · Shower screen'),
  (416, 'homepage-comparison-office', 'BUILTIN_HOME_COMPARISON_OFFICE', 'carpet', 'Homepage', 'Before and after · Office carpet'),
  (417, 'commercial-opening-comparison', 'BUILTIN_COMMERCIAL_OPENING_COMPARISON', 'carpet', 'Commercial cleaning', 'Opening before and after'),
  (418, 'commercial-carpet-opening-comparison', 'BUILTIN_COMMERCIAL_CARPET_OPENING_COMPARISON', 'carpet', 'Commercial carpet', 'Opening before and after'),
  (419, 'homepage-work-behind-opening', 'homepage-work-behind-opening', NULL, 'Homepage', 'Opening photograph');

INSERT INTO public.media_website_slots (slot_key, page_label, purpose_label, description, sort_order, media_kind)
SELECT slot_key, page_label, section_label, 'Choose a photo for this position.', display_order, 'photo'
FROM work_behind_positions WHERE pair_topic IS NULL
ON CONFLICT (slot_key) DO NOTHING;

INSERT INTO public.media_gallery_slots (topic_key, slot_code, slot_kind, label, sort_order)
SELECT pair_topic, slot_key, 'before_after', section_label, display_order
FROM work_behind_positions WHERE pair_topic IS NOT NULL
ON CONFLICT (topic_key, slot_code) DO NOTHING;

INSERT INTO public.media_page_references
  (reference_key, page_key, page_label, component_label, gallery_slot_id, website_slot_id, sort_order)
SELECT 'work-behind-' || p.page_key, p.page_key, p.page_label, p.section_label, g.id, w.id, p.display_order
FROM work_behind_positions p
LEFT JOIN public.media_website_slots w ON p.pair_topic IS NULL AND w.slot_key = p.slot_key
LEFT JOIN public.media_gallery_slots g ON g.topic_key = p.pair_topic AND g.slot_code = p.slot_key
WHERE NOT EXISTS (
  SELECT 1 FROM public.media_page_references r
  WHERE r.page_key = p.page_key AND (r.website_slot_id = w.id OR r.gallery_slot_id = g.id)
)
ON CONFLICT (reference_key) DO NOTHING;

COMMIT;
