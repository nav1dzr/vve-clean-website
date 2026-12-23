import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EotQuoteWizard, { type EotBookingResult } from './EotQuoteWizard';
import {
  EOT_PRICES_P, EOT_EXTRA_BATH_P, EOT_EXTRA_WC_P, CARPET_ITEM_PRICES_P,
} from '../data/pricing';

const existingTailoredQuote: EotBookingResult['quoteConfig'] = {
  service: 'deep', deepService: 'end_of_tenancy', deepSize: 'bed2', deepBaths: 1, deepWcs: 0, isHouse: false,
  eotPackage: 'tailored',
  tailoredAddOns: { microwaveInside: false, fridgeFreezerInside: false, extraFridgeFreezers: 0, dishwasherInside: false, washingMachineInside: false, cupboards: false },
  addOnCounts: {}, rooms: [], carpetRoomIds: [], windowSize: 'small', gutterType: 'terraced', officeHours: 2, condition: 'normal',
};

// Keep the existing journey coverage on an explicit restored two-bed Tailored
// selection. Fresh visits and their new property-selection gate are tested below.
function renderWizard(onBook = vi.fn()) {
  const utils = render(<EotQuoteWizard onBook={onBook} restoreConfig={existingTailoredQuote} />);
  return { onBook, ...utils };
}

function footerTotal() {
  return screen.getByTestId('footer-total');
}
function readFooterTotal() {
  return Number(footerTotal().textContent!.replace('£', '').replace(/,/g, ''));
}
async function next(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /^Continue$/ }));
}
async function toStep2(user: ReturnType<typeof userEvent.setup>) {
  await next(user); // property → package
}
async function toStep3(user: ReturnType<typeof userEvent.setup>) {
  await toStep2(user);
  await next(user); // package → floor care
}
async function toStep4(user: ReturnType<typeof userEvent.setup>) {
  await toStep3(user);
  await next(user); // floor care → add-ons & review
}

const flatBed2Cheapest = Math.min(EOT_PRICES_P.flat.bed2.complete, EOT_PRICES_P.flat.bed2.tailored) / 100;

describe('EotQuoteWizard — header progress tracker', () => {
  it('lets customers edit a completed section without skipping validation or losing their selections', async () => {
    const user = userEvent.setup();
    renderWizard();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    await toStep4(user);
    await user.click(screen.getByRole('button', { name: 'Edit property' }));
    expect(screen.getByRole('button', { name: '2 beds' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Edit floor care' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Increase separate WCs' }));
    await toStep4(user);
    const charges = screen.getByLabelText('Cleaning price breakdown');
    expect(charges).toHaveTextContent('Tailored clean');
    expect(charges).toHaveTextContent(`Separate WCs£${EOT_EXTRA_WC_P / 100}`);
    expect(screen.getByTestId('final-total')).toHaveTextContent(`£${(EOT_PRICES_P.flat.bed2.tailored + EOT_EXTRA_WC_P) / 100}`);
  });

  it('shows a connected four-step tracker with Property/Package/Floor care/Review labels', () => {
    renderWizard();
    expect(screen.getByText('Property')).toBeInTheDocument();
    expect(screen.getByText('Package')).toBeInTheDocument();
    expect(screen.getByText('Floor care')).toBeInTheDocument();
    expect(screen.getByText('Review')).toBeInTheDocument();
  });

  it('marks the current step distinctly from done/upcoming (not colour alone — aria-current + icon)', async () => {
    const user = userEvent.setup();
    renderWizard();
    const list = screen.getAllByRole('listitem');
    expect(within(list[0]).getByText('1')).toBeInTheDocument();
    await next(user);
    // Step 1's circle is now "done" and shows a check icon instead of "1".
    expect(within(list[0]).queryByText('1')).not.toBeInTheDocument();
  });
});

