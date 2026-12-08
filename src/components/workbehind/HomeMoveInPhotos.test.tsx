import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { CookieConsentProvider } from '../../context/CookieConsentContext';
import WorkBehindHomePage from '../../pages/WorkBehindHomePage';
import WorkBehindMoveInPage from '../../pages/WorkBehindMoveInPage';
import { usePublishedReferences, type PublishedReference } from '../../lib/managedGalleryMedia';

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
