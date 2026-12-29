import type { DestinationInfo, DestinationSection } from '@citius/backend/customer';
import type { IconNames } from '@citius/ui';

import type { MessageKey } from '@/i18n/locales/en';

/**
 * What the traveller reads about the place, from Citius's own destination page. The words are shown
 * as written: nothing is read out of them, so a number inside a text is never offered to call.
 */

interface Topic {
  icon: IconNames;
  /** Its word in the card's line, "money". */
  word: MessageKey;
}

const TOPICS = new Map<string, Topic>([
  ['gettingAround', { icon: { ios: 'tram', md: 'tram' }, word: 'about.topic.gettingAround' }],
  ['money', { icon: { ios: 'banknote', md: 'payments' }, word: 'about.topic.money' }],
  ['food', { icon: { ios: 'fork.knife', md: 'restaurant' }, word: 'about.topic.food' }],
  ['dressAndCustoms', { icon: { ios: 'tshirt', md: 'apparel' }, word: 'about.topic.dressAndCustoms' }],
  ['plugsAndPhone', { icon: { ios: 'powerplug', md: 'power' }, word: 'about.topic.plugsAndPhone' }],
  ['usefulWords', { icon: { ios: 'text.bubble', md: 'chat' }, word: 'about.topic.usefulWords' }],
  ['emergencyNumbers', { icon: { ios: 'cross.case', md: 'medical_services' }, word: 'about.topic.emergencyNumbers' }],
  ['places', { icon: { ios: 'map', md: 'map' }, word: 'about.topic.places' }],
]);
/** The subjects the card names first, when it cannot name them all. */
const NAMED_FIRST = ['gettingAround', 'money', 'food', 'usefulWords', 'emergencyNumbers'];

/** A section's picture; one for a kind this build does not know. */
export function sectionIcon(kind: string): IconNames {
  return TOPICS.get(kind)?.icon ?? { ios: 'info.circle', md: 'info' };
}

/** The sections with something to read, in Citius's order. */
export function shownSections(info: DestinationInfo): DestinationSection[] {
  return info.sections.filter((section) => section.body.trim() || section.places?.length || section.rows?.length);
}

/** The trip's information, or null when there is none to open. */
export function infoToShow(info: DestinationInfo | undefined): DestinationInfo | null {
  return info && (info.intro.trim() || info.tripNote?.trim() || shownSections(info).length) ? info : null;
}

/** The chips' order, as places in `sections`: emergency numbers first, however far down they are. */
export function chipOrder(sections: readonly DestinationSection[]): number[] {
  const order = sections.map((_section, index) => index);
  const urgent = (index: number) => sections[index]?.kind === 'emergencyNumbers';
  return [...order.filter(urgent), ...order.filter((index) => !urgent(index))];
}

/** The words for up to five of the sections, in the page's order, for the card on the trip page. */
export function cardTopics(info: DestinationInfo): MessageKey[] {
  const kinds = [...new Set(shownSections(info).map((section) => section.kind))].filter((kind) => TOPICS.has(kind));
  const rest = kinds.filter((kind) => !NAMED_FIRST.includes(kind));
  const named = new Set([...NAMED_FIRST.filter((kind) => kinds.includes(kind)), ...rest].slice(0, NAMED_FIRST.length));
  return kinds.filter((kind) => named.has(kind)).flatMap((kind) => TOPICS.get(kind)?.word ?? []);
}

/** A key for each name, in order; a name that comes again gets a key of its own. */
export function uniqueKeys(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return `${count}:${name}`;
  });
}

/** One key for each section, the same for a section that stays while others come and go. */
export function sectionKeys(sections: readonly DestinationSection[]): string[] {
  return uniqueKeys(sections.map((section) => `${section.kind} ${section.title}`));
}

/**
 * Whether a value reads as two short numbers in one ("100-112", "112 (24)"): with no country code,
 * more than one group of digits, and all of them three long or fewer than seven digits in all.
 */
function severalNumbers(value: string) {
  const groups = value.match(/\d+/g) ?? [];
  return groups.length > 1 && (groups.every((group) => group.length === 3) || groups.join('').length < 7);
}

