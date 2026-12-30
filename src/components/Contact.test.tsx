import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import userEvent from '@testing-library/user-event';
import Contact from './Contact';
import { rememberEntry, resetAttributionMemory, setAdvertisingConsent, setConsentRecord } from '../lib/attribution';
import { ACCEPT_ALL_CATEGORIES, CONSENT_STORAGE_KEY, saveConsent } from '../lib/consent';
import { trackContactFormSubmitted } from '../lib/analytics';

vi.mock('../lib/analytics', () => ({ trackContactFormSubmitted: vi.fn(), trackFunnelStep: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) }));
});

afterEach(() => {
  setAdvertisingConsent(false);
  resetAttributionMemory();
  localStorage.removeItem(CONSENT_STORAGE_KEY);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const submit = () => screen.getByRole('button', { name: /send/i });

describe('Contact form — service selector', () => {
  it('offers the six services actually sold, plus an escape hatch', () => {
    render(<Contact />);

    const select = screen.getByLabelText(/service needed/i);
    const values = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);

    expect(values).toEqual([
      'Please choose (optional)',
      'End of tenancy cleaning',
      'Carpet cleaning',
      'Sofa & upholstery cleaning',
      'After builders cleaning',
      'Move-in deep clean',
      'Commercial cleaning',
      'Something else',
    ]);
  });

  it('is optional, so a visitor is never blocked by it', async () => {
    const user = userEvent.setup();
    render(<Contact />);

    await user.type(screen.getByLabelText(/full name/i), 'Jane Smith');
    await user.type(screen.getByLabelText(/email address/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/message/i), 'Please quote a two-bed flat.');
    await user.click(submit());

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const body = JSON.parse((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    expect(body.service).toBe('');
  });

  it('sends the chosen service to the API', async () => {
    const user = userEvent.setup();
    render(<Contact />);

    await user.type(screen.getByLabelText(/full name/i), 'Jane Smith');
    await user.type(screen.getByLabelText(/email address/i), 'jane@example.com');
    await user.selectOptions(screen.getByLabelText(/service needed/i), 'Carpet cleaning');
    await user.type(screen.getByLabelText(/message/i), 'Three rooms.');
    await user.click(submit());

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const body = JSON.parse((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    expect(body.service).toBe('Carpet cleaning');
  });

  it('has a programmatically associated label', () => {
    render(<Contact />);
    expect(screen.getByLabelText(/service needed/i).tagName).toBe('SELECT');
  });
});

describe('Contact form — entered information is preserved on failure', () => {
  it('holds the submit lock through acknowledgement and measures only the new server ID', async () => {
    let finish!: (value: unknown) => void;
    const id = '442025a3-ff9d-44b1-b828-7e917966d1b1';
    const json = vi.fn(() => new Promise(done => { finish = done; }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json }));
    rememberEntry('?gclid=ambiguous&wbraid=another', '/contact');
    setConsentRecord(saveConsent(ACCEPT_ALL_CATEGORIES, 'accepted_all'));
    const user = userEvent.setup();
    render(<Contact />);
    await user.type(screen.getByLabelText(/full name/i), 'Test Customer');
    await user.type(screen.getByLabelText(/email address/i), 'test@example.test');
    await user.type(screen.getByLabelText(/message/i), 'Please quote one room.');
    const form = submit().closest('form')!;
    fireEvent.submit(form);
    await waitFor(() => expect(json).toHaveBeenCalledOnce());
    expect(submit()).toBeDisabled();
    fireEvent.submit(form);
    finish({ ok: true, replayed: false, enquiryId: id });
    await screen.findByRole('heading', { name: 'Enquiry received' });
    expect(fetch).toHaveBeenCalledOnce();
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).attribution)
      .toMatchObject({ gclid: null, wbraid: null, measurement_consent: { advertising: true } });
    expect(trackContactFormSubmitted).toHaveBeenCalledExactlyOnceWith(id);
  });

  it('retains its request key after a lost response and sends the updated consent on retry', async () => {
    rememberEntry('?gclid=synthetic-contact-click', '/contact');
    setConsentRecord(saveConsent(ACCEPT_ALL_CATEGORIES, 'accepted_all'));
    const sendRequest = vi.fn().mockRejectedValueOnce(new TypeError('Response lost')).mockResolvedValueOnce({
      ok: true, json: async () => ({ ok: true, replayed: true, enquiryId: 'ae21325d-e86d-46dd-87bd-050b7b5b8e19' }),
    });
    vi.stubGlobal('fetch', sendRequest);
    const user = userEvent.setup();
    render(<Contact />);
    await user.type(screen.getByLabelText(/full name/i), 'Test Customer');
    await user.type(screen.getByLabelText(/email address/i), 'test@example.test');
    await user.type(screen.getByLabelText(/message/i), 'Please quote one room.');
    await user.click(submit());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    // Clearing a choice in another tab must be observed without a storage event.
    localStorage.removeItem(CONSENT_STORAGE_KEY);
    await user.click(submit());
    expect(await screen.findByRole('heading', { name: 'Enquiry received' })).toBeInTheDocument();
    expect(sendRequest).toHaveBeenCalledTimes(2);
    const [first, retry] = sendRequest.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(first.attribution).toMatchObject({ gclid: 'synthetic-contact-click', measurement_consent: { advertising: true } });
    expect(retry.attribution).toMatchObject({ gclid: null, measurement_consent: { advertising: false } });
    expect(first.requestKey).toMatch(/^[a-f0-9-]{36}$/i);
    expect(retry.requestKey).toBe(first.requestKey);
    expect(trackContactFormSubmitted).not.toHaveBeenCalled();
  });
  it('keeps every field when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const user = userEvent.setup();
    render(<Contact />);

    await user.type(screen.getByLabelText(/full name/i), 'Jane Smith');
    await user.type(screen.getByLabelText(/email address/i), 'jane@example.com');
    await user.selectOptions(screen.getByLabelText(/service needed/i), 'Carpet cleaning');
    await user.type(screen.getByLabelText(/message/i), 'Three rooms.');
    await user.click(submit());

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(/full name/i)).toHaveValue('Jane Smith');
    expect(screen.getByLabelText(/service needed/i)).toHaveValue('Carpet cleaning');
    expect(screen.getByLabelText(/message/i)).toHaveValue('Three rooms.');
  });
});

