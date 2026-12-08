/** Source catalogue for the generated CRM/public placement contract.
 * Read real website manifests here; never copy a second gallery image list.
 * Run node scripts/generateWebsiteMediaPositions.mjs after changing defaults.
 */
import { GALLERY_MEDIA, CARPET_FEATURED_BEFORE_AFTER, EOT_FEATURED_BEFORE_AFTER, type GalleryItem, type GalleryCategory } from './galleryMedia';
import { CARPET_PROCESS_VIDEO, CARPET_RESULT_VIDEOS } from './carpetMedia';
import { SOFA_BEFORE_AFTER, SOFA_FEATURE_VIDEO } from './sofaMedia';
import { HOMEPAGE_CURATED_PROOF } from './homepageProof';
import { CARPET_OPENING_PHOTO, HOME_COMPARISONS, MOVE_IN_PHOTOS, SOFA_OPENING_PHOTO, WB_PAIRS, WB_PHOTO, type WbStill } from './workBehindPhotos';
import { AREAS } from './areas';
import { getAreaShowcaseVideos } from './areaShowcase';
import { matchesNamedArea } from '../lib/areaMatch';
import { TEAM_MEMBERS } from './team';
import { buildersJobPhotos } from './afterBuildersPhotos';
import { EOT_OPENING_PHOTO, EOT_ROOM_DETAILS } from './eotOpeningPhotos';

export type WebsiteMediaPosition = {
  key: string; slotKey: string; targetType: 'website' | 'gallery'; kind: 'photo' | 'video' | 'before_after';
  category: GalleryCategory | 'property-services'; topicKey?: string; pageLabel: string; purposeLabel: string;
  description: string; defaultMedia: GalleryItem | null; fallbackService?: GalleryCategory; fallbackKey?: string;
  pages: { path: string; label: string; section: string; overriddenBy?: string }[];
};
const still = (id: string, src: string, alt: string, label = alt): GalleryItem => ({ type: 'photo', id, src, alt, label });
const identity = (item: GalleryItem) => item.type === 'before-after' ? `${item.before}|${item.after}` : item.src;
const services = [
  { category: 'carpet', topic: 'carpet', label: 'Carpet cleaning', path: '/carpet-cleaning-london', opening: still('carpet-hero', CARPET_OPENING_PHOTO.src, CARPET_OPENING_PHOTO.alt, CARPET_OPENING_PHOTO.caption) },
  { category: 'sofa-upholstery', topic: 'sofa', label: 'Sofa & upholstery', path: '/sofa-cleaning-london', opening: still('sofa-hero', SOFA_OPENING_PHOTO.src, SOFA_OPENING_PHOTO.alt, SOFA_OPENING_PHOTO.caption) },
  { category: 'end-of-tenancy', topic: 'end-of-tenancy', label: 'End of tenancy', path: '/end-of-tenancy-cleaning-london', opening: EOT_OPENING_PHOTO },
] as const;

