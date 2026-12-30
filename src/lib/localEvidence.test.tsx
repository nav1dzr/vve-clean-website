import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AreaProofSection from '../components/areas/AreaProofSection';
import RecentJobsByArea from '../components/gallery/RecentJobsByArea';
import { AREAS_BY_SLUG } from '../data/areas';
import { areaHasRealProof } from './areaProof';
import type { PublishedReference } from './managedGalleryMedia';
import { areaGalleryItems } from './useAreaGallery';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('./mediaSupabase', () => ({ mediaSupabase: { rpc } }));

const photo: PublishedReference = {
  reference_key: 'test-only', page_key: 'gallery-sofa', source_type: 'gallery',
  component_label: 'Sofa', page_label: 'Gallery', sort_order: 1, topic_key: 'sofa',
  slot_code: 'PHOTO01', slot_kind: 'photo', media_role: 'primary', media_type: 'image',
  title: 'Test only', alt_text: 'Synthetic sofa', delivery_url: '/test.jpg', mux_playback_id: null,
};

describe('local evidence', () => {
  it('never allows an empty or private note to unlock indexing or show to a customer', async () => {
    const unsafe = ['  ', 'Flat 8', '12 Example Road', 'N11AA', 'N1 1AA', '07000 000000', 'test@example.test'];
    expect(areaHasRealProof({ ...AREAS_BY_SLUG.angel, jobNotes: unsafe })).toBe(false);
    const note = 'Test only, 3 bedroom house, N1';
    expect(areaHasRealProof({ ...AREAS_BY_SLUG.angel, jobNotes: [note] })).toBe(true);
    expect(areaHasRealProof({ ...AREAS_BY_SLUG.highgate, jobNotes: [note] })).toBe(false);
    const { container } = render(<RecentJobsByArea areaName="Angel" jobNotes={[...unsafe, note]} section />);
    await act(async () => {});
    expect([...container.querySelectorAll('li')].map(el => el.textContent)).toEqual([note]);
  });

  it('excludes address-bearing alt text, unrelated placements and mixed or identical pairs', () => {
    const before = { ...photo, slot_kind: 'before_after', media_role: 'before' } as const;
    const after = { ...before, media_role: 'after', delivery_url: '/second.jpg' } as const;
    expect(areaGalleryItems([before, after])).toHaveLength(1);
    expect(areaGalleryItems([before, { ...after, alt_text: 'Test at Flat 8' }])).toEqual([]);
    expect(areaGalleryItems([before, { ...after, page_key: 'gallery-carpet' }])).toEqual([]);
    expect(areaGalleryItems([before, { ...after, delivery_url: before.delivery_url }])).toEqual([]);
    expect(areaGalleryItems([{ ...photo, page_key: 'gallery-preview' }])).toEqual([]);
    expect(areaGalleryItems([{ ...photo, title: 'Test N1 1AA' }])).toEqual([]);
    expect(areaGalleryItems([{ ...photo, slot_kind: 'video' }])).toEqual([]);
  });

  it('accepts a locally published video only with a playback resource', () => {
    const clip = { ...photo, slot_kind: 'video', media_type: 'video', delivery_url: null } as const;
    expect(areaGalleryItems([clip])).toEqual([]);
    expect(areaGalleryItems([{ ...clip, mux_playback_id: 'test-only' }])[0]).toMatchObject({
      type: 'video', playerUrl: 'https://player.mux.com/test-only',
    });
  });

  it('supports the first CRM job in the alternate area template and removes withdrawn evidence on focus', async () => {
    let published = true;
    rpc.mockImplementation(async name => ({
      data: published && name === 'public_area_media_references' ? [photo] : [],
    }));
    const { container } = render(<AreaProofSection area={AREAS_BY_SLUG.angel} />);
    expect(await screen.findByAltText('Synthetic sofa')).toBeInTheDocument();
    published = false;
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(container).toBeEmptyDOMElement();
  });
});