describe('Contact details', () => {
  it('describes the mobile service without publishing an office or inviting walk-ins', () => {
    const { container } = render(<Contact />);
    const text = container.textContent ?? '';
    expect(text).toMatch(/your property in East and North London by appointment/i);
    expect(text).not.toMatch(/registered office/i);
  });

  it('shows the confirmed Sunday hours', () => {
    const { container } = render(<Contact />);
    const text = container.textContent ?? '';

    expect(text).toMatch(/Sun:\s*10:00 AM – 3:00 PM/i);
    expect(text).not.toMatch(/Sun:\s*by request/i);
    expect(text).not.toMatch(/Sun:\s*Closed/i);
  });

  it('places the form before the information panel on mobile', () => {
    const { container } = render(<Contact />);
    const formPanel = container.querySelector('#contact-form');
    const infoPanel = formPanel?.previousElementSibling;

    expect(formPanel).toHaveClass('order-1', 'lg:order-2');
    expect(infoPanel).toHaveClass('order-2', 'lg:order-1');
  });

  it('offers click-to-call, email and WhatsApp', () => {
    render(<Contact />);

    expect(screen.getByRole('link', { name: /020 8050 2233/ })).toHaveAttribute('href', 'tel:02080502233');
    expect(screen.getByRole('link', { name: /contact@vveclean\.co\.uk/ }))
      .toHaveAttribute('href', 'mailto:contact@vveclean.co.uk');
    expect(
      screen.getAllByRole('link', { name: /whatsapp/i })[0].getAttribute('href'),
    ).toContain('wa.me/447845451111');
  });
});


describe('Contact form entry checks', () => {
  it('focuses a whitespace-only name without sending a request', async () => {
    const user = userEvent.setup();
    render(<Contact />);
    await user.type(screen.getByLabelText(/full name/i), '   ');
    await user.type(screen.getByLabelText(/email address/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/message/i), 'Three rooms.');
    await user.click(submit());
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/full name/i)).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your full name.');
  });

  it('keeps a short message for correction and does not send it', async () => {
    const user = userEvent.setup();
    render(<Contact />);
    await user.type(screen.getByLabelText(/full name/i), 'Jane Smith');
    await user.type(screen.getByLabelText(/email address/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/message/i), ' Hi ');
    await user.click(submit());
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/message/i)).toHaveValue(' Hi ');
    expect(screen.getByLabelText(/message/i)).toHaveFocus();
  });
});

describe('Contact startup protection', () => {
  it('does not accept typing or a native submission before client handlers attach', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToString(<Contact />);
    expect(host.querySelector('#contact-name')).toBeDisabled();
    expect(host.querySelector('button[type="submit"]')).toBeDisabled();
    expect(host.querySelector('fieldset')).toHaveAttribute('aria-busy', 'true');
  });

  it('enables the form after mounting and opens the policy without leaving the draft', () => {
    render(<Contact />);
    expect(screen.getByLabelText(/full name/i)).toBeEnabled();
    expect(submit()).toBeEnabled();
    const policy = screen.getByRole('link', { name: /read our privacy policy.*opens in a new tab/i });
    expect(policy).toHaveAttribute('target', '_blank');
    expect(policy).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