describe('EotQuoteWizard — Step 1: Property (no pricing breakdown shown)', () => {
  it('shows only property type, size, bathroom/WC counters, the 5+ card and a single bottom bar', () => {
    renderWizard();
    expect(screen.getByText('What type of property is it?')).toBeInTheDocument();
    expect(screen.getByText('Property size')).toBeInTheDocument();
    expect(screen.getByText('Full bathrooms')).toBeInTheDocument();
    expect(screen.getByText('Separate WCs')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^5\+ bedrooms/ })).toBeInTheDocument();
    // No per-size prices, no adjustment text, no intermediate Tailored/Complete panel.
    expect(screen.queryByText(/from £/)).not.toBeInTheDocument();
    expect(screen.queryByText(/extra bathroom/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tailored from/)).not.toBeInTheDocument();
  });

  it('the bottom bar shows the restored selection total and property summary', () => {
    renderWizard();
    expect(screen.getByText('Current total')).toBeInTheDocument();
    expect(footerTotal()).toHaveTextContent(`£${flatBed2Cheapest}`);
    expect(screen.getByText('2-bed flat · 1 bathroom')).toBeInTheDocument();
  });

  it('keeps 5+ bedrooms inside the property-size selector, before bathroom and WC controls', () => {
    renderWizard();
    const sizeOptions = screen.getByTestId('property-size-options');
    const fivePlus = screen.getByRole('button', { name: /^5\+ bedrooms/ });
    const bathroomHeading = screen.getByText('Full bathrooms');
    expect(sizeOptions).toContainElement(fivePlus);
    expect(sizeOptions.compareDocumentPosition(bathroomHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('bathroom/WC changes update the bottom bar even though nothing is itemised on this step', async () => {
    const user = userEvent.setup();
    renderWizard();
    const before = readFooterTotal();
    await user.click(screen.getByRole('button', { name: /Increase full bathrooms/ }));
    expect(readFooterTotal()).toBe(before + EOT_EXTRA_BATH_P / 100);
    expect(screen.queryByText(/extra bathroom/)).not.toBeInTheDocument();
  });

  it('house/maisonette uses its own explicit price, not a flat + blanket adjustment', async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(screen.getByRole('button', { name: 'House / Maisonette' }));
    const houseCheapest = Math.min(EOT_PRICES_P.house.bed2!.complete, EOT_PRICES_P.house.bed2!.tailored) / 100;
    expect(footerTotal()).toHaveTextContent(`£${houseCheapest}`);
    expect(houseCheapest).not.toBe(flatBed2Cheapest + 30); // never the old "flat + £30" formula
  });

  it('house/maisonette never offers a studio — it is not in the explicit price matrix', async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(screen.getByRole('button', { name: 'Studio' }));
    await user.click(screen.getByRole('button', { name: 'House / Maisonette' }));
    expect(screen.queryByRole('button', { name: 'Studio' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^1 bed/ })).toHaveClass('border-royal-500'); // auto-corrected away from the now-invalid studio
  });

  it('the 5+ bedrooms card is active (not disabled) and offers WhatsApp and a request-a-quote action', async () => {
    const user = userEvent.setup();
    renderWizard();
    const card = screen.getByRole('button', { name: /^5\+ bedrooms/ });
    expect(card).not.toBeDisabled();
    await user.click(card);
    expect(screen.getByText('Large properties are quoted individually')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /WhatsApp us/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Request a quote/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Continue$/ })).toBeDisabled();
  });
});

describe('EotQuoteWizard — Step 2: Choose your cleaning package', () => {
  it('shows both cards with correct, distinct prices', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    expect(screen.getByText('Complete Clean')).toBeInTheDocument();
    expect(screen.getByText('Tailored Checklist Clean')).toBeInTheDocument();
    expect(screen.getByTestId('complete-price')).toHaveTextContent(`£${EOT_PRICES_P.flat.bed2.complete / 100}`);
    expect(screen.getByTestId('tailored-price')).toHaveTextContent(`£${EOT_PRICES_P.flat.bed2.tailored / 100}`);
  });

  it('shows Complete first while keeping the restored Tailored choice selected', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    const group = screen.getByRole('group', { name: 'Cleaning package' });
    const packageButtons = within(group).getAllByRole('button').filter((button) =>
      /Tailored Checklist Clean|Complete Clean/.test(button.textContent ?? ''),
    );
    expect(packageButtons[0]).toHaveTextContent('Complete Clean');
    expect(packageButtons[1]).toHaveTextContent('Tailored Checklist Clean');
    expect(packageButtons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(packageButtons[1]).toHaveAttribute('aria-pressed', 'true');
  });

  it('Complete mentions microwave, fridge/freezer, dishwasher and washing-machine interiors', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    expect(screen.getByText(/Microwave, fridge\/freezer, dishwasher and washing-machine interiors/)).toBeInTheDocument();
  });

  it('Tailored states the oven is included and other appliance interiors are optional', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    expect(screen.getByText(/One standard oven, hob, grill and extractor clean/)).toBeInTheDocument();
    expect(screen.getByText(/Other appliance and storage interiors are optional/)).toBeInTheDocument();
  });

  it('longer inclusion lists are in an accessible expand/collapse section', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    const detailsList = screen.getAllByText('See full details');
    expect(detailsList.length).toBe(2);
    expect(screen.getByText('Not included')).not.toBeVisible();
    await user.click(detailsList[0]);
    expect(screen.getByText('Not included')).toBeVisible();
  });

  it('selecting Tailored keeps the selection obvious — no automatic switch to a different flow', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    await user.click(screen.getByText('Complete Clean'));
    await user.click(screen.getByText('Tailored Checklist Clean'));
    expect(screen.getByText('Tailored Checklist Clean').closest('button')).toHaveClass('border-royal-500');
    expect(footerTotal()).toHaveTextContent(`£${EOT_PRICES_P.flat.bed2.tailored / 100}`);
  });
});

