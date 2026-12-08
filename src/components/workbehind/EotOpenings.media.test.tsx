import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { EOT_OPENING_PHOTO, EOT_ROOM_DETAILS } from '../../data/eotOpeningPhotos';
import { usePublishedReferences, type PublishedReference } from '../../lib/managedGalleryMedia';
import { EotOpening } from './EotOpenings';

vi.mock('../../lib/managedGalleryMedia', async original => ({
  ...await original<typeof import('../../lib/managedGalleryMedia')>(), usePublishedReferences: vi.fn(),
}));

function published(key: string): PublishedReference {
  return {
    reference_key: key, page_key: key, slot_code: key, slot_kind: 'website', media_type: 'image',
    page_label: 'End of tenancy', component_label: key, media_role: 'primary', source_type: 'website',
    sort_order: 1, topic_key: null, mux_playback_id: null, title: `Caption ${key}`, alt_text: `Description ${key}`,
    delivery_url: `https://media.example/${key}.jpg`,
  };
}

function open(references: PublishedReference[]) {
  vi.mocked(usePublishedReferences).mockReturnValue(references);
  return render(<MemoryRouter><EotOpening included={['Inside cupboards']} /></MemoryRouter>);
}

it('shows the real originals without a publication and keeps the phone checklist', () => {
  open([]);
  for (const photo of [EOT_OPENING_PHOTO, ...EOT_ROOM_DETAILS.map(detail => detail.photo)])
    expect(screen.getByRole('img', { name: photo.alt })).toHaveAttribute('src', photo.src);
  expect(screen.getByText('Inside cupboards')).toBeInTheDocument();
});

it('uses the published opening and independent room detail, restoring the original caption and photo if delivery fails', () => {
  const oven = EOT_ROOM_DETAILS[0].photo;
  open([published('end-of-tenancy-main-results'), published(EOT_OPENING_PHOTO.id), published(oven.id), published('homepage-end-of-tenancy-image')]);
  const lead = screen.getByAltText(`Description ${EOT_OPENING_PHOTO.id}`);
  expect(lead).toHaveAttribute('src', `https://media.example/${EOT_OPENING_PHOTO.id}.jpg`);
  expect(screen.getByText(`Caption ${oven.id}`)).toBeInTheDocument();
  expect(screen.getByAltText(EOT_ROOM_DETAILS[1].photo.alt)).toBeInTheDocument();
  const image = screen.getByAltText(`Description ${oven.id}`);
  fireEvent.error(image);
  const figure = screen.getByAltText(oven.alt).closest('figure')!;
  expect(within(figure).getByText(oven.label)).toBeInTheDocument();
  expect(screen.queryByText(`Caption ${oven.id}`)).toBeNull();
  fireEvent.error(lead);
  expect(screen.getByAltText(EOT_OPENING_PHOTO.alt)).toHaveAttribute('src', EOT_OPENING_PHOTO.src);
});
