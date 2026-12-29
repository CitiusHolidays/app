/**
 * What to dial for a phone number as an office wrote it: the one rule behind every Call button.
 *
 * It is dialled only when all of it is one full number and no part of it, up to a gap, is a full number
 * already: what comes after such a part may be an extension, the end of a range or a second number.
 * What a full number is follows from its country code, or for one written without a code from how it opens.
 */

/**
 * The digits after each country code, for the places whose lengths are settled. A place that is not here
 * goes by `ANY`. Only some keep a zero at the front (Italy, Ivory Coast, Benin).
 */
const NATIONAL: Record<string, RegExp> = {
  1: /^[2-9]\d\d[2-9]\d{6}$/,
  7: /^[3-9]\d{9}$/,
  20: /^(?:1\d{9}|2\d{8}|[3-9]\d{7,8})$/,
  27: /^[1-8]\d{8}$/,
  30: /^[26]\d{9}$/,
  31: /^[1-9]\d{8}$/,
  32: /^(?:4\d{8}|[1-35-9]\d{7})$/,
  33: /^[1-9]\d{8}$/,
  34: /^[5-9]\d{8}$/,
  36: /^(?:(?:[2357]0|31)\d{7}|(?![2357]0|31)[1-9]\d{7})$/,
  39: /^(?:3\d{8,9}|0\d{7,10})$/,
  41: /^[2-9]\d{8}$/,
  44: /^[1235789]\d{9}$/,
  45: /^[2-9]\d{7}$/,
  46: /^(?:7\d{8}|[1-689]\d{7,8})$/,
  47: /^[2-9]\d{7}$/,
  48: /^[1-9]\d{8}$/,
  49: /^(?:1[5-7]\d{8,9}|[2-9]\d{7,10})$/,
  60: /^(?:1\d{8,9}|3\d{8}|[4-9]\d{7})$/,
  61: /^[2-478]\d{8}$/,
  62: /^(?:8\d{8,11}|[2-7]\d{7,10}|9\d{7,9})$/,
  63: /^(?:9\d{9}|[2-8]\d{8})$/,
  64: /^(?:2\d{7,9}|[34679]\d{7})$/,
  65: /^[3689]\d{7}$/,
  66: /^(?:[689]\d{8}|[23457]\d{7})$/,
  81: /^(?:[5789]0\d{8}|(?![5789]0)[1-9]\d{8})$/,
  82: /^(?:1\d{8,9}|2\d{7,8}|[3-7]\d{7,9})$/,
  84: /^(?:[35789]\d{8}|2\d{9})$/,
  86: /^(?:1[3-9]\d{9}|10\d{8}|2\d{9}|[3-9]\d{9,10})$/,
  90: /^[2-58]\d{9}$/,
  // Not a free number (1800, 1860): those are not reached from abroad.
  91: /^(?!18[06]0)[1-9]\d{9}$/,
  92: /^(?:3\d{9}|[24-9]\d{8,9})$/,
  94: /^[1-9]\d{8}$/,
  225: /^(?:0[157]|2\d)\d{8}$/,
  229: /^01\d{8}$/,
  230: /^(?:5\d{7}|[2-46-8]\d{6})$/,
  351: /^[2-9]\d{8}$/,
  376: /^[346-8]\d{5}$/,
  370: /^[3-6]\d{7}$/,
  420: /^[2-9]\d{8}$/,
  852: /^[2-9]\d{7}$/,
  880: /^(?:1[3-9]\d{8}|[2-9]\d{6,9})$/,
  886: /^(?:9\d{8}|[2-8]\d{7,8})$/,
  960: /^[3679]\d{6}$/,
  965: /^[1-9]\d{7}$/,
  966: /^[15]\d{8}$/,
  968: /^[279]\d{7}$/,
  971: /^(?:5\d{8}|[234679]\d{7})$/,
  974: /^[3-7]\d{7}$/,
  975: /^(?:(?:17|77)\d{6}|(?!77)[2-8]\d{6})$/,
  // Landlines from 91 up are in the far west; 98 is mobiles alone.
  977: /^(?:9[678]\d{8}|[1-8]\d{7}|9[1-79]\d{6})$/,
};
const ANY = /^[1-9]\d{6,11}$/;
/** One digit, the two-digit codes, else three. */
const COUNTRY = /^\+(1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|\d{3})/;

/** Zero in each script a phone here may write digits in: Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam, Arabic, Urdu. */
const ZEROS = [0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0x660, 0x6f0];
function latin(digit: string) {
  const code = digit.codePointAt(0)!;
  const zero = ZEROS.find((first) => code >= first && code < first + 10);
  return zero === undefined ? digit : String(code - zero);
}

