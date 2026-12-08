import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { samplePhotoBuildEnabled } from '../../shared/samplePhotoPreview.js';
import { generatePhotoWording } from './photoCaptionDraft.js';

// Only a single checked-in synthetic image can be described. Website/CRM records
// and uploaded bytes are never available through this sample route.
let pendingSample;
async function generateSample() {
  const jpeg = await readFile(join(process.cwd(), 'tests/fixtures/media-upload-test/vve-media-test-photo.jpg'));
  return generatePhotoWording(jpeg, process.env.OPENAI_API_KEY, AbortSignal.timeout(16000));
}

export async function handleSamplePhoto(req, res) {
  function reply(status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' });
    return res.end(JSON.stringify(body));
  }
  const host = process.env.VERCEL_URL;
  if (!samplePhotoBuildEnabled(process.env) || !host?.endsWith('.vercel.app') || req.headers.host !== host) {
    return reply(404, { error: 'Sample unavailable.' });
  }
  if (req.method !== 'POST') return reply(405, { error: 'Use the sample photo button.' });
  if (req.headers.origin !== 'https://' + host || req.headers['x-vve-photo-sample'] !== '1') {
    return reply(403, { error: 'Open the protected sample preview to generate wording.' });
  }
  if (!process.env.OPENAI_API_KEY) return reply(503, { error: 'The preview key is missing.' });
  try {
    // Every viewer uses the same image. Reuse one successful answer per warm instance.
    pendingSample ??= generateSample();
    const result = await pendingSample;
    if (result.status !== 200) pendingSample = undefined;
    return reply(result.status, result.body);
  } catch {
    pendingSample = undefined;
    return reply(502, { error: 'Could not read the sample photograph.' });
  }
}
