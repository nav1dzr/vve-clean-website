import { describe, expect, it } from 'vitest';
import { trialLabel, trialStatus, trialWeek } from './offerCalendar';

describe('Private weekly offer preview', () => {
  it('uses four consecutive Monday to Sunday weeks, including the end of the year', () => {
    const start = '2026-12-21';
    expect(([1, 2, 3, 4] as const).map(week => trialWeek(start, week))).toEqual([
      { start: '2026-12-21', end: '2026-12-27' },
      { start: '2026-12-28', end: '2027-01-03' },
      { start: '2027-01-04', end: '2027-01-10' },
      { start: '2027-01-11', end: '2027-01-17' },
    ]);
    expect(trialLabel(start, 2)).toBe('28 Dec 2026–3 Jan 2027');
    expect(trialLabel(start, 3)).toBe('4–10 Jan 2027');
  });

  it('keeps the leap day when crossing into March', () => {
    expect(trialWeek('2028-02-28', 1)).toEqual({ start: '2028-02-28', end: '2028-03-05' });
    expect(trialLabel('2028-02-28', 1)).toBe('28 Feb–5 Mar 2028');
    expect(trialWeek('2028-02-28', 2)?.start).toBe('2028-03-06');
  });

  it.each(['', '2027-1-4', '2027-01-03', '2027-01-05', '2027-02-29', '2027-13-01', '2027-01-04T00:00:00Z', '9999-12-27'])(
    'rejects a malformed, non-Monday or out-of-range trial beginning %s',
    start => {
      expect(trialWeek(start, 1)).toBeNull();
      expect(trialLabel(start, 1)).toBe('');
      expect(trialStatus(start, 1, new Date('2027-01-05'), false)).toBe('draft');
    },
  );

  it('does not open a fifth week or treat an invalid clock as live', () => {
    expect(trialWeek('2027-01-04', 5 as 1)).toBeNull();
    expect(trialStatus('2027-01-04', 1, new Date(NaN), false)).toBe('draft');
    expect(trialStatus('2027-01-04', 1, new Date('2027-01-06'), true)).toBe('paused');
  });

  it.each([
    ['2027-03-22', '2027-03-28T23:00:00Z'],
    ['2027-10-25', '2027-11-01T00:00:00Z'],
  ])('switches weeks once at London midnight after the clock change in the week of %s', (start, midnight) => {
    const change = new Date(midnight);
    const before = new Date(change.getTime() - 1);
    expect(trialStatus(start, 1, before, false)).toBe('active');
    expect(trialStatus(start, 2, before, false)).toBe('upcoming');
    expect(trialStatus(start, 1, change, false)).toBe('expired');
    expect(trialStatus(start, 2, change, false)).toBe('active');
  });
});