describe('EotQuoteWizard — Step 3: Floor care (standard choices first)', () => {
  it('shows Standard and hard floors first, with Professional carpet steam cleaning underneath', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    const buttons = screen.getAllByRole('button').filter((b) =>
      /Professional carpet steam cleaning|Standard floor care|No carpeted areas/.test(b.textContent ?? ''));
    expect(buttons[0]).toHaveTextContent('Standard floor care');
    expect(buttons[1]).toHaveTextContent('No carpeted areas');
    expect(buttons[2]).toHaveTextContent('Professional carpet steam cleaning');
  });

  it('Standard is selected by default while Professional remains an optional upgrade', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    expect(screen.getByText('Popular')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Standard floor care/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ })).not.toHaveClass('border-royal-500');
    expect(footerTotal()).toHaveTextContent(`£${EOT_PRICES_P.flat.bed2.tailored / 100}`);
    expect(screen.getByText('See the price for your selected carpet areas')).toBeInTheDocument();
    expect(screen.queryByText(/50%/i)).not.toBeInTheDocument();
  });

  it('choosing Professional still offers whole-property and manual carpet selection', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    expect(screen.getByText('Whole-property carpet cleaning')).toBeInTheDocument();
    expect(screen.getByText('Choose areas individually')).toBeInTheDocument();
  });

  it('the 50% reduction applies only to the carpet subtotal, never to the EOT package price', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    await user.click(screen.getByText('Choose areas individually').closest('button')!);
    for (let i = 0; i < 4; i++) {
      await user.click(screen.getByRole('button', { name: /Increase Bedrooms/ }));
    }
    const carpetSubtotal = CARPET_ITEM_PRICES_P.bedroom * 4;
    const expectedCarpetCharge = Math.round(carpetSubtotal * 0.5);
    expect(readFooterTotal()).toBe(EOT_PRICES_P.flat.bed2.tailored / 100 + expectedCarpetCharge / 100);
  });

  it('exact .50 pence carpet totals are never rounded to a whole pound', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    await user.click(screen.getByText('Choose areas individually').closest('button')!);
    // 1 hallway (2500) + 8 landings (2000 × 8 = 16000) = 18500 subtotal (odd
    // hundreds of pence, since hallway is the only odd-hundred base price) →
    // 50% = 9250p = £92.50, which also clears both the top-2 (£45) and the
    // £85 minimum floors, so the package price is what's actually charged.
    await user.click(screen.getByRole('button', { name: /Increase Hallways/ }));
    for (let i = 0; i < 8; i++) {
      await user.click(screen.getByRole('button', { name: /Increase Landings/ }));
    }
    expect(footerTotal().textContent).toContain('.50');
  });
});