export function createWebsiteMediaPositions(): WebsiteMediaPosition[] {
  const positions: WebsiteMediaPosition[] = [];
  const add = (position: WebsiteMediaPosition) => { positions.push(position); return position; };
  const named = (key: string, pageLabel: string, purposeLabel: string, path: string, category: WebsiteMediaPosition['category'], defaultMedia: GalleryItem | null, extra: Partial<WebsiteMediaPosition> = {}) => add({
    key, slotKey: key, targetType: 'website', kind: 'photo', category, pageLabel, purposeLabel,
    description: 'Replaces this photograph only. Removing the selection restores the built-in photograph, or hides the section when no default exists.',
    defaultMedia, pages: [{ path, label: pageLabel, section: purposeLabel }], ...extra,
  });
  for (const service of services) {
    const heroDescription = service.topic === 'sofa'
      ? 'Desktop opening photograph, shown in a wide crop. Phones and tablets show the seat comparison instead. A complete service opening pair can appear on both layouts.'
      : service.topic === 'carpet'
        ? 'Opening photograph in a 4:5 frame on phones, a 4:3 frame on tablets and a tall crop on desktop. Keep the main subject near the centre. Clearing the choice restores the first suitable service result or the website original.'
        : 'This named opening photo takes priority. When empty, the first suitable service result is used, then the built-in photograph.';
    named(`service-${service.topic}-hero`, service.label, 'Opening photograph', `${service.path}#main-content`, service.category, service.opening, { fallbackService: service.category, description: heroDescription });
    const cardPhoto = service.topic === 'carpet' ? WB_PHOTO.jobStairs : service.topic === 'sofa' ? WB_PHOTO.jobSofa : WB_PHOTO.jobOven;
    const cardKey = `homepage-service-${service.topic}`;
    const oldKey = `homepage-${service.topic}-image`;
    named(cardKey, 'Homepage', `Service card · ${service.label}`, '/#services', service.category, still(cardKey, cardPhoto.src, cardPhoto.alt, cardPhoto.caption),
      service.topic === 'carpet' ? {} : { fallbackKey: oldKey, fallbackService: service.category });
    if (service.topic === 'carpet') {
      // The previous carousel keeps its saved selection. The redesign starts with
      // the original responsive opening photo until staff choose its replacement.
      named('homepage-work-behind-opening', 'Homepage', 'Opening photograph', '/#cleaning-photos', service.category,
        still('home-opening', WB_PHOTO.heroWide.src, WB_PHOTO.heroWide.alt, WB_PHOTO.heroWide.caption));
    } else {
      // Keep existing published slideshow selections as a lower-priority source
      // for their service card. The inventory has one editable card per image.
      named(oldKey, 'Homepage', `Previous opening selection · ${service.label}`, '/#services', service.category, null,
        { pages: [{ path: '/#services', label: 'Homepage', section: `Service card · ${service.label} (if using the previous selection)`, overriddenBy: cardKey }] });
    }
  }
  for (const { position, photo } of EOT_ROOM_DETAILS)
    named(photo.id, 'End of tenancy', position, '/end-of-tenancy-cleaning-london#room-details', 'end-of-tenancy', photo);
  const equipment = still('equipment', '/gallery/van-equipment.webp', 'VVE Clean van and cleaning equipment');
  named('homepage-equipment-image', 'Homepage', 'The equipment we bring', '/#equipment', 'property-services', still('home-equipment', WB_PHOTO.van.src, WB_PHOTO.van.alt), { slotKey: 'homepage-equipment' });
  named('about-equipment-image', 'About', 'Our story', '/about#main-content', 'property-services', equipment);

  const homePhoto = (key: string, title: string, hash: string, category: WebsiteMediaPosition['category'], original: WbStill) =>
    named(key, 'Homepage', title, `/#${hash}`, category, still(key, original.src, original.alt, original.caption));
  homePhoto('homepage-carpet-before', 'Carpet progress · Before', 'work', 'carpet', WB_PHOTO.blueBefore);
  homePhoto('homepage-carpet-during', 'Carpet progress · During', 'work', 'carpet', WB_PHOTO.blueDuring);
  homePhoto('homepage-carpet-after', 'Carpet progress · After', 'work', 'carpet', WB_PHOTO.blueAfter);
  homePhoto('homepage-extraction-tank', 'Extraction tank', 'extraction-tank', 'sofa-upholstery', WB_PHOTO.wasteWater);
  homePhoto('homepage-service-office', 'Service card · Offices and communal areas', 'services', 'carpet', WB_PHOTO.jobOffice);
  for (const photo of MOVE_IN_PHOTOS) {
    named(photo.key, 'Move-in cleaning', `Opening photos · ${photo.caption}`, '/move-in-cleaning-london#main-content',
      photo.key === 'movein-carpet-photo' ? 'carpet' : 'property-services', still(photo.key, photo.src, photo.alt, photo.caption));
  }
  for (const name of Object.keys(HOME_COMPARISONS) as (keyof typeof HOME_COMPARISONS)[]) {
    const original = WB_PAIRS[name];
    const { sharedKey, topic } = HOME_COMPARISONS[name];
    const key = `homepage-comparison-${name}`;
    const label = `Before and after · ${original.title}`;
    add({ key, slotKey: `BUILTIN_HOME_COMPARISON_${name.toUpperCase()}`, targetType: 'gallery', kind: 'before_after',
      category: topic === 'sofa' ? 'sofa-upholstery' : topic, topicKey: topic, pageLabel: 'Homepage', purposeLabel: label,
      description: 'Choose two photographs from the same job for the homepage. Clearing this choice restores the shared comparison or the website original.',
      fallbackKey: sharedKey, defaultMedia: { type: 'before-after', id: key, label: original.title, before: original.before.src, after: original.after.src, beforeAlt: original.before.alt, afterAlt: original.after.alt },
      pages: [{ path: name === 'office' ? '/#commercial' : '/#gallery', label: 'Homepage', section: label }] });
  }
  const areas = AREAS.filter(area => area.coverageConfirmed !== false);
  for (const service of services) {
    const sectionItems = service.category === 'carpet'
      ? [...CARPET_FEATURED_BEFORE_AFTER, ...CARPET_RESULT_VIDEOS, ...(CARPET_PROCESS_VIDEO ? [CARPET_PROCESS_VIDEO] : [])]
      : service.category === 'sofa-upholstery' ? SOFA_BEFORE_AFTER : EOT_FEATURED_BEFORE_AFTER;
    for (const item of GALLERY_MEDIA[service.category]) {
      const kind = item.type === 'before-after' ? 'before_after' : item.type;
      const section = item.type === 'before-after' ? 'Before-and-after results' : item.type === 'video' ? 'Cleaning videos' : 'Job photographs';
      const key = `builtin-${service.category}-${item.id}`;
      const pages: WebsiteMediaPosition['pages'] = [{ path: `/gallery?category=${service.category}#gallery-collection`, label: 'Gallery', section: `${service.label} · ${section}` }];
      if (sectionItems.some(candidate => candidate.id === item.id)) {
        const anchor = item.id === CARPET_PROCESS_VIDEO?.id ? 'process' : 'results';
        pages.push({ path: `${service.path}#${anchor}`, label: service.label, section });
        if (service.category === 'carpet') pages.push({ path: `/how-we-clean-carpets#${anchor}`, label: 'How we clean carpets', section });
      }
      if (service.category === 'sofa-upholstery' && (item.type === 'before-after' || item.id === SOFA_FEATURE_VIDEO.id)) {
        const sectionId = item.type === 'video' ? 'extraction' : 'results';
        pages.push({ path: `/how-we-clean-sofas-upholstery#${sectionId}`, label: 'How we clean sofas', section });
      }
      const homeOverride = positions.find(position => position.fallbackKey === key);
      if (homeOverride) {
        const home = homeOverride.pages[0];
        pages.push({ ...home, section: `${home.section} (if using the shared comparison)`, overriddenBy: homeOverride.key });
      }
      if (item.id === SOFA_BEFORE_AFTER[0].id) {
        pages.push({ path: '/sofa-cleaning-london#main-content', label: 'Sofa & upholstery', section: 'Opening comparison on phones and tablets (when no service opening pair is shown)' });
      }
      if (item.id === 'carpet-office') {
        pages.push({ path: '/commercial-carpet-cleaning-london#main-content', label: 'Commercial carpet', section: 'Office carpet (if using the shared comparison)', overriddenBy: 'commercial-carpet-opening-comparison' });
        pages.push({ path: '/commercial#main-content', label: 'Commercial cleaning', section: 'Office carpet (if using the shared comparison)', overriddenBy: 'commercial-opening-comparison' });
      }
      for (const area of areas) {
        if (item.type === 'video' && getAreaShowcaseVideos(area.slug).some(video => video.src === item.src)) pages.push({ path: `/cleaning-${area.slug}#wba-videos`, label: 'Local area pages', section: `${area.name} · Cleaning in progress` });
        if (matchesNamedArea(item.location, area.name)) pages.push({ path: `/cleaning-${area.slug}#wba-proof`, label: 'Local area pages', section: `${area.name} · Tagged job` });
      }
      add({ key, slotKey: kind === 'before_after' ? `BUILTIN_${item.id.replace(/-/g, '_').toUpperCase()}` : key,
        targetType: kind === 'before_after' ? 'gallery' : 'website', kind, category: service.category, topicKey: service.topic,
        pageLabel: service.label, purposeLabel: item.label, defaultMedia: item, pages,
        description: kind === 'before_after' ? 'Replaces this complete comparison everywhere listed. Choose two photographs from the same job. Both sides are published together.' : 'Replaces this original website item everywhere listed, including its larger gallery view. Choose media that matches the purpose of this position.',
      });
    }
  }
  for (const pair of HOMEPAGE_CURATED_PROOF) {
    const media: GalleryItem = { ...pair, type: 'before-after' };
    if (positions.some(position => position.defaultMedia && identity(position.defaultMedia) === identity(media))) continue;
    const category = pair.service.includes('Carpet') ? 'carpet' : pair.service.includes('Upholstery') ? 'sofa-upholstery' : 'property-services';
    add({ key: `homepage-proof-${pair.id}`, slotKey: `BUILTIN_HOME_${pair.id.replace(/-/g, '_').toUpperCase()}`, targetType: 'gallery', kind: 'before_after', category, topicKey: category === 'sofa-upholstery' ? 'sofa' : category,
      pageLabel: 'Homepage', purposeLabel: `Before-and-after results · ${pair.service}`, defaultMedia: media, pages: [], description: 'Previous homepage selection. This position is no longer displayed on the redesigned site.' });
  }
  for (const [index, member] of TEAM_MEMBERS.entries()) if (member.photo) named(`about-team-${index + 1}`, 'About', `Our team · ${member.name}`, '/about#main-content', 'property-services', still(`team-${member.name}`, member.photo, member.name));
  const hero = buildersJobPhotos.hero;
  named('after-builders-hero', 'After builders', 'Opening photograph', '/after-builders-cleaning-london#main-content', 'property-services', hero?.src && hero.alt.trim() ? still('builders-hero', hero.src, hero.alt) : null);
  named('homepage-service-after-builders', 'Homepage', 'Service card · After builders', '/#services', 'property-services', null);
  const { before, after } = buildersJobPhotos;
  add({ key: 'after-builders-comparison', slotKey: 'BUILTIN_AFTER_BUILDERS', targetType: 'gallery', kind: 'before_after', category: 'property-services', topicKey: 'property-services', pageLabel: 'After builders', purposeLabel: 'Before and after the builders’ clean',
    defaultMedia: before?.src && after?.src && before.alt.trim() && after.alt.trim() ? { type: 'before-after', id: 'builders-comparison', label: 'Before and after the builders’ clean', before: before.src, after: after.src, beforeAlt: before.alt, afterAlt: after.alt } : null,
    pages: [{ path: '/after-builders-cleaning-london#builders-results', label: 'After builders', section: 'Before and after the builders’ clean' }], description: 'Hidden until a complete before-and-after pair is published. Both photographs must be from the same job.' });
  const officeComparison = CARPET_FEATURED_BEFORE_AFTER.find(pair => pair.id === 'carpet-office');
  for (const [key, pageLabel, path] of [
    ['commercial-opening-comparison', 'Commercial cleaning', '/commercial#main-content'],
    ['commercial-carpet-opening-comparison', 'Commercial carpet', '/commercial-carpet-cleaning-london#main-content'],
  ] as const) {
    named(key, pageLabel, 'Opening before and after', path, 'carpet', officeComparison ?? null, {
      kind: 'before_after', targetType: 'gallery', topicKey: 'carpet',
      slotKey: 'BUILTIN_' + key.replace(/-/g, '_').toUpperCase(),
      fallbackKey: 'builtin-carpet-carpet-office',
      description: 'Choose a pair from the same job for this page. Clearing the selection restores the shared office carpet comparison.',
    });
  }
  return positions;
}
