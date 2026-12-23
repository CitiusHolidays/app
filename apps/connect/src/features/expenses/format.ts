/** Parses a typed amount ("1,250.50"); null unless it is a positive number with up to 2 decimals. */
export function parseAmount(text: string) {
  const normalized = text.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value > 0 ? value : null;
}

export function formatMoney(amount: number, currency: string, locale?: string) {
  try {
    return new Intl.NumberFormat(locale, { currency, style: 'currency' }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** "₹7,858.00" as its whole part and its fraction (".00"), so the fraction can be set quieter. */
export function moneyParts(text: string) {
  const match = /^(.*\d)([.,]\d{2})(\D*)$/.exec(text);
  return match ? { fraction: `${match[2]}${match[3]}`, whole: match[1]! } : { fraction: '', whole: text };
}

/** The widest a figure is in the interface face, in ems (its tabular figures are all this wide or less). */
const FIGURE_EM = 0.65;
/** A comma, a full stop or a space. */
const MARK_EM = 0.3;
const ems = (text: string) => Array.from(text).reduce((sum, letter) => sum + (/[.,\s]/.test(letter) ? MARK_EM : /[A-Z]/.test(letter) ? 0.75 : FIGURE_EM), 0);

/**
 * How large an amount can be drawn, as a multiple of its own size: the reader's text size (`scale`),
 * or less where the amount would run past `room` points. Before the room is known it is the
 * reader's size.
 */
export function figureScale({ fontSize, fraction, fractionSize, room, scale, whole }: { fontSize: number; fraction: string; fractionSize: number; room: number; scale: number; whole: string }) {
  if (room <= 0) return scale;
  return Math.min(scale, room / (ems(whole) * fontSize + ems(fraction) * fractionSize));
}
