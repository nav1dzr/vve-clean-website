// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleSamplePhoto } from '../api/_lib/samplePhotoPreview.js';
import { generatePhotoWording } from '../api/_lib/photoCaptionDraft.js';
vi.mock('../api/_lib/photoCaptionDraft.js', () => ({ generatePhotoWording: vi.fn() }));
const host = 'test-deployment.vercel.app';
const call = async (method = 'POST', headers = {}) => {
  const req = { method, headers: { host, origin: 'https://' + host, 'x-vve-photo-sample': '1', ...headers } };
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
  it('uses only the checked-in JPEG and reuses a successful response', async () => {
    const draft = { title: 'Test pattern', altText: 'A sample graphic.' };
    generatePhotoWording.mockResolvedValue({status:200,body:{draft}});
    const [a,b] = await Promise.all([call(),call()]);
    expect(a.body).toEqual({draft}); expect(b.status).toBe(200);
    expect(generatePhotoWording).toHaveBeenCalledTimes(1);
    expect([...generatePhotoWording.mock.calls[0][0].subarray(0,3)]).toEqual([255,216,255]);
  });
});
