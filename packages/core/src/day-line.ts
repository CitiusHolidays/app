/**
 * The "Day N" opening of a programme line, as the office writes it: "Day 3: Amber Fort",
 * "Day 03 - Fort", "Day 4-5: Udaipur", and with a date in brackets after the number:
 * "Day 3 (2026-12-08): …", "Day 2 (7 Dec): …", "Day 2 [Dec 7, 2026] - …".
 */

export interface DayLine {
  /** The first day the line answers for, from 1. */
  from: number;
  /** The last day; the same as `from` unless the line names a range ("Day 4-5"). */
  to: number;
  /** The bracketed text after the day number, without its brackets, or null. */
  bracket: string | null;
  /** The bracketed text read as a date, or null when there is none or it is no date. */
  date: LineDate | null;
  /** The rest of the line after the separator, trimmed. */
  text: string;
}

/** A date as the line writes it; `year` is null for "7 Dec". `month` counts from 0. */
export interface LineDate {
  year: number | null;
  month: number;
  day: number;
}

/**
 * "Day 2", "Day 2-3", then an optional bracketed date, then a separator. A range's end is not the
 * hour of a clock time ("Day 1 - 08:00 breakfast" is day 1).
 */
const DAY_LINE = /^\s*day\s*0*(\d{1,3})(?:\s*[-–]\s*0*(\d{1,3})(?!\d|[:.]\d))?\s*(?:[([]\s*([^)\]]*?)\s*[)\]])?\s*[:.)\-–—]?\s*(.*)$/i;
/** A "Day N" that starts a new sentence in the middle of a line. */
const INLINE_DAY = /([.;!?])\s+(?=day\s*\d{1,3}\s*(?:[([]|[:\-–—)]))/gi;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MONTH = /^(\d{1,2})\s*([a-z]{3,9})\.?(?:,?\s*(\d{4}))?$/i;
const MONTH_DAY = /^([a-z]{3,9})\.?\s*(\d{1,2})(?:,?\s*(\d{4}))?$/i;

function monthIndex(name: string) {
  const index = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return index >= 0 ? index : null;
}

/** "2026-12-07", "7 Dec", "Dec 7, 2026" as a date; null when the text is no date. */
export function lineDate(label: string): LineDate | null {
  const text = label.trim();
  const iso = ISO_DATE.exec(text);
  if (iso) {
    const month = Number(iso[2]) - 1;
    const day = Number(iso[3]);
    return month <= 11 && day >= 1 && day <= 31 ? { day, month, year: Number(iso[1]) } : null;
  }
  const dayFirst = DAY_MONTH.exec(text);
  const monthFirst = dayFirst ? null : MONTH_DAY.exec(text);
  const parts = dayFirst
    ? { day: dayFirst[1]!, month: dayFirst[2]!, year: dayFirst[3] }
    : monthFirst
      ? { day: monthFirst[2]!, month: monthFirst[1]!, year: monthFirst[3] }
      : null;
  const month = parts ? monthIndex(parts.month) : null;
  if (!parts || month === null) return null;
  const day = Number(parts.day);
  if (day < 1 || day > 31) return null;
  return { day, month, year: parts.year ? Number(parts.year) : null };
}

/** The line's "Day N" opening and the rest of it; null when the line does not open with a day. */
export function parseDayLine(line: string): DayLine | null {
  const match = DAY_LINE.exec(line);
  if (!match) return null;
  const from = Number(match[1]);
  const to = match[2] ? Number(match[2]) : from;
  const bracket = match[3] ?? null;
  return { bracket, date: bracket ? lineDate(bracket) : null, from, text: (match[4] ?? '').trim(), to: Math.max(from, to) };
}

/** Programme text as lines, with days written on one line ("Day 1: Arrive. Day 2: Fort.") split. */
export function programmeLines(itineraryText: string) {
  return itineraryText.replace(/\r\n?/g, '\n').replace(INLINE_DAY, '$1\n').split('\n');
}
