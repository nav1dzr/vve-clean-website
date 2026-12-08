// Run in-memory, using an installed PGlite module path as the optional argument.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { WEBSITE_MEDIA_POSITIONS } from '../admin/shared/mediaWebsitePositions.js';

const { PGlite } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '@electric-sql/pglite');
const db = new PGlite();
const migration = name => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const anonymousView = () => rows('SELECT page_key, media_role, title FROM public_media_references() ORDER BY 1,2,3');
const refs = () => rows('SELECT reference_key FROM media_page_references ORDER BY reference_key');

try {
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE TABLE admin_users(id uuid PRIMARY KEY)');
  for (const name of [
    '20260902090000_add_crm_media_library', '20260908110000_media_publication',
    '20260913120000_media_completion_references', '20261105120000_media_position_unpublish',
    '20261117190000_complete_website_media_positions',
  ]) await db.exec(await migration(name));

  const [{ id: owner }] = await rows('INSERT INTO admin_users VALUES (gen_random_uuid()) RETURNING id');
  const addPhoto = async (stage, category) => (await rows(`INSERT INTO media_assets
    (media_type,status,original_filename,original_content_type,original_size_bytes,r2_key,title,alt_text,delivery_url,before_after,category)
    VALUES ('image','ready','fixture.jpg','image/jpeg',100,gen_random_uuid()::text,$1,'Fixture','https://example.invalid/fixture.jpg',$1,$2) RETURNING id`, [stage, category]))[0].id;
  const lead = await addPhoto('none', 'end-of-tenancy');
  const publish = (kind, slot, assignments) => db.query("SELECT publish_media_position($1,$2,$3::jsonb,'[]'::jsonb,$4)", [kind, slot, JSON.stringify(assignments), owner]);
  const openingSlot = (await rows("SELECT id FROM media_website_slots WHERE slot_key='service-end-of-tenancy-hero'"))[0].id;
  await publish('website', openingSlot, [{ assetId: lead, role: 'primary' }]);
  const previousHomeSlot = (await rows("SELECT id FROM media_website_slots WHERE slot_key='homepage-hero'"))[0].id;
  await publish('website', previousHomeSlot, [{ assetId: lead, role: 'primary' }]);
  const original = await anonymousView();
  const previousRefs = new Set((await refs()).map(row => row.reference_key));
  const setup = await migration('20261208090000_work_behind_media_positions');
  await db.exec(setup);
  assert.deepEqual(await anonymousView(), original, 'Registering positions must preserve all published photos.');
  const referenced = await refs();
  const added = referenced.filter(row => !previousRefs.has(row.reference_key));
  assert.ok(added.length > 0);
  assert.ok(added.some(row => row.reference_key === 'work-behind-homepage-work-behind-opening'));
  for (const { reference_key } of added) {
    const [target] = await rows(`SELECT r.*, w.slot_key, g.slot_code FROM media_page_references r
      LEFT JOIN media_website_slots w ON w.id=r.website_slot_id LEFT JOIN media_gallery_slots g ON g.id=r.gallery_slot_id WHERE reference_key=$1`, [reference_key]);
    const position = WEBSITE_MEDIA_POSITIONS.find(entry => entry.key === target.page_key);
    assert.ok(position, `Missing CRM catalogue position ${target.page_key}`);
    assert.equal(target.slot_key ?? target.slot_code, position.slotKey);
    assert.ok(position.pages.some(page => page.label === target.page_label && page.section === target.component_label));
    const isPair = position.kind === 'before_after';
    const assignments = isPair ? [
      { assetId: await addPhoto('after', position.category), role: 'after' },
      { assetId: await addPhoto('before', position.category), role: 'before' },
    ] : [{ assetId: lead, role: 'primary' }];
    const slot = target.gallery_slot_id ?? target.website_slot_id;
    await publish(position.targetType, slot, assignments);
    assert.equal((await anonymousView()).filter(row => row.page_key === position.key).length, assignments.length);
    await db.query('SELECT unpublish_media_position($1,$2,$3::jsonb,$4)', [position.targetType, slot, JSON.stringify(assignments), owner]);
    assert.deepEqual(await anonymousView(), original, `Removing ${position.key} changed an unrelated publication`);
  }
  await db.exec(setup);
  assert.deepEqual(await refs(), referenced, 'Rerunning registration must preserve every reference.');
  assert.deepEqual(await anonymousView(), original);
  console.log(`Passed independent publication and removal for ${added.length} references; original lead preserved and repeat setup is idempotent.`);
} finally {
  await db.close();
}
