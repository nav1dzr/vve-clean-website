import { useState } from 'react';
import { authFetch } from '../../lib/authFetch';

type Wording = { title: string; altText: string };

export default function PhotoCaptionDraft({ assetId, busy, onUse }: {
  assetId: string;
  busy: boolean;
  onUse: (draft: Wording) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<Wording | null>(null);
  const [error, setError] = useState('');
  const button = 'mt-3 rounded-lg border border-sky-300 bg-white px-3 py-2 text-sm font-semibold text-navy-950 disabled:opacity-60';

  async function generate() {
    setLoading(true);
    setError('');
    setDraft(null);
    try {
      const result = await authFetch<{ draft: Wording }>('/api/search?resource=media&id=' + encodeURIComponent(assetId), {
        method: 'POST', body: JSON.stringify({ action: 'draft-photo-caption' }),
      });
      setDraft(result.draft);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not generate a photo description.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="Photo description assistant" className="mt-5 rounded-xl border border-sky-200 bg-white p-4">
      <h3 className="font-semibold text-navy-950">Describe this photo</h3>
      <p className="mt-1 text-sm text-navy-700">Generate sends a small copy of this photo to OpenAI. Choose a photo suitable for sharing, then check the suggested wording.</p>
      <button className={button} type="button" disabled={busy || loading} onClick={() => void generate()}>
        {loading ? 'Generating wording…' : 'Generate photo wording'}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
      {draft && <div aria-live="polite" className="mt-3 rounded-lg bg-sky-50 p-3 text-sm text-navy-950">
        <p><strong>Website title</strong> {draft.title}</p>
        <p className="mt-2"><strong>Alt text</strong> {draft.altText}</p>
        <button className={button} type="button" disabled={busy} onClick={() => { onUse(draft); setDraft(null); }}>
          Use this photo draft
        </button>
      </div>}
    </section>
  );
}