/** What offices put between the digits of one number: spaces, dots, hyphens and dashes. A line break is none, as it parts two numbers. */
const BETWEEN = '[ .\\-\\u00a0\\u2010-\\u2013]';
const WRITTEN = new RegExp(`^\\+?(?:\\d|\\(|\\)|${BETWEEN})+$`);
/** A word after the number that says only whose or what kind it is. */
const KIND = /\s*\((?:mobile|mob|cell|office|home|work|whatsapp)\)$/i;
/** The country code a number opens with: one digit, the two-digit ones, else three. */
const COUNTRY = /^\+(?:1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|\d{3})/;
/** Where a zero after the country code is part of the number (Italy, San Marino, Ivory Coast, Gabon, Congo), or there is none to leave out (+1). */
const ZERO_STAYS = new Set(['+1', '+39', '+225', '+241', '+242', '+378']);
const TRUNK_ZERO = new RegExp(`^${BETWEEN}*\\(0\\)`);
const AREA = new RegExp(`^(${BETWEEN}*)\\((\\d{1,5})\\)`);

const digitsOf = (text: string) => text.replace(/\D/g, '');

/**
 * Whether what is written may be a number and something more: a short piece after a long one, which is
 * an extension or the end of a range ("250 0001 24", "2500001-05"), or two long pieces, two numbers.
 */
function saysMore(text: string) {
  const groups = text.match(/\d+/g) ?? [];
  const [last = '', before = ''] = [groups.at(-1), groups.at(-2)];
  return (last.length < 3 && before.length > 3) || groups.filter((group) => group.length > 5).length > 1;
}

/** "+81 (0)3 3833 0111": the "(0)" is for calls inside the country only. An area code may stand in brackets right after the country's. */
function fromAbroad(text: string) {
  const country = COUNTRY.exec(text)?.[0];
  if (!country) return null;
  const written = text.slice(country.length);
  const inside = TRUNK_ZERO.test(written);
  if (inside && ZERO_STAYS.has(country)) return null;
  const rest = inside ? written.replace(TRUNK_ZERO, '') : written.replace(AREA, '$1$2 ');
  // Any other bracket may hold an extension, or a second number.
  if (/[()]/.test(rest) || saysMore(rest)) return null;
  const national = digitsOf(rest);
  // A zero with no brackets, or inside the area code's, is left out in most countries and dialled in some.
  if (national.startsWith('0') && !ZERO_STAYS.has(country)) return null;
  // Every Indian number has ten digits: any more is an extension written beside it.
  if (country === '+91' && national.length !== 10) return null;
  const number = country + national;
  return number.length > 7 && number.length < 17 ? number : null;
}

/** A number as it is dialled inside its country, "(0194) 250 0001", or a service's, "110". */
function fromInside(text: string) {
  const alone = /^\(([^()]+)\)$/.exec(text)?.[1] ?? text;
  // Brackets hold an area code when a whole number follows; at the end they hold something else.
  const areas = [...alone.matchAll(/\(\d+\)/g)];
  if (areas.some((area) => digitsOf(alone.slice(area.index + area[0].length)).length < 5)) return null;
  if (/[()]/.test(alone.replace(/\(\d+\)/g, '')) || severalNumbers(alone) || saysMore(alone)) return null;
  const number = digitsOf(alone);
  // "00" opens a call abroad from some countries and an ordinary number in others (Japan).
  if (number.startsWith('00') && number.length > 6) return null;
  return number.length > 1 && number.length < 13 ? number : null;
}

/**
 * What to dial for a phone number as an office wrote it: the one rule for every Call button. Null when
 * it is anything but one number a phone can call (letters, "ext. 24", "/", two numbers): it is then
 * shown with no button, as a wrong number is worse than none.
 */
export function dialled(value: string): string | null {
  const text = value.trim().replace(KIND, '');
  if (!WRITTEN.test(text)) return null;
  return text.startsWith('+') ? fromAbroad(text) : fromInside(text);
}