describe('EotQuoteWizard — Step 4: Add-ons and final review', () => {
  it('Tailored groups the microwave under Appliance interiors, priced before selection', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    await user.click(screen.getByText('Tailored Checklist Clean'));
    await next(user);
    await next(user);
    expect(screen.getByText('Appliance interiors')).toBeInTheDocument();
    const row = screen.getByText('Inside microwave').closest('label')!;
    expect(within(row).getByRole('checkbox')).not.toBeChecked();
    expect(within(row).getByText('+£10')).toBeInTheDocument();
  });

  it('does not show the removed "switching to Complete" upsell sentence', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    await user.click(screen.getByText('Tailored Checklist Clean'));
    await next(user);
    await next(user);
    expect(screen.queryByText(/Switching to Complete for/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Complete saves you money/)).not.toBeInTheDocument();
  });

  it('the inline upholstery/mattress selector adds items to the current quote without navigating away', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    // Step 4's footer total is intentionally hidden here — the "Your quote"
    // payment card already shows the same figure, so read that instead.
    const readTotal = () => Number(screen.getByTestId('final-total').textContent!.replace('£', '').replace(/,/g, ''));
    const before = readTotal();
    await user.click(screen.getByText('Upholstery & mattress cleaning'));
    await user.click(screen.getByRole('button', { name: /Increase 2-seater sofa/ }));
    expect(readTotal()).toBe(before + CARPET_ITEM_PRICES_P.sofa_2 / 100);
    // Still on Step 4 — no route change, no lost position.
    expect(screen.getByText('Review your quote')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('button', { name: /Increase 2-seater sofa/ })).not.toBeInTheDocument();
    expect(readTotal()).toBe(before + CARPET_ITEM_PRICES_P.sofa_2 / 100);
  });

  it('rug cleaning stays WhatsApp/photo-assessment only, never auto-priced', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    expect(screen.getByRole('link', { name: /WhatsApp a photo/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Increase Rug/ })).not.toBeInTheDocument();
  });

  it('shows a static parking/Congestion Charge note with no selectable parking question', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    expect(screen.getByText(/Parking costs are not included/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^yes$/i })).not.toBeInTheDocument();
  });

  it('the final quote card shows one Total and makes the no-payment next step clear', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    expect(screen.getByText('Your quote')).toBeInTheDocument();
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.queryByText('Total service price')).not.toBeInTheDocument();
    expect(screen.queryByText('Final total')).not.toBeInTheDocument();
    expect(screen.getByText(/No payment to send your request/i)).toBeInTheDocument();
    expect(screen.getByText(/If your job needs a £30 deposit, we’ll tell you before you agree/i)).toBeInTheDocument();
    expect(screen.queryByText('Deposit today')).not.toBeInTheDocument();
    expect(screen.getByText(/7-day reporting window on selected tasks/)).toBeInTheDocument();
  });

  it('calling onBook produces a quoteConfig with exact pence — never rounded to a whole pound', async () => {
    const user = userEvent.setup();
    const onBook = vi.fn();
    renderWizard(onBook);
    await toStep3(user);
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    await user.click(screen.getByText('Choose areas individually').closest('button')!);
    await user.click(screen.getByRole('button', { name: /Increase Hallways/ }));
    for (let i = 0; i < 8; i++) {
      await user.click(screen.getByRole('button', { name: /Increase Landings/ }));
    }
    await next(user); // → step 4
    await user.click(screen.getByRole('button', { name: /Request a time — no payment/ }));

    expect(onBook).toHaveBeenCalledTimes(1);
    const result = onBook.mock.calls[0][0] as EotBookingResult;
    // 18500 standalone → 9250 charged, added to the default Tailored package.
    expect(result.price).toBe((EOT_PRICES_P.flat.bed2.tailored + 9250) / 100);
    expect(Number.isInteger(result.price * 100)).toBe(true);
  });

  it('selecting a heavy/exceptional condition shows the photo-review notice and no book button', async () => {
    const user = userEvent.setup();
    const onBook = vi.fn();
    renderWizard(onBook);
    await toStep4(user);
    await user.click(screen.getByRole('button', { name: /Mould, biohazard or specialist contamination/ }));
    expect(screen.getAllByText(/Photo review required/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('button', { name: /Request a time — no payment/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Send photos on WhatsApp/ })).toBeInTheDocument();
    expect(onBook).not.toHaveBeenCalled();
  });
});

describe('EotQuoteWizard — Back navigation preserves state', () => {
  it('property, package, floor-care and upholstery selections survive Back navigation', async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(screen.getByRole('button', { name: 'House / Maisonette' }));
    await next(user); // step 1 → step 2
    await user.click(screen.getByText('Tailored Checklist Clean'));
    await next(user); // step 2 → step 3
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    await user.click(screen.getByText('Choose areas individually').closest('button')!);
    await user.click(screen.getByRole('button', { name: /Increase Bedrooms/ }));
    await next(user); // → step 4
    await user.click(screen.getByText('Upholstery & mattress cleaning'));
    await user.click(screen.getByRole('button', { name: /Increase Armchair/ }));

    // Back to step 3, then all the way back to step 1.
    await user.click(screen.getByRole('button', { name: /^Back$/ }));
    await user.click(screen.getByRole('button', { name: /^Back$/ }));
    await user.click(screen.getByRole('button', { name: /^Back$/ }));
    expect(screen.getByRole('button', { name: 'House / Maisonette' })).toHaveClass('border-royal-500');

    // Forward again — Tailored, carpet count and upholstery count all preserved.
    await toStep2(user);
    expect(screen.getByText('Tailored Checklist Clean').closest('button')).toHaveClass('border-royal-500');
    await next(user);
    expect(screen.getByRole('button', { name: /Decrease Bedrooms/ })).toBeInTheDocument();
    await next(user);
    expect(screen.getByText(/1 added to this quote|£45 added to this quote/)).toBeInTheDocument();
  });
});

