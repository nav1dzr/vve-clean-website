import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StaticRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AREAS, AREAS_BY_SLUG, type AreaInfo } from '../data/areas';
import { AREA_GUIDES, localRoutes } from '../data/areaGuides';
import { calculateEotQuote, penceToDisplay as gbp } from '../data/pricing';
import { GOOGLE_READ_REVIEWS_LINK } from '../components/GoogleBrand';
import { CookieConsentProvider } from '../context/CookieConsentContext';
import { areaHasRealProof } from '../lib/areaProof';
import { areaGalleryItems } from '../lib/useAreaGallery';
import type { PublishedReference } from '../lib/managedGalleryMedia';
import AreaPage from './WorkBehindAreaPage';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../lib/mediaSupabase', () => ({ mediaSupabase: { rpc } }));

function page(area: AreaInfo) {
  return <StaticRouter location={'/cleaning-' + area.slug}><CookieConsentProvider>
    <AreaPage area={area} />
  </CookieConsentProvider></StaticRouter>;
}

const photo: PublishedReference = {
  reference_key: 'gallery-carpet-photo01', page_key: 'gallery-carpet', source_type: 'gallery',
  page_label: 'Carpet', component_label: 'Carpet photo', sort_order: 1, topic_key: 'carpet',
  slot_code: 'PHOTO01', slot_kind: 'photo', media_role: 'primary', media_type: 'image',
  title: 'Test result', alt_text: 'Test carpet', delivery_url: 'https://images.example.test/carpet.jpg',
  mux_playback_id: null,
};

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: [], error: null });
});

