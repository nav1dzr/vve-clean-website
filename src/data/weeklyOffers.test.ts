import { describe, expect, it } from 'vitest';
import { OFFERS, offerStatus, savingP } from './weeklyOffers';

describe('Preview package calculations', () => {
  it('matches calculator baskets in pence, leaving assessed visits unpriced', () => {
    expect(new Set(OFFERS.map(o => o.id)).size).toBe(8);
    expect(OFFERS.map(o => o.usualP)).toEqual([11500,16500,33900,28400,15500,null,24900,11000]);
    expect(OFFERS.map(savingP)).toEqual([1500,2000,2000,2500,1500,0,2000,1500]);
  });
  const week = {start:'2027-07-01',end:'2027-07-07',approved:true,paused:false};
  it('defaults to closed and rejects invalid, unapproved or reversed windows', () => {
    const today = new Date('2027-07-02T08:00:00Z');
    for (const config of [null,{...week, start:'2027-02-29'},{...week,approved:false},{...week,end:'2027-06-01'}]) {
      expect(offerStatus(config,today)).toBe('draft');
    }
    expect(offerStatus({...week,paused:true},today)).toBe('paused');
  });
  it('uses UK midnight including the last day in British Summer Time', () => {
    expect(offerStatus(week,new Date('2027-06-30T22:59:59Z'))).toBe('upcoming');
    expect(offerStatus(week,new Date('2027-06-30T23:00:00Z'))).toBe('active');
    expect(offerStatus(week,new Date('2027-07-07T22:59:59Z'))).toBe('active');
    expect(offerStatus(week,new Date('2027-07-07T23:00:00Z'))).toBe('expired');
  });
});