describe('EotQuoteWizard — totals never decrease when scope is added', () => {
  it('adding bathrooms, package upgrades and carpet areas only ever raises the total', async () => {
    const user = userEvent.setup();
    renderWizard();
    let prev = readFooterTotal();
    await user.click(screen.getByRole('button', { name: /Increase full bathrooms/ }));
    expect(readFooterTotal()).toBeGreaterThanOrEqual(prev);
    prev = readFooterTotal();

    await toStep3(user);
    expect(readFooterTotal()).toBeGreaterThanOrEqual(prev);
    prev = readFooterTotal();

    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    await user.click(screen.getByText('Choose areas individually').closest('button')!);
    await user.click(screen.getByRole('button', { name: /Increase Bedrooms/ }));
    expect(readFooterTotal()).toBeGreaterThanOrEqual(prev);
    prev = readFooterTotal();

    // On Step 4 the footer total is intentionally hidden (the full "Your
    // quote" payment card already shows it) — read that card's total instead.
    await next(user);
    const readFinalTotal = () => Number(screen.getByTestId('final-total').textContent!.replace('£', '').replace(/,/g, ''));
    expect(readFinalTotal()).toBeGreaterThanOrEqual(prev);
    prev = readFinalTotal();

    await user.click(screen.getByRole('button', { name: /Increase Rubbish removal/ }));
    expect(readFinalTotal()).toBeGreaterThanOrEqual(prev);
  });
});

describe('EotQuoteWizard — restoring a previous session', () => {
  it('rehydrates property type, size and package from a restoreConfig', () => {
    const onBook = vi.fn();
    const restoreConfig: EotBookingResult['quoteConfig'] = {
      service: 'deep', deepService: 'end_of_tenancy', deepSize: 'bed3', deepBaths: 2, deepWcs: 1, isHouse: true,
      eotPackage: 'tailored',
      tailoredAddOns: { microwaveInside: true, fridgeFreezerInside: true, extraFridgeFreezers: 0, dishwasherInside: false, washingMachineInside: false, cupboards: false },
      addOnCounts: {}, rooms: [], carpetRoomIds: [], windowSize: 'small', gutterType: 'terraced', officeHours: 2,
      condition: 'normal',
    };
    render(<EotQuoteWizard onBook={onBook} restoreConfig={restoreConfig} />);
    expect(screen.getByRole('button', { name: /^3 beds/ })).toHaveClass('border-royal-500');
    expect(screen.getByRole('button', { name: 'House / Maisonette' })).toHaveClass('border-royal-500');
  });

  it('falls back to a valid size if restoring an invalid house+studio combination', () => {
    const onBook = vi.fn();
    const restoreConfig: EotBookingResult['quoteConfig'] = {
      service: 'deep', deepService: 'end_of_tenancy', deepSize: 'studio', deepBaths: 1, deepWcs: 0, isHouse: true,
      eotPackage: 'complete',
      tailoredAddOns: { microwaveInside: false, fridgeFreezerInside: false, extraFridgeFreezers: 0, dishwasherInside: false, washingMachineInside: false, cupboards: false },
      addOnCounts: {}, rooms: [], carpetRoomIds: [], windowSize: 'small', gutterType: 'terraced', officeHours: 2,
      condition: 'normal',
    };
    render(<EotQuoteWizard onBook={onBook} restoreConfig={restoreConfig} />);
    expect(screen.queryByRole('button', { name: 'Studio' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^1 bed/ })).toHaveClass('border-royal-500');
  });
});

