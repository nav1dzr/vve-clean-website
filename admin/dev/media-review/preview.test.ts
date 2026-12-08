import { describe, expect, it } from 'vitest';
import { mediaPreviewOrigin } from '../../plugins/mediaPreviewOrigin';
import { WEBSITE_MEDIA_POSITIONS } from '../../shared/mediaWebsitePositions.js';
import type { MediaLibrary } from '../../src/types/media';
import { authFetch } from './mockFetch';

describe('paired website and CRM photo preview', () => {
  it('accepts a local or hosted preview origin only when explicitly enabled', () => {
    expect(mediaPreviewOrigin('http://127.0.0.1:8992', true)).toBe('http://127.0.0.1:8992');
    expect(mediaPreviewOrigin('https://candidate.vercel.app/', true)).toBe('https://candidate.vercel.app');
    expect(mediaPreviewOrigin('https://candidate.vercel.app/', false)).toBe('');
    expect(() => mediaPreviewOrigin('http://example.com', true)).toThrow();
    expect(() => mediaPreviewOrigin('https://example.com/path', true)).toThrow();
  });

  it('includes exactly one editable target for every registered position, without assigning sample photos to it', async () => {
    const library = await authFetch<MediaLibrary>('/api/search?mode=media');
    for (const position of WEBSITE_MEDIA_POSITIONS) {
      const matches = position.targetType === 'website'
        ? library.websiteSlots.filter(slot => slot.key === position.slotKey)
        : library.gallerySlots.filter(slot => slot.code === position.slotKey && slot.topicKey === position.topicKey);
      expect(matches, position.key).toHaveLength(1);
      expect(matches[0].assignments, position.key).toHaveLength(0);
    }
  });
});
