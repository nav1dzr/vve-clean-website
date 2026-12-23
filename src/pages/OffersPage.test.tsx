import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OffersPage from './OffersPage';
import { ALL_OFFERS, WEEKS } from '../data/offerRotation';
import OfferHint from '../components/workbehind/OfferHint';

vi.mock('../context/CookieConsentContext',()=>({useCookieConsent:()=>({openSettings:vi.fn()})}));

const show=(url='/offers')=>render(<MemoryRouter initialEntries={[url]}><OffersPage/></MemoryRouter>);
const click=(name: string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}));
describe('Draft offers',()=>{
  beforeEach(()=>{
    window.scrollTo=vi.fn();
    window.HTMLElement.prototype.scrollIntoView=vi.fn();
    window.matchMedia=vi.fn().mockReturnValue({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
  });

  it('shows eight unique packages in each week, with all original draft amounts',()=>{
    expect(new Set(ALL_OFFERS.map(row=>row.id)).size).toBe(32);
    expect(ALL_OFFERS.find(row=>row.id==='w3-corner')).toMatchObject({benefit:'From £155',proposedP:null});
    expect(ALL_OFFERS.map(row=>row.proposedP)).toEqual([
      10000,14500,31900,25900,14000,null,22900,9500,
      12500,13000,20500,null,14500,null,18500,null,
      null,12500,37900,null,21000,null,31900,null,
      null,8500,25900,null,11500,null,30900,17000,
    ]);
    show();
    for(const week of WEEKS) {
      click('Week '+week);
      expect(screen.getAllByRole('article')).toHaveLength(8);
      expect(screen.getAllByRole('link',{name:/Check package/})).toHaveLength(8);
    }
  });
  it('preserves the mixed-service filter on return and does not leak a choice to the next week',()=>{
    show();
    click('Week 3'); click('Carpets');
    expect(screen.getAllByRole('article')).toHaveLength(3);
    fireEvent.click(screen.getByRole('link',{name:/Check package for Three seats/}));
    expect(screen.getByRole('status')).toHaveTextContent('£210');
    fireEvent.click(screen.getByRole('link',{name:/Back to week 3/}));
    expect(screen.getByRole('button',{name:'Carpets'})).toHaveAttribute('aria-pressed','true');
    click('Week 4');
    expect(screen.queryByText('Three seats and three rooms')).toBeNull();
  });
  it('retains the leaflet price and makes review a local, reversible action',()=>{
    show('/offers?offer=two-sofas');
    const result=screen.getByRole('status');
    fireEvent.click(screen.getByLabelText(/LEAFLET20/));
    expect(result).toHaveTextContent('£132');
    click('Preview request');
    expect(screen.getByText(/No booking has been sent/)).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('£132');
    click('Edit selection');
    click(/Add 2-seater sofa/);
    click('Restore original package');
    expect(screen.getByRole('status')).toHaveTextContent('£132');
    fireEvent.click(screen.getByLabelText(/LEAFLET20/));
    expect(screen.getByRole('status')).toHaveTextContent('£145');
    expect(document.querySelector('main form')).toBeNull();
  });
  it('shows the updated price after a quantity edit and permits restoring the original',()=>{
    show('/offers?offer=bedrooms-hall');
    click(/Add Bedroom/);
    expect(screen.getByRole('status')).toHaveTextContent('£165');
    expect(screen.getByRole('status')).toHaveTextContent(/selection has changed/);
    click('Restore original package');
    expect(screen.getByRole('status')).toHaveTextContent('£100');
  });
  it('keeps a written assessment separate from fixed offers and handles stale links',()=>{
    const {unmount}=show('/offers?offer=w2-return');
    expect(screen.getByText(/within 30 days/)).toBeVisible();
    expect(screen.queryByRole('button',{name:'Preview request'})).toBeNull();
    unmount();
    show('/offers?offer=expired&week=5');
    expect(screen.getByText(/package is unavailable/)).toBeVisible();
    expect(screen.getAllByRole('article')).toHaveLength(8);
  });
  it('suggests a hallway only when the real minimum absorbs it and the user chooses to add it',()=>{
    const add=vi.fn();
    const view=(counts:Record<string,number>)=><MemoryRouter><OfferHint service="carpet" counts={counts} condition="normal" addHall={add}/></MemoryRouter>;
    const {rerender}=render(view({living_room:1}));
    click(/Add the hallway for the same £85/);
    expect(add).not.toHaveBeenCalled();
    click('Add one hallway');
    expect(add).toHaveBeenCalledOnce();
    rerender(view({living_room:1,hallway:1}));
    expect(screen.queryByText(/Add the hallway/)).toBeNull();
    rerender(view({bedroom:2}));
    expect(screen.queryByText(/Add the hallway/)).toBeNull();
  });
  it('opens a relevant package only, supports dismissal and avoids offers on heavy or unrelated jobs',()=>{
    const view=(counts:Record<string,number>,condition='normal')=><MemoryRouter><OfferHint service="upholstery" counts={counts} condition={condition}/></MemoryRouter>;
    const {rerender}=render(view({sofa_3:1,living_room:1}));
    const hint=within(screen.getByRole('complementary'));
    fireEvent.click(hint.getByRole('button',{name:/living room pair/}));
    expect(hint.getByRole('link')).toHaveAttribute('href','/offers?offer=lounge');
    rerender(view({sofa_3:1},'heavy')); expect(screen.queryByRole('complementary')).toBeNull();
    rerender(view({armchair:3})); expect(screen.queryByRole('complementary')).toBeNull();
    rerender(view({mattress_double:1}));
    expect(screen.getByRole('button',{name:/Two double mattresses/})).toBeVisible();
    click('Dismiss offer'); expect(screen.queryByRole('complementary')).toBeNull();
  });
});