describe('the routed local page', () => {
  it.each(AREAS)('checks the published offer and schema in $name', area => {
    const el = document.createElement('div');
    el.innerHTML = renderToStaticMarkup(page(area));
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelector('h1')).toHaveTextContent(area.name);
    expect(el).toHaveTextContent(area.planningNote!);
    const cta = area.coverageConfirmed === false ? '/cleaning-highgate#postcode' : '/#quote';
    expect(el.querySelector('header .wb-top__cta')).toHaveAttribute('href', cta);
    expect(el.querySelector('.wb-dock a')).toHaveAttribute('href', cta);
    expect(el.querySelector('#wba-proof')).toBeNull();
    const graph = JSON.parse(el.querySelector('script')!.textContent!)['@graph'];
    expect(graph[0].itemListElement[1].item).toBe('https://www.vveclean.co.uk/cleaning-' + area.slug);
    if (area.coverageConfirmed === false) {
      expect(el.querySelector('#area-services')).toBeNull();
      expect(el.querySelector('.wba-example,.wba-street,#local-actions')).toBeNull();
      expect(el.querySelector('#postcode a[href="/contact#enquiry"]')).toBeTruthy();
      expect(graph.some((row: { '@type': string }) => row['@type'] === 'Service')).toBe(false);
    } else {
      const guide = AREA_GUIDES[area.slug];
      expect(el.querySelector('.wbs-open__sub')).toHaveTextContent(guide.lead);
      expect(el.querySelector('#local-actions .wb-link')).toHaveAttribute('href', localRoutes[guide.focus].to);
      expect(el.querySelector('.wba-street')).toHaveAttribute('aria-hidden', 'true');
      expect(el.querySelector('#postcode input')).toHaveAttribute('placeholder', `e.g. ${area.postcodes[0]}`);
      if (['islington', 'stratford'].includes(area.slug)) {
        expect(el.querySelector('.wba-quote a')).toHaveAttribute('href', GOOGLE_READ_REVIEWS_LINK);
        expect(el.querySelector('.wba-quote cite')).toHaveTextContent(area.name);
      } else expect(el.querySelector('.wba-quote')).toBeNull();
      expect([...el.querySelectorAll('.wba-codes li')].map(item => item.textContent)).toEqual(area.postcodes);
      expect(el.querySelector('.wbs-open__text a')).toHaveAttribute('href', '/#quote');
      expect([...el.querySelectorAll('#area-services a')].map(link => link.getAttribute('href'))).toEqual([
        '/end-of-tenancy-cleaning-london#quote', '/carpet-cleaning-london#quote-start',
        '/sofa-cleaning-london#quote-start', '/move-in-cleaning-london#quote-start',
        '/after-builders-cleaning-london#builders-quote', '/contact?service=commercial#enquiry',
      ]);
      expect(el.querySelector('#wba-videos')!.parentElement).toHaveTextContent('across London');
    }
  });

  it('keeps a distinct opening for every confirmed area', () => {
    const covered = AREAS.filter(area => area.coverageConfirmed !== false);
    expect(new Set(covered.map(area => AREA_GUIDES[area.slug].lead)).size).toBe(covered.length);
  });

  it.each(['islington', 'stratford', 'angel', 'bow'])('quotes a catalogue example separately from review evidence for %s', slug => {
    const el = document.createElement('div');
    el.innerHTML = renderToStaticMarkup(page(AREAS_BY_SLUG[slug]));
    const extraWcs = slug === 'stratford' ? 1 : 0;
    const quote = calculateEotQuote({ size: 'bed2', package: 'complete', isHouse: false, extraBathrooms: 0, extraWcs, rooms: [], carpetRoomIds: [] });
    expect(el.querySelector('.wba-example strong')).toHaveTextContent(gbp(quote.totalP));
    expect(el.querySelector('.wba-example')?.textContent?.includes('separate WC')).toBe(!!extraWcs);
    expect(el.querySelector('blockquote .wba-example')).toBeNull();
  });

  it('keeps search eligibility tied to verified build-time evidence', () => {
    expect(AREAS.filter(areaHasRealProof).map(a => a.slug)).toEqual(['islington', 'stratford']);
  });

  it('can show a first CRM job without any static photos, and never flashes it on another page', async () => {
    rpc.mockImplementation(async (name, args) => ({
      data: name === 'public_area_media_references' && args.area_slug === 'hackney' ? [photo] : [],
    }));
    const { rerender } = render(page(AREAS_BY_SLUG.hackney));
    expect(await screen.findByAltText('Test carpet')).toBeInTheDocument();
    expect(screen.getByText('Our work in Hackney')).toBeInTheDocument();
    rerender(page(AREAS_BY_SLUG.dalston));
    expect(screen.queryByAltText('Test carpet')).toBeNull();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('public_area_media_references', { area_slug: 'dalston' }));
    expect(screen.queryByText('Our work in Dalston')).toBeNull();
  });

  it('retains genuine notes without a blank photo grid on network failure', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    const { container } = render(page({ ...AREAS_BY_SLUG.bow, jobNotes: ['Example note for testing'] }));
    await act(async () => {});
    expect(screen.getByText('Example note for testing')).toBeInTheDocument();
    expect(container.querySelector('#wba-proof')!.parentElement!.querySelector('img')).toBeNull();
  });

  it('requires complete assigned pairs and removes repeated media', () => {
    const before = { ...photo, slot_kind: 'before_after', media_role: 'before' } as const;
    expect(areaGalleryItems([before])).toEqual([]);
    expect(areaGalleryItems([{ ...photo, source_type: 'website' }])).toEqual([]);
    expect(areaGalleryItems([photo, { ...photo, reference_key: 'duplicate' }])).toHaveLength(1);
    expect(areaGalleryItems([before, { ...before, media_role: 'after', delivery_url: '/other.jpg' }])[0].type).toBe('before-after');
  });

  it.each(['W5', 'SW2', 'SE1'])('invites an enquiry for %s without promising coverage', async postcode => {
    render(page(AREAS_BY_SLUG.hackney));
    await act(async () => {});
    const input = screen.getByLabelText('Check your postcode');
    fireEvent.change(input, { target: { value: postcode } });
    fireEvent.click(screen.getByText('Check'));
    expect(screen.getByText(/check availability for/)).toHaveTextContent(postcode);
    expect(screen.queryByText(/Yes, we cover/)).toBeNull();
    expect(screen.getByText('Ask about availability')).toHaveAttribute('href', '/contact#enquiry');
    fireEvent.change(input, { target: { value: 'E8' } });
    expect(screen.queryByText('Ask about availability')).toBeNull();
  });

  it('accepts compact postcodes and clears previous results when editing', async () => {
    render(page(AREAS_BY_SLUG.hackney));
    await act(async () => {});
    const input = screen.getByLabelText('Check your postcode');
    fireEvent.change(input, { target: { value: 'e81aa' } });
    fireEvent.click(screen.getByText('Check'));
    expect(screen.getByText(/Yes, we cover E8/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'E8-!' } });
    expect(screen.queryByText(/Yes, we cover E8/)).toBeNull();
    fireEvent.click(screen.getByText('Check'));
    expect(screen.getByText(/Enter a postcode district/)).toBeInTheDocument();
  });

  it('keeps Highgate availability-only and offers a WhatsApp draft after a valid full postcode', async () => {
    const { container } = render(page(AREAS_BY_SLUG.highgate));
    await act(async () => {});
    const link = screen.getByText('Check availability on WhatsApp');
    expect(link).toHaveAttribute('href', '#postcode');
    fireEvent.click(link);
    expect(screen.getByText(/Please type the full postcode/)).toBeInTheDocument();
    expect(screen.getByLabelText('Your full postcode')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Your full postcode'), { target: { value: 'n65ab' } });
    fireEvent.change(screen.getByLabelText('The service you need'), { target: { value: 'Carpet cleaning' } });
    expect(screen.queryByText(/Please type the full postcode/)).toBeNull();
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain('N6 5AB. Service: Carpet cleaning.');
    expect(container.querySelector('script')!.textContent).not.toContain('N6 5AB');
    fireEvent.change(screen.getByLabelText('Your full postcode'), { target: { value: 'bad' } });
    expect(link).toHaveAttribute('href', '#postcode');
    expect(rpc).not.toHaveBeenCalledWith('public_area_media_references', expect.anything());
  });
});
