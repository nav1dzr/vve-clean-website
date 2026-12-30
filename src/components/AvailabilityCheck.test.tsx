import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen} from '@testing-library/react';
import AvailabilityCheck from './AvailabilityCheck';
import { trackWhatsAppClick } from '../lib/analytics';
vi.mock('../lib/analytics',()=>({trackWhatsAppClick:vi.fn()}));
afterEach(()=>{vi.restoreAllMocks();vi.clearAllMocks()});

function openCheck(){
  const start=vi.spyOn(window,'open').mockReturnValue(null);
  render(<AvailabilityCheck number="440000000000" now={new Date()} initialPostcode="" initialDate="" quote="Bedroom carpet £85"/>);
  fireEvent.click(screen.getByText(/Just checking a date/));
  return start;
}

it('opens a WhatsApp draft only by choice and includes only the postcode district',()=>{
  const start=openCheck();
  fireEvent.change(screen.getByLabelText('Postcode district'),{target:{value:'sw11 1aa'}});
  fireEvent.change(screen.getByLabelText('Day to check'),{target:{value:'2099-07-03'}});
  expect(start).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Open WhatsApp draft'}));
  const url=new URL(String(start.mock.calls[0][0]));
  expect(url.hostname).toBe('wa.me');
  const message=url.searchParams.get('text');
  expect(message).toContain('SW11 on 3 July 2099');
  expect(message).not.toMatch(/1aa/i);
  expect(message).toContain('Bedroom carpet £85');
  expect(trackWhatsAppClick).toHaveBeenCalledExactlyOnceWith('booking-availability');
});
it('prevents an invalid district or past date from being sent',()=>{
  const start=openCheck();
  const ask=screen.getByRole('button',{name:'Open WhatsApp draft'});
  fireEvent.click(ask);
  expect(screen.getByRole('alert')).toHaveTextContent(/postcode/);
  fireEvent.change(screen.getByLabelText('Postcode district'),{target:{value:'W5'}});
  fireEvent.change(screen.getByLabelText('Day to check'),{target:{value:'2000-01-01'}});
  fireEvent.click(ask);
  expect(screen.getByRole('alert')).toHaveTextContent(/future day/);
  expect(start).not.toHaveBeenCalled();
  expect(trackWhatsAppClick).not.toHaveBeenCalled();
});