/** "Tel:", "Ph." before a number. */
const OPENING = /^(?:tel|telephone|phone|ph|mobile|mob|cell|whatsapp)\s*[.:]\s*/i;
/** "(WhatsApp)", "(Rahul)" after it: whose it is, or what kind. */
const WHOSE = /\s*\(([\p{L}\p{M}][\p{L}\p{M}. ]*)\)$/u;
/** A fax, in the words of the places people travel to: "Telefax" and "Faxnummer", but not "Halifax". */
const FAX = /^f[. ]*$|\b(?:tele)?fax|faks|t[ée]l[ée]copi|факс|φαξ|ファッ?ク|ﾌｧ|傳真|传真|팩스|แฟ็?กซ์|โทรสาร|[फ\u095e]\u093c?(?:[ैेॅ]|्या)क्स|فاكس|தொலைநகல்|ෆැක්ස්|ফ্যাক্স/i;
/** An extension, or a number no longer in use. "Harold" and "Dexter" are names, "Old Delhi" is a place. */
const OUT_OF_USE = /内線|\b(?:not|ext|extn|extension)\b|\bold(?: *$| (?:no|number)\b)/i;

/** The number in plain digits, spaces, hyphens and brackets, a "+" at most in front; null when it holds anything else, such as a footnote's mark ("100¹", "①110"). A line break parts two numbers. */
function plain(value: string): string | null {
  const text = value.trim();
  if (/[\n\r\v\f\u0085\u2028\u2029]/.test(text)) return null;
  const spelled = text
    .replace(/\p{Cf}/gu, '')
    // Full-width forms, as typed in Japan and China, are the plain ones. Nothing else is folded: "¹" is no digit.
    .replace(/[\uff01-\uff5e]/g, (wide) => String.fromCharCode(wide.charCodeAt(0) - 0xfee0))
    .replace(/\p{Nd}/gu, latin)
    .replace(/[\p{Pd}\u2212]/gu, '-')
    .replace(/[\s.]+/g, ' ')
    .trim();
  const number = text
    ? spelled
        .replace(OPENING, '')
        .replace(/^(?:tel|telephone|phone|ph|mobile|mob|cell|whatsapp) (?=[\d+(])/i, '')
        .replace(WHOSE, (all, whose: string) => (FAX.test(whose.normalize('NFC')) || OUT_OF_USE.test(whose) ? all : ''))
        // "(+91)", "+(91)", "+ 91"
        .replace(/^\(\+ ?(\d{1,3})\)|^\+ ?\((\d{1,3})\)|^\+ /, (_all, one?: string, other?: string) => `+${one ?? other ?? ''}${(one ?? other) ? ' ' : ''}`)
    : '';
  return /^\+?[\d ()-]*$/.test(number) && /\d/.test(number) ? number : null;
}

const groupsOf = (text: string) => text.match(/\d+/g) ?? [];

/** Whether all of `groups` is a full number, and none of it up to a gap is one. */
function isWhole(groups: readonly string[], full: RegExp) {
  return full.test(groups.join('')) && groups.every((_group, index) => index === 0 || !full.test(groups.slice(0, index).join('')));
}

/** "+81 (0)3 3833 0111", "+1 (212) 555-0100" */
function fromAbroad(text: string, settledOnly = false) {
  const code = COUNTRY.exec(text)?.[1];
  const full = code ? (NATIONAL[code] ?? (settledOnly ? null : ANY)) : null;
  if (!code || !full) return null;
  const written = text.slice(code.length + 1);
  // For calls inside the country only: left out, but not where a zero there may be dialled.
  const inside = /^[ -]*\(0\)/.exec(written);
  if (inside && full.test('0'.padEnd(10, '1'))) return null;
  // An area code may stand in brackets right after the country's; any other bracket may hold an extension.
  const rest = written.slice(inside?.[0].length ?? 0).replace(/^([ -]*)\((\d{1,5})\)/, '$1$2 ');
  if (/[()]/.test(rest)) return null;
  const groups = groupsOf(rest);
  return isWhole(groups, full) ? `+${code}${groups.join('')}` : null;
}

const FREE = /^1(?:800\d{6,7}|860\d{7}|300\d{6})$/;
/** With the zero that opens a number in most countries: "0194 250 0001", "01 42 34 56 78". */
const TRUNK = /^0[1-9]\d{7,10}$/;
/** India's. The published list shows none from 64 to 66, where a Singapore or Bangkok number with its plus missing would fall. */
const MOBILE = /^(?:6[0-37-9]|[7-9]\d)\d{8}$/;
/** The Maldives' code and number are ten digits too, and open as some Indian mobiles do; an office there may write them in one piece. */
const MALDIVES = /^960[3679]\d{6}$/;
/** Nepal's mobiles, and Greece's (69): ten digits with nothing before them, written at home as India writes its own. */
const TEN_AT_HOME = /^(?:69|96[12]|97[01456]|98[0124568])/;
/** A number inside its own town or a small country: "2500 0001". */
const LOCAL = /^[2-9]\d{5,8}$/;
/** In one piece: a service's number, or any of the others. Not nine or ten digits that open with 2 to 5, which may be a town number and an extension. */
const ONE_PIECE = /^(?:000|(?!00)\d{2,8}|[16-9]\d{8}|1\d{9}|1[3-9]\d{9})$/;

/**
 * An Indian mobile, parted as mobiles are: "98200 00000". Any other gap could stand between a town number
 * and an extension ("6500 0001 24", "800 4438 999"), or be another country's way: "917 555 0123" is
 * New York's, and "984 123 4567" Mexico's.
 */
const MOBILE_PARTS = /^(?:10|5-5|4-6|5-2-3|5-3-2|4-3-3)$/;
function isMobile(groups: readonly string[]) {
  const number = groups.join('');
  const parts = groups.map((group) => group.length).join('-');
  if (!MOBILE.test(number) || !MOBILE_PARTS.test(parts)) return false;
  // Only India parts them after five.
  return parts.startsWith('5') || !(TEN_AT_HOME.test(number) || (parts === '10' && MALDIVES.test(number)));
}

/** "2500 0001". Not "100 101", "911 1090", "25000 245", "250 0001 24", or two services' numbers one after the other, "3030 3040". */
function isLocal(groups: readonly string[]) {
  const [first = '', second = ''] = groups;
  const several = groups.every((group) => group.length === 3) || groups.join('').length < 7 || /^9\d\d$/.test(first) || (first.length === 4 && second.length === 4 && first.slice(0, 2) === second.slice(0, 2));
  return !several && first.length < 5 && isWhole(groups, LOCAL);
}

/** "1 212 555 0100", "(212) 555-0100": only parted so is it sure to be one. */
function isAmerican(text: string, groups: readonly string[]) {
  const [first, ...rest] = groups;
  const own = first === '1' ? rest : /^\(\d{3}\)/.test(text) ? groups : [];
  return own[0]?.length === 3 && NATIONAL[1]!.test(own.join('')) && (own.length === 2 || (own.length === 3 && own[1]!.length === 3));
}

/** A number as it is dialled inside its country, or a service's, "110". */
function fromInside(written: string) {
  const text = /^\(([^()]+)\)$/.exec(written)?.[1] ?? written;
  // Brackets hold an area code when a whole number follows; at the end they hold something else.
  const areas = [...text.matchAll(/\(\d+\)/g)];
  if (/[()]/.test(text.replace(/\(\d+\)/g, '')) || areas.some((area) => groupsOf(text.slice(area.index + area[0].length)).join('').length < 5)) return null;
  const groups = groupsOf(text);
  const number = groups.join('');
  // "91 98200 00000": the country code without its plus. No number inside a country is so long.
  if (/^91[6-9]\d{9}$/.test(number) && (groups.length === 1 || groups[0] === '91')) return `+${number}`;
  // With its country code it reaches the same person from any country.
  if (isMobile(groups)) return `+91${number}`;
  // So with the zero for calls inside India, but only parted after five: "09820000000" may be Japan's.
  const own = number.startsWith('0') ? groupsOf(text.replace('0', '')) : [];
  if (own[0]?.length === 5 && isMobile(own)) return `+91${own.join('')}`;
  // "001" and "007" open a call abroad by themselves in Singapore, Hong Kong and Indonesia.
  if (/^00[17]/.test(number)) return null;
  // "0091 98200 00000". Shorter ones may be ordinary numbers in Japan ("0088-22-1234").
  if (number.startsWith('00') && number.length > 12) return fromAbroad(`+${text.replace(/^0[ -]*0[ -]*/, '')}`, true);
  // "1 1 2": one digit is no number, so these are one.
  const single = groups.length === 1 || (number.length === 3 && groups.length === 3);
  const sure = (single && ONE_PIECE.test(number)) || isWhole(groups, FREE) || isWhole(groups, TRUNK) || isLocal(groups) || isAmerican(text, groups);
  return sure ? number : null;
}

/** What to dial, or null for anything but one number a phone can call: show it with no button then, as a wrong number is worse than none. */
export function dialled(value: string): string | null {
  const text = plain(value);
  if (!text) return null;
  return text.startsWith('+') ? fromAbroad(text) : fromInside(text);
}

/**
 * For the words of a number: one with no Call button can be selected and copied. Selectable words would be
 * a stop of their own for a screen reader, so the row they stand in says them in its own label.
 */
export function copyable(phone: string) {
  return dialled(phone) ? null : ({ importantForAccessibility: 'no', selectable: true } as const);
}
