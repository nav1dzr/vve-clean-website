import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import PhotoCaptionDraft from '../src/components/media/PhotoCaptionDraft';
import sampleImage from '../tests/fixtures/media-upload-test/vve-media-test-photo.jpg';
import '../src/index.css';

type Wording = { title: string; altText: string };

async function requestDraft(): Promise<{ draft: Wording }> {
  const image = await fetch(sampleImage);
  if (!image.ok) throw new Error('Could not load the sample photo. Refresh the page and try again.');
  const response = await fetch('/api/search?resource=sample-photo-wording', {
    method: 'POST', headers: { 'X-VVE-Photo-Sample': '1', 'Content-Type': 'image/jpeg' },
    body: await image.blob(), signal: AbortSignal.timeout(25000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Could not generate photo wording.');
  return body;
}

function SamplePhotoEditor() {
  const [draft, setDraft] = useState<Wording | null>(null);
  return <main className="mx-auto max-w-3xl p-5">
    <h1 className="text-2xl font-semibold text-navy-950">CRM photo description preview</h1>
    <p className="my-3 text-sm text-navy-700">Try the CRM button on this test image. OpenAI generates the wording. Repeat clicks may reuse the same answer.</p>
    <img src={sampleImage} alt="VVE Clean synthetic test image" className="w-full rounded-xl border border-sky-200" style={{maxHeight: 280, objectFit: 'contain'}} />
    <PhotoCaptionDraft busy={false} requestDraft={requestDraft} onUse={setDraft} />
    {draft && <section aria-label="Edit the sample draft" className="mt-4 rounded-xl bg-white p-4">
      <label className="block font-semibold">Website title<input value={draft.title} maxLength={120}
        onChange={e=>setDraft({...draft, title:e.target.value})} className="mt-1 block w-full rounded-lg border p-2" /></label>
      <label className="mt-4 block font-semibold">Photo description<textarea value={draft.altText} maxLength={300}
        onChange={e=>setDraft({...draft, altText:e.target.value})} className="mt-1 block w-full rounded-lg border p-2" /></label>
      <p className="mt-3 text-sm text-navy-700">Edits stay on this sample page. In the CRM, Save details applies the wording to the selected photo.</p>
    </section>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<SamplePhotoEditor />);
