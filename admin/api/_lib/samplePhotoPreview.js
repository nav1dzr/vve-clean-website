import { createHash } from 'node:crypto';
import { samplePhotoBuildEnabled } from '../../shared/samplePhotoPreview.js';
import { generatePhotoWording } from './photoCaptionDraft.js';

// Pin this route to the exact checked-in preview JPEG. Never process other images.
const sampleHash = '5820abb483e3835200da82bc346829201803d991843f0726e0c259bd2413ec6e';
const sampleBytes = 81443;
let pendingSample;
async function readSample(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > sampleBytes) return null;
    chunks.push(chunk);
  }
  if (size !== sampleBytes) return null;
  const jpeg = Buffer.concat(chunks);
  return createHash('sha256').update(jpeg).digest('hex') === sampleHash ? jpeg : null;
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
    const jpeg = await readSample(req);
    if (!jpeg) return reply(400, { error: 'Only the displayed sample photo can be used in this preview.' });
    // Every viewer uses the same image. Reuse one successful answer per warm instance.
    pendingSample ??= generatePhotoWording(jpeg, process.env.OPENAI_API_KEY, AbortSignal.timeout(16000));
    const result = await pendingSample;
    if (result.status === 200 && result.kind !== 'graphic') {
      pendingSample = undefined;
      return reply(422, { error: 'The suggested wording did not match the sample graphic. Try again or write your own.' });
    }
    if (result.status !== 200) pendingSample = undefined;
    return reply(result.status, result.body);
  } catch {
    pendingSample = undefined;
    return reply(502, { error: 'Could not read the sample photograph.' });
  }
}
