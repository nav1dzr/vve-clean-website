import { render,screen } from '@testing-library/react';
import { MemoryRouter,useLocation } from 'react-router-dom';
import { describe,expect,it } from 'vitest';
import {readFileSync} from 'node:fs';
import { EotOpening } from './EotOpenings';
import { CarpetOpening } from './CarpetOpening';
import { SofaOpening } from './SofaOpenings';
import ScrollToTop from '../ScrollToTop';
import {CookieConsentProvider} from '../../context/CookieConsentContext';

function Destination(){
  const here=useLocation();
  return <output>{here.pathname+here.search+here.hash}</output>;
}

describe('Service acquisition routes',()=>{
  it.each(['#contact','#contact-form'])('repairs old %s links with their campaign query intact',async hash=>{
    render(<MemoryRouter initialEntries={['/?utm_source=test'+hash]}><ScrollToTop/><Destination/></MemoryRouter>);
    expect(await screen.findByText('/contact?utm_source=test#enquiry')).toBeInTheDocument();
  });
  it('redirects /book to the request route before a 404',()=>{
    expect(JSON.parse(readFileSync('vercel.json','utf8')).redirects).toContainEqual({source:'/book',destination:'/booking',permanent:true});
  });
  it.each([<EotOpening included={[]}/>, <CarpetOpening/>, <SofaOpening/>])('shows approved trust details and an interactive price link',node=>{
    render(<MemoryRouter><CookieConsentProvider>{node}</CookieConsentProvider></MemoryRouter>);
    expect(screen.getByText('DBS-checked cleaners')).toBeVisible();
    expect(screen.getByText('£5m public liability insurance')).toBeVisible();
    expect(screen.getByRole('link',{name:/Get my price/i})).toHaveAttribute('href',expect.stringMatching(/#quote/));
  });
  it('distinguishes the two tenancy scopes before choosing a package',()=>{
    render(<MemoryRouter><CookieConsentProvider><EotOpening included={[]}/></CookieConsentProvider></MemoryRouter>);
    const compare=screen.getByRole('region',{name:/two-bedroom flat prices/i});
    expect(compare).toHaveTextContent('Tailoredfrom £259');
    expect(compare).toHaveTextContent('Complete£339');
    expect(compare).toHaveTextContent('Both include the oven');
  });
});
