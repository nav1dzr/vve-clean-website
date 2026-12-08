import type { GalleryPhotoItem } from './galleryMedia';

// Both the customer page and the CRM inventory use these same originals.
export const EOT_OPENING_PHOTO: GalleryPhotoItem = {
  type: 'photo', id: 'service-end-of-tenancy-hero',
  src: '/images/work-behind/movein-kitchen-640.webp',
  alt: 'Black kitchen sink and drainer during an end of tenancy clean',
  label: 'Kitchen sink and drainer',
};

export const EOT_ROOM_DETAILS: { position: string; photo: GalleryPhotoItem }[] = [
  { position: 'Oven detail · desktop', photo: {
    type: 'photo', id: 'eot-opening-oven', src: '/images/work-behind/job-oven.webp',
    alt: 'Oven racks and door glass after cleaning', label: 'Oven, racks and glass',
  } },
  { position: 'Cupboard detail · desktop', photo: {
    type: 'photo', id: 'eot-opening-cupboard', src: '/images/work-behind/eot-cupboard.webp',
    alt: 'The cupboard under a kitchen sink before and after cleaning', label: 'Inside the cupboards',
  } },
  { position: 'Bathroom detail · desktop', photo: {
    type: 'photo', id: 'eot-opening-bathroom', src: '/images/work-behind/eot-shower.webp',
    alt: 'Shower screen and fittings over a bath after cleaning', label: 'Bathroom, descaled',
  } },
];
