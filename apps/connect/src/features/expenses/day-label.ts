import { localDay } from '@/features/headcount/headcount';
import { parseDay, WEEKDAY_DATE } from '@/lib/dates';

/** "Today" or "Yesterday" for those two days, else null. */
export function nearDay(day: string, today: string) {
  if (day === today) return 'Today';
  const yesterday = parseDay(today);
  yesterday?.setDate(yesterday.getDate() - 1);
  return yesterday && day === localDay(yesterday.getTime()) ? 'Yesterday' : null;
}

/** "Today · Tue 8 Dec", "Yesterday · Mon 7 Dec", or "Fri 4 Dec". */
export function dayLabel(day: string, today: string) {
  const date = parseDay(day);
  if (!date) return 'Choose a date';
  const shown = WEEKDAY_DATE.format(date);
  const near = nearDay(day, today);
  return near ? `${near} · ${shown}` : shown;
}