describe('EotQuoteWizard — Continue/Back return the viewport to the wizard', () => {
  it('does not scroll on initial mount', () => {
    const scrollSpy = vi.fn();
    window.scrollTo = scrollSpy as typeof window.scrollTo;
    renderWizard();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it('scrolls to the wizard when Continue advances the step', async () => {
    const user = userEvent.setup();
    const scrollSpy = vi.fn();
    window.scrollTo = scrollSpy as typeof window.scrollTo;
    renderWizard();
    await next(user);
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
  });

  it('scrolls to the wizard when Back returns to the previous step, not the previous scroll position', async () => {
    const user = userEvent.setup();
    const scrollSpy = vi.fn();
    window.scrollTo = scrollSpy as typeof window.scrollTo;
    renderWizard();
    await next(user); // step 1 → step 2, first scroll call
    scrollSpy.mockClear();
    await user.click(screen.getByRole('button', { name: /^Back$/ }));
    expect(scrollSpy).toHaveBeenCalledTimes(1);
  });

  it('scrolls instantly rather than smoothly when the user prefers reduced motion', async () => {
    const user = userEvent.setup();
    const scrollSpy = vi.fn();
    window.scrollTo = scrollSpy as typeof window.scrollTo;
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) => ({
      matches: query.includes('reduced-motion'), media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {},
      addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    });
    try {
      renderWizard();
      await next(user);
      expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe('EotQuoteWizard — mobile footer layout', () => {
  it('lays out the price summary full-width and separately from Back/Continue on mobile, single-row from sm: up', () => {
    renderWizard();
    const nav = screen.getByTestId('footer-nav');
    expect(nav.parentElement).toHaveClass('sticky');
    expect(nav).toHaveClass('flex-wrap');
    expect(nav).toHaveClass('sm:flex-nowrap');

    const priceSummary = screen.getByTestId('footer-price-summary');
    expect(priceSummary).toHaveClass('w-full');
    expect(priceSummary).toHaveClass('sm:w-auto');
    expect(priceSummary).toHaveClass('order-1');
    expect(priceSummary).toHaveClass('sm:order-2');

    const backButton = screen.getByRole('button', { name: /^Back$/ });
    expect(backButton).toHaveClass('order-2');
    expect(backButton).toHaveClass('sm:order-1');

    const continueButton = screen.getByRole('button', { name: /^Continue$/ });
    expect(continueButton).toHaveClass('order-3');
  });

  it('hides the repeated footer total on Step 4 once the full quote/payment card is visible, keeping Back accessible', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    expect(screen.queryByTestId('footer-price-summary')).not.toBeInTheDocument();
    expect(screen.getByTestId('footer-nav').parentElement).not.toHaveClass('sticky');
    expect(screen.getByText('Your quote')).toBeInTheDocument();
    const backButton = screen.getByRole('button', { name: /^Back$/ });
    expect(backButton).toBeInTheDocument();
    expect(backButton).not.toBeDisabled();
  });

  it('keeps the footer summary on Step 4 when a photo-review condition applies, since no payment card is shown there', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    await user.click(screen.getByRole('button', { name: /Mould, biohazard or specialist contamination/ }));
    expect(screen.getByTestId('footer-price-summary')).toBeInTheDocument();
    expect(screen.getByTestId('footer-total')).toHaveTextContent('Quote review');
  });
});

describe('EotQuoteWizard — selectable cards expose a programmatically determinable selected state', () => {
  it('property type buttons maintain aria-pressed', async () => {
    const user = userEvent.setup();
    renderWizard();
    const flatBtn = screen.getByRole('button', { name: 'Flat' });
    const houseBtn = screen.getByRole('button', { name: 'House / Maisonette' });
    expect(flatBtn).toHaveAttribute('aria-pressed', 'true');
    expect(houseBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(houseBtn);
    expect(houseBtn).toHaveAttribute('aria-pressed', 'true');
    expect(flatBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('property size buttons maintain aria-pressed', async () => {
    const user = userEvent.setup();
    renderWizard();
    const bed2 = screen.getByRole('button', { name: /^2 beds/ });
    const bed3 = screen.getByRole('button', { name: /^3 beds/ });
    expect(bed2).toHaveAttribute('aria-pressed', 'true');
    expect(bed3).toHaveAttribute('aria-pressed', 'false');
    await user.click(bed3);
    expect(bed3).toHaveAttribute('aria-pressed', 'true');
    expect(bed2).toHaveAttribute('aria-pressed', 'false');
  });

  it('Complete/Tailored package cards maintain aria-pressed', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep2(user);
    const completeBtn = screen.getByText('Complete Clean').closest('button')!;
    const tailoredBtn = screen.getByText('Tailored Checklist Clean').closest('button')!;
    expect(tailoredBtn).toHaveAttribute('aria-pressed', 'true');
    expect(completeBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(completeBtn);
    expect(completeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(tailoredBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('floor-care choice buttons maintain aria-pressed', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    const professional = screen.getByRole('button', { name: /^Professional carpet steam cleaning/ });
    const none = screen.getByRole('button', { name: /^No carpeted areas/ });
    expect(professional).toHaveAttribute('aria-pressed', 'false');
    await user.click(none);
    expect(none).toHaveAttribute('aria-pressed', 'true');
    expect(professional).toHaveAttribute('aria-pressed', 'false');
  });

  it('whole-property/manual carpet mode buttons maintain aria-pressed', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    const whole = screen.getByText('Whole-property carpet cleaning').closest('button')!;
    const manual = screen.getByText('Choose areas individually').closest('button')!;
    expect(whole).toHaveAttribute('aria-pressed', 'false');
    expect(manual).toHaveAttribute('aria-pressed', 'false');
    await user.click(whole);
    expect(whole).toHaveAttribute('aria-pressed', 'true');
    expect(manual).toHaveAttribute('aria-pressed', 'false');
  });

  it('condition buttons maintain aria-pressed', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    const normal = screen.getByRole('button', { name: /Normal used condition/ });
    const heavy = screen.getByRole('button', { name: /Heavy grease, scale or build-up/ });
    expect(normal).toHaveAttribute('aria-pressed', 'true');
    expect(heavy).toHaveAttribute('aria-pressed', 'false');
    await user.click(heavy);
    expect(heavy).toHaveAttribute('aria-pressed', 'true');
    expect(normal).toHaveAttribute('aria-pressed', 'false');
  });
});


describe('EotQuoteWizard — Complete-first property pricing', () => {
  it('requires a fresh visitor to choose a size before showing a property price or advancing', async () => {
    const user = userEvent.setup();
    render(<EotQuoteWizard onBook={vi.fn()} />);
    expect(footerTotal()).toHaveTextContent('Choose a size');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(within(screen.getByRole('group', { name: 'Property size' })).getAllByRole('button').every(button => button.getAttribute('aria-pressed') === 'false')).toBe(true);
    await user.click(screen.getByRole('button', { name: '1 bed' }));
    expect(footerTotal()).toHaveTextContent('£279');
    await next(user);
    const buttons = within(screen.getByRole('group', { name: 'Cleaning package' })).getAllByRole('button');
    expect(buttons[0]).toHaveTextContent('Complete Clean');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it.each([['Studio', 220], ['1 bed', 279], ['2 beds', 339]] as const)('shows the existing Complete price for %s', async (size, price) => {
    const user = userEvent.setup();
    render(<EotQuoteWizard onBook={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: size }));
    expect(readFooterTotal()).toBe(price);
  });

  it('does not turn an unfinished fresh property selection into a priced quote after refresh', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<EotQuoteWizard onBook={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'House / Maisonette' }));
    unmount();
    render(<EotQuoteWizard onBook={vi.fn()} />);
    expect(footerTotal()).toHaveTextContent('Choose a size');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });
});

async function selectAllTailoredInteriors(user: ReturnType<typeof userEvent.setup>) {
  for (const name of ['Inside microwave', 'Inside standard fridge/freezer', 'Inside dishwasher compartments', 'Inside washing-machine compartments', 'Cupboards, drawers & wardrobes']) {
    await user.click(screen.getByRole('checkbox', { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }));
  }
}

describe('EotQuoteWizard — comparable Complete choice', () => {
  it('shows £249 for one-bed Tailored with fridge and cupboards without claiming Complete is cheaper', async () => {
    const user = userEvent.setup();
    render(<EotQuoteWizard onBook={vi.fn()} restoreConfig={{ ...existingTailoredQuote, deepSize: 'bed1' }} />);
    await toStep4(user);
    await user.click(screen.getByRole('checkbox', { name: /Inside standard fridge/ }));
    await user.click(screen.getByRole('checkbox', { name: /Cupboards, drawers/ }));
    expect(screen.getByTestId('final-total')).toHaveTextContent('£249');
    expect(screen.queryByTestId('complete-comparison')).not.toBeInTheDocument();
  });

  it.each([['bed1', 279, 279, 'Complete costs the same'], ['bed2', 349, 339, 'Complete saves £10 on this selection']] as const)(
    'offers the exact comparable Complete price for %s and preserves the request contract', async (size, tailored, complete, message) => {
      const user = userEvent.setup();
      const onBook = vi.fn();
      render(<EotQuoteWizard onBook={onBook} restoreConfig={{ ...existingTailoredQuote, deepSize: size }} />);
      await toStep4(user);
      await selectAllTailoredInteriors(user);
      expect(screen.getByTestId('final-total')).toHaveTextContent(`£${tailored}`);
      const comparison = screen.getByTestId('complete-comparison');
      expect(within(comparison).getByRole('heading')).toHaveTextContent(message);
      expect(comparison).not.toHaveTextContent('save £0');
      await user.click(screen.getByRole('button', { name: `Choose Complete at £${complete}` }));
      expect(screen.getByTestId('final-total')).toHaveTextContent(`£${complete}`);
      await user.click(screen.getByRole('button', { name: /Request a time/ }));
      const result = onBook.mock.calls[0][0] as EotBookingResult;
      expect(result.price).toBe(complete);
      expect(result.serviceName).toContain('Complete Agency-Ready Clean');
      expect(result.quoteConfig).toMatchObject({ service: 'deep', deepService: 'end_of_tenancy', deepSize: size, eotPackage: 'complete' });
      await user.click(screen.getByRole('button', { name: 'Choose Tailored instead' }));
      expect(screen.getByTestId('final-total')).toHaveTextContent(`£${tailored}`);
      expect(screen.getAllByRole('checkbox').every(checkbox => (checkbox as HTMLInputElement).checked)).toBe(true);
    },
  );

  it('retains bathrooms, WCs, carpet areas, upholstery and exterior windows when switching in either direction', async () => {
    const user = userEvent.setup();
    const onBook = vi.fn();
    const rooms = ['bedroom', 'living_room', 'hallway'].map(addonKey => ({ id: `manual-${addonKey === 'bedroom' ? 'bed' : addonKey === 'living_room' ? 'lr' : 'hall'}-1`, addonKey, floor: 'carpet' }));
    const restore = { ...existingTailoredQuote, deepBaths: 2, deepWcs: 1, rooms, carpetRoomIds: rooms.map(room => room.id), addOnCounts: { ext_windows: 1, sofa_2: 1 } };
    render(<EotQuoteWizard onBook={onBook} restoreConfig={restore} />);
    await toStep4(user);
    await selectAllTailoredInteriors(user);
    const before = Number(screen.getByTestId('final-total').textContent!.replace('£', ''));
    await user.click(screen.getByRole('button', { name: /Choose Complete at/ }));
    expect(Number(screen.getByTestId('final-total').textContent!.replace('£', ''))).toBe(before - 10);
    await user.click(screen.getByRole('button', { name: /Request a time/ }));
    expect(onBook.mock.calls[0][0].quoteConfig).toMatchObject({ deepBaths: 2, deepWcs: 1, carpetRoomIds: restore.carpetRoomIds, addOnCounts: { ext_windows: 1, sofa_2: 1 } });
    await user.click(screen.getByRole('button', { name: 'Choose Tailored instead' }));
    expect(Number(screen.getByTestId('final-total').textContent!.replace('£', ''))).toBe(before);
    await user.click(screen.getByRole('button', { name: /Request a time/ }));
    expect(onBook.mock.calls[1][0].quoteConfig).toMatchObject({ deepBaths: 2, deepWcs: 1, carpetRoomIds: restore.carpetRoomIds, addOnCounts: { ext_windows: 1, sofa_2: 1 } });
  });

  it('keeps additional fridge/freezers selected and withholds a misleading comparable switch', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep4(user);
    await selectAllTailoredInteriors(user);
    await user.click(screen.getByRole('button', { name: /Increase additional fridge/ }));
    expect(screen.getByTestId('final-total')).toHaveTextContent('£364');
    expect(screen.queryByRole('button', { name: /Choose Complete at/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Your selection includes an additional fridge/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Complete Clean').closest('button')).toBeDisabled();
    await next(user);
    await next(user);
    await user.click(screen.getByRole('button', { name: /Decrease additional fridge/ }));
    expect(screen.getByRole('button', { name: 'Choose Complete at £339' })).toBeInTheDocument();
  });
});

describe('EotQuoteWizard — truthful carpet comparison', () => {
  it('shows £110 for bedroom/living/hall carpets and £15 saving against the £125 standalone booking', async () => {
    const user = userEvent.setup();
    render(<EotQuoteWizard onBook={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: '1 bed' }));
    await toStep3(user);
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    const whole = screen.getByText('Whole-property carpet cleaning').closest('button')!;
    expect(whole).toHaveTextContent('£110');
    expect(whole).toHaveTextContent('£125');
    expect(whole).not.toHaveTextContent('50%');
    await user.click(whole);
    expect(readFooterTotal()).toBe(389);
    const breakdown = screen.getByTestId('carpet-package-breakdown');
    expect(breakdown).toHaveTextContent('£110');
    expect(breakdown).toHaveTextContent('£125');
    expect(breakdown).toHaveTextContent('Save £15');
    expect(breakdown).not.toHaveTextContent('50%');
    await next(user);
    expect(screen.getByTestId('final-total')).toHaveTextContent('£389');
    expect(screen.getByTestId('carpet-package-breakdown')).toHaveTextContent('Save £15');
  });

  it('uses standalone stair-flight bundle rules when comparing with a single EOT stairs area', async () => {
    const user = userEvent.setup();
    renderWizard();
    await toStep3(user);
    await user.click(screen.getByRole('button', { name: /^Professional carpet steam cleaning/ }));
    await user.click(screen.getByText('Choose areas individually'));
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: /Increase staircase flights/ }));
    const breakdown = screen.getByTestId('carpet-package-breakdown');
    // First flight £60 + two at £35 = £130 EOT add-on. Standalone
    // counts three flights for its £10 bundle saving, so its total is £120.
    expect(breakdown).toHaveTextContent('£130');
    expect(breakdown).toHaveTextContent('£120');
    expect(breakdown).not.toHaveTextContent(/Save £/);
  });
});
