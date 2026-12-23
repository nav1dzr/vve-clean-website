import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GalleryBeforeAfterItem, GalleryPhotoItem } from '../../data/galleryMedia';
import GalleryResultCard from './GalleryResultCard';
import { toLightboxPhotos } from './useLightbox';

vi.mock('virtual:eot-thumbnails', () => ({ default: {
  '/end_of_tenancy/before-after/shower_before.jpg': '/assets/eot-thumb-before.webp',
  '/end_of_tenancy/before-after/shower_after.jpg': '/assets/eot-thumb-after.webp',
  '/end_of_tenancy/gallery/1.jpg': '/assets/eot-thumb-sink.webp',
} }));

const pair: GalleryBeforeAfterItem = {
  type: 'before-after', id: 'shower', label: 'Shower',
  before: '/end_of_tenancy/before-after/shower_before.jpg', beforeAlt: 'Original screen',
  after: '/end_of_tenancy/before-after/shower_after.jpg', afterAlt: 'Clean screen',
};
const sink: GalleryPhotoItem = {
  type: 'photo', id: 'sink', label: 'Kitchen sink', alt: 'Sink',
  src: '/end_of_tenancy/gallery/1.jpg',
};

describe('End of tenancy gallery previews', () => {
  it('loads smaller copies in the cards and preserves the full photographs in the viewer', () => {
    const open = vi.fn();
    render(<>
      <GalleryResultCard category="end-of-tenancy" item={pair} onOpen={open} />
      <GalleryResultCard category="end-of-tenancy" item={sink} onOpen={open} />
    </>);
    expect(screen.getByAltText('Original screen')).toHaveAttribute('src', '/assets/eot-thumb-before.webp');
    expect(screen.getByAltText('Clean screen')).toHaveAttribute('src', '/assets/eot-thumb-after.webp');
    expect(screen.getByAltText('Sink')).toHaveAttribute('src', '/assets/eot-thumb-sink.webp');
    fireEvent.click(screen.getByAltText('Clean screen'));
    expect(open).toHaveBeenCalledWith('after', expect.any(HTMLButtonElement));
    expect(toLightboxPhotos([pair, sink]).map(photo => photo.src)).toEqual([
      '/end_of_tenancy/before-after/shower_before.jpg',
      '/end_of_tenancy/before-after/shower_after.jpg',
      '/end_of_tenancy/gallery/1.jpg',
    ]);
  });

  it('uses the exact source, leaving CRM replacements, responsive images and other categories alone', () => {
    const managed = 'https://media.example.test/end_of_tenancy/gallery/1.jpg';
    const props = { category: 'end-of-tenancy' as const, onOpen: vi.fn() };
    const { rerender } = render(<GalleryResultCard {...props} item={{ ...sink, src: managed }} />);
    expect(screen.getByAltText('Sink')).toHaveAttribute('src', managed);
    rerender(<GalleryResultCard {...props} item={{ ...pair, before: managed }} />);
    expect(screen.getByAltText('Original screen')).toHaveAttribute('src', managed);
    rerender(<GalleryResultCard {...props} item={{ ...sink, srcSet: managed + ' 640w' }} />);
    expect(screen.getByAltText('Sink')).toHaveAttribute('src', sink.src);
    expect(screen.getByAltText('Sink')).toHaveAttribute('srcset', managed + ' 640w');
    rerender(<GalleryResultCard {...props} item={sink} category="carpet" />);
    expect(screen.getByAltText('Sink')).toHaveAttribute('src', sink.src);
  });
});
