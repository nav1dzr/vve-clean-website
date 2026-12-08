// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { handleSamplePhoto } from '../api/_lib/samplePhotoPreview.js';
import { generatePhotoWording } from '../api/_lib/photoCaptionDraft.js';
vi.mock('../api/_lib/photoCaptionDraft.js', () => ({ generatePhotoWording: vi.fn() }));
const host = 'test-deployment.vercel.app';
const jpeg = readFileSync('tests/fixtures/media-upload-test/vve-media-test-photo.jpg');
const call = async (method = 'POST', headers = {}, image = jpeg) => {
  const req = Object.assign(Readable.from([image]), { method, headers: { host, origin: 'https://' + host, 'x-vve-photo-sample': '1', ...headers } });
  const res = { writeHead(status) { this.status = status; }, end(body) { this.body = JSON.parse(body); } };
  await handleSamplePhoto(req, res);
  return res;
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('VERCEL_ENV','preview');
  vi.stubEnv('VERCEL_GIT_COMMIT_REF','codex/private-photo-descriptions-20261208');
  vi.stubEnv('VVE_SAMPLE_PHOTO_ENABLED','true');
  vi.stubEnv('VERCEL_URL',host);
  vi.stubEnv('OPENAI_API_KEY','test-only');
});
afterEach(() => vi.unstubAllEnvs());
describe('fixed image on the protected preview', () => {
  it.each([['VERCEL_ENV','production'],['VERCEL_GIT_COMMIT_REF','some-other-branch'],['VVE_SAMPLE_PHOTO_ENABLED','']])('keeps unrelated environments disabled', async (key,value) => {
    vi.stubEnv(key,value);
    expect((await call()).status).toBe(404);
    expect(generatePhotoWording).not.toHaveBeenCalled();
  });
  it('requires the immutable host and an explicit same-origin button request', async () => {
    expect((await call('POST',{host:'crm.example.com'})).status).toBe(404);
    expect((await call('GET')).status).toBe(405);
    expect((await call('POST',{origin:'https://another.example'})).status).toBe(403);
    expect((await call('POST',{'x-vve-photo-sample':''})).status).toBe(403);
    expect(generatePhotoWording).not.toHaveBeenCalled();
  });
  it('discards a scene description for the known graphic', async () => {
    generatePhotoWording.mockResolvedValueOnce({status:200,kind:'photograph',body:{draft:{title:'Tools',altText:'A bucket.'}}});
    const response = await call();
    expect(response.status).toBe(422);
    expect(response.body.draft).toBeUndefined();
  });
  it('uses only the checked-in JPEG and reuses a successful response', async () => {
    const draft = { title: 'Test pattern', altText: 'A sample graphic.' };
    generatePhotoWording.mockResolvedValue({status:200,kind:'graphic',body:{draft}});
    const [a,b] = await Promise.all([call(),call()]);
    expect(a.body).toEqual({draft}); expect(b.status).toBe(200);
    expect(generatePhotoWording).toHaveBeenCalledTimes(1);
    expect([...generatePhotoWording.mock.calls[0][0].subarray(0,3)]).toEqual([255,216,255]);
  });
  it('rejects a different image even when its size matches the fixture', async () => {
    expect((await call('POST',{},Buffer.alloc(jpeg.length))).status).toBe(400);
    expect((await call('POST',{},Buffer.alloc(jpeg.length + 1))).status).toBe(400);
    expect(generatePhotoWording).not.toHaveBeenCalled();
  });
});
