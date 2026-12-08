import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CookieConsentProvider } from '../../context/CookieConsentContext';
import WorkBehindHomePage from '../../pages/WorkBehindHomePage';
import WorkBehindMoveInPage from '../../pages/WorkBehindMoveInPage';
import { usePublishedReferences, type PublishedReference } from '../../lib/managedGalleryMedia';
import { WB_PHOTO } from '../../data/workBehindPhotos';

vi.mock('../../lib/managedGalleryMedia', async original => ({
  ...await original<typeof import('../../lib/managedGalleryMedia')>(), usePublishedReferences: vi.fn(),
}));

function photo(key: string, role: 'primary' | 'before' | 'after' = 'primary'): PublishedReference {
  return { page_key: key, reference_key: key, slot_code: key, component_label: key, page_label: 'Website photo',
    source_type: role === 'primary' ? 'website' : 'gallery', slot_kind: role === 'primary' ? 'website' : 'before_after',
    media_role: role, media_type: 'image', topic_key: null, sort_order: 0, mux_playback_id: null,
    delivery_url: `https://media.example/${key}-${role}.jpg`, title: `Caption ${key}`, alt_text: `Description ${key} ${role}` };
}

function page(component: React.ReactElement, rows: PublishedReference[]) {
  vi.mocked(usePublishedReferences).mockReturnValue(rows);
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(<StaticRouter location="/"><CookieConsentProvider>{component}</CookieConsentProvider></StaticRouter>);
  return container;
}

it('starts with the responsive concept opening and accepts the same photo only when published to the new position', () => {
  const old = photo('homepage-hero-image');
  const selection = { ...photo('homepage-work-behind-opening'), delivery_url: old.delivery_url };
  const selector = '#cleaning-photos figure';
  const defaultFigure = page(<WorkBehindHomePage />, [old]).querySelector(selector)!;
  expect(defaultFigure.querySelector('img')).toHaveAttribute('src', WB_PHOTO.heroWide.src);
  expect(defaultFigure.querySelector('source')).toHaveAttribute('srcset', WB_PHOTO.heroPhone);
  const defaultCaption = defaultFigure.querySelector('figcaption')!.textContent;
  vi.mocked(usePublishedReferences).mockReturnValue([old, selection]);
  const view = render(<StaticRouter location="/"><CookieConsentProvider><WorkBehindHomePage /></CookieConsentProvider></StaticRouter>);
  const figure = view.container.querySelector(selector)!;
  const img = figure.querySelector('img')!;
  expect(img).toHaveAttribute('src', selection.delivery_url);
  expect(img).toHaveAttribute('alt', selection.alt_text);
  expect(figure.querySelector('source')).toBeNull();
  expect(figure.querySelector('figcaption')).toHaveTextContent(selection.title);
  fireEvent.error(img);
  expect(img).toHaveAttribute('src', WB_PHOTO.heroWide.src);
  expect(figure.querySelector('source')).toHaveAttribute('srcset', WB_PHOTO.heroPhone);
  expect(figure.querySelector('figcaption')!.textContent).toBe(defaultCaption);
});

it('uses the card-only caption and published homepage comparison before the shared result', () => {
  const local = 'homepage-comparison-office';
  const shared = 'builtin-carpet-carpet-office';
  const rows = [photo(local, 'before'), photo(local, 'after'), photo(shared, 'before'), photo(shared, 'after'), photo('homepage-service-carpet')];
  const homepage = page(<WorkBehindHomePage />, rows);
  expect(homepage.querySelector('#services')).toHaveTextContent('Caption homepage-service-carpet');
  expect(homepage.querySelector('#commercial img')?.getAttribute('src')).toContain(local);
  const incomplete = page(<WorkBehindHomePage />, rows.filter(row => row.page_key !== local || row.media_role === 'before'));
  expect(incomplete.querySelector('#commercial img')?.getAttribute('src')).toContain(shared);
});

it('publishes a Move-in bathroom image without changing the other two room photos', () => {
  const movein = page(<WorkBehindMoveInPage />, [photo('movein-bathroom-photo'), photo('service-end-of-tenancy-hero')]);
  const images = [...movein.querySelectorAll<HTMLImageElement>('.wbs-strip img')];
  expect(images.map(image => image.getAttribute('src'))).toEqual(['/images/work-behind/movein-kitchen-640.webp', 'https://media.example/movein-bathroom-photo-primary.jpg', '/images/work-behind/carpet-lane-480.webp']);
  expect(images[1].closest('li')).toHaveTextContent('Caption movein-bathroom-photo');
});
