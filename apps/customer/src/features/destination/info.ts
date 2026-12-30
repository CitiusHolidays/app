import type { DestinationInfo, DestinationSection } from '@citius/backend/customer';
import type { IconNames } from '@citius/ui';

import type { I18n } from '@/i18n/i18n';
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

/** What the server calls a section when the office has given it no title of its own. */
const SERVER_TITLES: Record<string, string> = {
  dressAndCustoms: 'dress and customs',
  emergencyNumbers: 'emergency numbers',
  food: 'food',
  gettingAround: 'getting around',
  money: 'money',
  places: 'places',
  plugsAndPhone: 'plugs and phone',
  usefulWords: 'useful words',
};

/** A section's heading: the app's own word where the server's stands, in the traveller's language, else what the office typed. */
export function sectionTitle(t: I18n['t'], { kind, title }: Pick<DestinationSection, 'kind' | 'title'>) {
  const topic = TOPICS.get(kind);
  if (!topic || title.trim().toLowerCase() !== SERVER_TITLES[kind]) return title;
  const word = t(topic.word);
  return word.charAt(0).toLocaleUpperCase() + word.slice(1);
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
