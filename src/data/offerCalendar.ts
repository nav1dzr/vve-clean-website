import { offerStatus } from './weeklyOffers';

type Week = 1 | 2 | 3 | 4;

// Use UTC only for arithmetic on calendar dates. offerStatus compares the
// resulting dates with the London clock, including the two clock changes.
export function trialWeek(startMonday: string, week: Week): { start: string; end: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startMonday) || ![1, 2, 3, 4].includes(week)) return null;
  const date = new Date(startMonday + 'T00:00:00Z');
  if (date.getUTCDay() !== 1 || date.getUTCFullYear() < 1 || date.toISOString().slice(0, 10) !== startMonday) {
    return null;
  }

  date.setUTCDate(date.getUTCDate() + (week - 1) * 7);
  const start = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 6);
  if (date.getUTCFullYear() > 9999) return null;
  return { start, end: date.toISOString().slice(0, 10) };
}

export function trialStatus(startMonday: string, week: Week, at: Date, paused: boolean): ReturnType<typeof offerStatus> {
  const dates = trialWeek(startMonday, week);
  if (!dates || !Number.isFinite(at.getTime())) return 'draft';
  // Simulate an approved week for the private preview only. Nothing is saved.
  return offerStatus({ ...dates, approved: true, paused }, at);
}

const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });

export function trialLabel(startMonday: string, week: Week): string {
  const dates = trialWeek(startMonday, week);
  if (!dates) return '';
  const start = new Date(dates.start);
  const end = new Date(dates.end);
  const firstMonth = start.getUTCMonth() === end.getUTCMonth() ? '' : ' ' + month.format(start);
  const firstYear = start.getUTCFullYear() === end.getUTCFullYear() ? '' : ' ' + start.getUTCFullYear();
  return `${start.getUTCDate()}${firstMonth}${firstYear}–${end.getUTCDate()} ${month.format(end)} ${end.getUTCFullYear()}`;
}
