// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './api/_lib/fakeSupabase.js';
import { mediaAssetHandler } from '../api/_lib/mediaAssetActions.js';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), client: vi.fn() }));
vi.mock('../api/_lib/adminAuth.js', () => ({ verifyMediaAdminRequest: mocks.auth }));
vi.mock('../api/_lib/supabaseAdmin.js', () => ({ getMediaServiceClient: mocks.client }));

const id = '11111111-2222-3333-4444-555555555555';
const template = 'https://media.example.test/image/{width}/' + id + '.jpg';
const ready = { id, status: 'ready', media_type: 'image', delivery_url: template,
  r2_key: 'originals/' + id + '/source.jpg', title: 'Owner text', location_label: 'Private job location' };
const words = { title: 'A grey sofa', altText: 'A grey sofa stands beside a window.' };
const jpeg = () => new Response(Uint8Array.of(255,216,255,217), { headers: { 'content-type': 'image/jpeg' } });
const provider = (value = words) => Response.json({ status: 'completed', output: [
  { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify({kind:'photograph', ...value}) }] },
] });
const request = vi.fn();
async function run(asset = ready, extra = {}) {
  const db = createFakeSupabase({ media_assets: [asset] });
  mocks.client.mockReturnValue(db);
  const req = { method: 'POST', query: { id }, headers: {}, on(event, callback) {
    if (event === 'data') callback(Buffer.from(JSON.stringify({ action: 'draft-photo-caption', ...extra })));
    if (event === 'end') callback();
  } };
  const res = { writeHead(status) { this.status = status; }, end(data) { this.data = JSON.parse(data); } };
  await mediaAssetHandler(req, res);
  return res;
}
beforeEach(() => {
  request.mockReset();
  vi.stubGlobal('fetch', request);
  for (const [key, value] of Object.entries({ OPENAI_API_KEY: 'test-only', CLOUDFLARE_ACCOUNT_ID: 'demo',
    R2_BUCKET_NAME: 'demo', R2_ACCESS_KEY_ID: 'demo', R2_SECRET_ACCESS_KEY: 'demo',
    CLOUDFLARE_MEDIA_ORIGIN: 'https://media.example.test', VERCEL_ENV: 'preview',
    VVE_PREVIEW_R2_BUCKET_NAME: 'demo', VVE_PREVIEW_MEDIA_ORIGIN: 'https://media.example.test' })) vi.stubEnv(key, value);
  mocks.auth.mockResolvedValue({ ok: true, admin: { id } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('draft from a managed photo', () => {
  it('offers manual wording for an unclear image', async () => {
    request.mockResolvedValueOnce(jpeg()).mockResolvedValueOnce(provider({kind:'unclear',title:'',altText:''}));
    const response = await run();
    expect(response.status).toBe(422);
    expect(response.data.draft).toBeUndefined();
  });
  it('sends only the resized photo and returns editable text', async () => {
    request.mockResolvedValueOnce(jpeg()).mockResolvedValueOnce(provider());
    const asset = { ...ready };
    const res = await run(asset, { imageUrl: 'https://unexpected.example/unused' });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ draft: words });
    expect(asset.title).toBe('Owner text');
    expect(request.mock.calls[0][0]).toBe(template.replace('{width}', '768'));
    const [url, init] = request.mock.calls[1];
    expect(url).toBe('https://api.openai.com/v1/responses');
    const body = JSON.parse(init.body);
    expect(body.store).toBe(false);
    expect(body.input[0].content[0].image_url).toMatch(/^data:image\/jpeg;base64,/);
    expect(init.body).not.toContain('Private job location');
    expect(init.body).not.toContain(id);
  });
  it.each([{ media_type: 'video' }, { status: 'archived' }, { status: 'uploading' }])('requires a ready image', async fields => {
    expect((await run({ ...ready, ...fields })).status).toBe(409);
    expect(request).not.toHaveBeenCalled();
  });
  it('requires an authorised media admin and a configured key', async () => {
    mocks.auth.mockResolvedValueOnce({ ok: false, status: 403, error: 'Forbidden' });
    expect((await run()).status).toBe(403);
    vi.stubEnv('OPENAI_API_KEY', '');
    expect((await run()).status).toBe(503);
    expect(request).not.toHaveBeenCalled();
  });
  it('rejects a changed delivery URL or a mismatched original key', async () => {
    expect((await run({ ...ready, delivery_url: 'https://other.example/file' })).status).toBe(502);
    expect((await run({ ...ready, r2_key: 'originals/other/source.jpg' })).status).toBe(502);
    expect(request).not.toHaveBeenCalled();
  });
  it('keeps the preview media isolation check', async () => {
    vi.stubEnv('VVE_PREVIEW_MEDIA_ORIGIN', 'https://another.example.test');
    expect((await run()).status).toBe(503);
    expect(request).not.toHaveBeenCalled();
  });
  it('stops before the provider for an oversized preview', async () => {
    request.mockResolvedValueOnce(new Response(new Uint8Array(2 * 1024 * 1024 + 1), { headers: { 'content-type': 'image/jpeg' } }));
    expect((await run()).status).toBe(502);
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('returns a recoverable error for provider failures or malformed wording', async () => {
    for (const response of [new Response('private message', { status: 429 }), provider({ ...words, title: 'x'.repeat(121) }), Response.json({ status: 'incomplete' })]) {
      request.mockResolvedValueOnce(jpeg()).mockResolvedValueOnce(response);
      const res = await run();
      expect(res.status).toBe(502);
      expect(res.data.error).not.toContain('private message');
    }
  });
});
