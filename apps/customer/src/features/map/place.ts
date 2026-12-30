import { NAMESAKES } from './namesakes';
import { ISLAND, KIND_WORDS, misspelt, placeKey, plainName, plainWords, sortOf } from './words';

/**
 * Which town a stop or a day is in, for certain. A wrong place is worse than none, and the right one may be missing from the
 * list (`places-list.ts`), so a town has to show it is meant.
 * - A stop is in the town that its own words say: "Amber Fort, Jaipur", "Mysore Zoo". Only that town goes into a search.
 * - A day is in the one town that its title and lines name, with nothing that could be another, known or not; or in the
 *   trip's one town, when nothing in the whole plan names a place outside it. That is for the panel, and for no search.
 * - A name that several towns have is none of them, unless the line itself tells which: by a state, or a town beside it.
 * Only towns have a pin (`SIGHTS_HAVE_PINS`), and only on the lines that name them.
 */

/**
 * Whether a temple, a fort, a beach or an airport has a pin of its own. Off: the list's sources put a few of them in the
 * wrong place, and nothing on the phone can tell which. On, a sight is pinned by its whole name where the town of its line or
 * its day has the only one.
 */
export const SIGHTS_HAVE_PINS: boolean = false;

export type PlaceKind = 'area' | 'sight' | 'station' | 'town';

/** A place in the list, found by one of its names. */
export interface Found {
  /** The state it is in (GeoNames' code), within its country; near a border, the ones it may be in. */
  area: string;
  country: string;
  id: number;
  kind: PlaceKind;
  lat: number;
  lng: number;
  name: string;
  /** The name it was found by, in plain letters. */
  plain: string;
  /** How well known: about how many languages write about it. */
  rank: number;
  /**
   * Found by a part of its name: without the word for what it is (`sort`: "Shalimar", for Shalimar Bagh) or without its
   * town (`town`: "Gold Souk", for Dubai Gold Souk). Null: by a whole name.
   */
  short: 'sort' | 'town' | null;
  /** What sorts of place it is, as bits (`sortOf`). For a state: how far its towns reach from its middle, in km. */
  sorts: number;
  /** Where it is is known well enough for a pin. A town that is not still says where the trip is. */
  sure: boolean;
}

export interface Placed {
  lat: number;
  lng: number;
  /** It is the town the line is in, and the line is about something there: the maps app has to look for the words. */
  loose?: true;
  name: string;
  /** Its own words say it is there: the town as they write it, and the part of the trip it is in, as the office calls it. */
  said?: readonly string[];
}

export interface LineToPlace {
  key: string;
  /** The office's own words for the map, which lead; null: none. */
  map: string | null;
  /** What is written under it, a sentence each. Only asked whether it names a place outside the town of the day or the trip. */
  notes?: readonly string[];
  /** The day's title, which says nothing of when. */
  title?: true;
  /** The line as shown. */
  words: string;
}

export interface TripToPlace {
  /** What else is written of the trip: its introduction, the hotels. Only asked whether it names a place outside the trip's town. */
  aside?: readonly string[];
  /** The lines of each day, in order. */
  days: readonly (readonly LineToPlace[])[];
  destination: string;
}

/** The names by their key, as `placeKey` makes it. */
export type Names = ReadonlyMap<string, readonly Found[]>;

/** The longest name looked for, in words ("Sheikh Zayed Grand Mosque"). */
const MOST_WORDS = 5;
/** How far from a town of the destination a stop may be, and from the middle of a state. */
const NEAR_TOWN = 150;
/** And one that is known the world over: people go from Delhi to Agra and Jaipur. */
const DAY_TRIP = 250;
const NEAR_AREA = 90;
/** How far a sight may be from the town it goes by, and a part of a town from its middle. */
const BY_TOWN = 25;
const DISTRICT = 12;
/** A state no larger than this is as good as a town (Goa, Bali). */
const SMALL_AREA = 45;
/** The most between two towns of a line, for the one to tell which the other is; and of a day with no journey. */
const ONE_DAY = 150;
/** How well known a town has to be to be the one of its name; and to go by another name than its own. */
const FAMOUS = 20;
const RENOWNED = 50;
/** Two finds this near are one spot; two of a town. */
const SAME_SPOT = 1.5;
const SAME_TOWN = 5;

export function kilometres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Time of the traveller's own: no pin, whatever town it names. */
const OWN_TIME = /\b(?:free (?:time|day|morning|afternoon|evening)|(?:day|morning|afternoon|evening) (?:free|off)|at leisure|leisure|own arrangements?|on your own|rest day|day at rest)\b/i;
/** The words of a journey: its line is about where it ends. */
const JOURNEY = /\b(?:arrive|arrival|coach(?:es)?|depart|departure|drive|flight|fly|head|journey|land(?:ing|s)? in|leave|leaves|onward|proceed|return|road trip|train|transfer|travel)\b/i;
/**
 * The words a line may say beside a town's name and still be about the town itself. With any other ("Dubai fountain
 * show", "check-in at a hotel in Ubud", "Mount Fuji") it is about something in or near it, and the town's pin would be wrong.
 */
const OF_TOWN = new Set(
  (
    'a about after afternoon all along am an and approx around arrival arrive arrives at back before bullet bus by car city coach coaches continue day days depart ' +
    'departure dinner drive early evening excursion explore fly for free from full guided half head hour hours hrs in into journey late leave leaves leisure local ' +
    'lunch morning night noon of old on onward orientation our overnight pm proceed return returning road shop shopping sightseeing stop stroll the then this ' +
    'through to today tour towards town train transfer travel trip valley village visit walk walking we with'
  ).split(' '),
);
/** What may stand beside a sight's name and leave it that sight, beside `OF_TOWN`: what is done there, and when. */
const OF_SIGHT = new Set('aarti boat camel climb cruise dance darshan dhow dip elephant entry fireworks half hike jeep kecak laser light lighting morning museum only optional photo photos picnic ride safari session shikara show sound stay steps sunrise sunset swim tasting ticket tickets treasury trek trekking viewing visits walkway'.split(' '));
/** Words that see a place from another. */
const SEEN_FROM_AFAR = /\bviews?\b/i;
/** After "Ubud:" the words are what is done there, so more may follow; not these, which have a place of their own. */
const OWN_PLACE = new Set('airport camp castle church fort fountain hotel mall mosque museum palace park resort station temple tower zoo'.split(' '));
/** Words that name no place, with a capital or without. Any other word with a capital is a name the line has to account for. */
const PLAIN = new Set(
  (
    'a about activity activities adventure after afternoon air all along also am an and approx arrival arrivals arrive arrives around assemble at atv award awards ' +
    'back backwater balloon banquet bar bay bbq be beach before begins bike blue board boat boating bonfire boutique breakfast briefing brunch buffet bus by ' +
    'cable cafe camel camp camping canal car carriage catch celebration ceremony check checkin checkout city class classes climb coach coaches coffee conference ' +
    'continue cooking craft crossing cruise cultural culture dance day days delegates demonstration depart departs departure desert dhow dinner dip direct district ' +
    'dive dolphin downtown drive drop dune early elephant embark end enjoy enroute entry evening excursion experience explore express family farewell farm ferry ' +
    'festival fireworks first fish fishing flight floating flower fly food foot for forest free freshen fresh from full gala game gather gathering gentlemen get ' +
    'glass go gondola grand great group guests guide guided half halt handicraft harbour head health heritage high hike hiking historic history home horse hot hotel ' +
    'hour hours houseboat houseboats hrs ice if in inaugural including india indian indoor international into island islands it jeep jetty join journey jungle kayak kayaking ' +
    'kids ladies lamp land last late leave leaves leisure level light lights local lobby lodge lounge low lower luggage lunch luxury magic main major make many meal ' +
    'meals meet meeting mehendi members metro mid midday morning motor music mughal my national near new next night no noon north northern note of off office old ' +
    'on onboard only onward open optional or orientation other our outdoor over overnight own pack packed paddy para paragliding part party per performance photo ' +
    'photography photos pick pickup picnic pilgrimage pm pony pool pooja port post pre prayer prayers presentation private proceed programme puja quick rafting rail railway ' +
    'raft rainforest ready refreshments relax religious reach remaining reporting reserve resort rest restaurant return returning rice ride riding river road rooftop ' +
    'room royal safari saffron sail sailing sandal sea seaside second see self service session set shikara shop shopping short show sightseeing sit site ski skiing ' +
    'skywalk sleeper small snacks snorkeling snorkelling snow some sound south southern spa special speed speedboat speech spice spices spot stage stargazing start starts ' +
    'station stay steam stop stops store street stroll sufi sunrise sunset supper surf surfing swim swimming table take taxi tea team temple the then third this time ' +
    'to today together toy tour tourist tours traditional train transfer transfers transit travel trek trekking trip trishaw tuk upper van vegetarian via view views village visit ' +
    'visits volcano walk walking warm water way we wedding welcome wellness west western whale white wildlife wine with workshop yacht yoga you your zip zipline ' +
    'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december'
  ).split(' '),
);
/** Towns that are words too: a name only after "in", "at", "to", "from" ("Nice walk", "a night in Nice"). */
const ALSO_WORDS = new Set('bar bath batman best bon chairs deal hope hull lens male mandi mary mine nice orange over paradise police reading rest sale salon sandwich spa split sun tours victory ville welcome wells'.split(' '));
const IN = new Set(['at', 'for', 'from', 'in', 'near', 'of', 'to', 'towards']);

interface Word {
  /** Starts with a capital, in a line that does not write everything one way. */
  capital: boolean;
  /** A colon stands before it: what is before names the place ("Ubud: rice terraces"). */
  colon: boolean;
  /** As written. */
  text: string;
  /** A comma, a dash or the like stands before it. */
  cut: boolean;
  plain: string;
}

function wordsOf(line: string): Word[] {
  // To land in a town is to arrive there; what one lands at is the airport.
  const text = line.replace(/\bland(?:ing|s)? in\b/i, 'Arrive in');
  const parts = [...text.matchAll(/[\p{L}\p{M}\p{N}'’`&.-]*[\p{L}\p{N}]/gu)];
  const letters = text.replace(/[^\p{L}]/gu, '');
  // "VISIT DAL LAKE" and "visit dal lake" say nothing with their capitals: there every word that is not plain is a name.
  const oneWay = letters === letters.toUpperCase() || letters === letters.toLowerCase();
  let end = 0;
  return parts.flatMap((part) => {
    const between = text.slice(end, part.index);
    end = part.index + part[0].length;
    const cut = /[,;:()/|+–—-]/.test(between);
    const colon = between.includes(':');
    return part[0].split(/-/).flatMap((piece, index) => {
      const plain = plainWords(piece).join('');
      if (!plain) return [];
      return [{ capital: oneWay ? !/^\d+$/.test(plain) : /^\p{Lu}/u.test(piece.replace(/^['’`]/, '')), colon: index === 0 && colon, cut: index === 0 && cut, plain, text: piece }];
    });
  });
}

const isPlain = (word: string) => PLAIN.has(word) || KIND_WORDS.has(word) || /^\d/.test(word) || word.length < 2;

/** Every run of up to five words, longest first at each start: the names a line may hold. */
function* runs(words: readonly Word[]) {
  for (let from = 0; from < words.length; from += 1) {
    for (let to = Math.min(words.length, from + MOST_WORDS); to > from; to -= 1) yield { from, name: words.slice(from, to).map((word) => word.plain).join(''), to };
  }
}

/** Tours by a name that is no place's. */
const TOURS: Record<string, string> = { goldentriangle: 'Delhi, Agra, Jaipur' };
const whereTo = (destination: string) => TOURS[plainName(destination)] ?? destination;

/** The keys to look up for a trip, each once. */
export function keysOf({ aside = [], days, destination }: TripToPlace): string[] {
  const texts = [whereTo(destination), ...aside, ...days.flatMap((day) => day.flatMap((line) => [line.words, line.map ?? '', ...(line.notes ?? [])]))];
  const keys = new Set<string>();
  for (const text of texts) for (const run of runs(wordsOf(text))) if (run.name.length > 2) keys.add(placeKey(run.name));
  return [...keys];
}

/** What the names in `names` say for `name`: written so, by a part of a name, or with a slip of the pen. */
function calledSo(names: Names, name: string) {
  const all = names.get(placeKey(name)) ?? [];
  const exact = all.filter((found) => found.plain === name);
  return { exact: exact.filter((found) => !found.short), short: exact.filter((found) => found.short), slip: all.filter((found) => found.plain !== name && !found.short && misspelt(name, found.plain)) };
}

/* ---- the destination ---- */

/**
 * Whether the place a trip is named after can be no other: it goes by that very name, and none shares it, but for a place
 * far better known than all of them. "Sangla" is no Sangli, "Mount Abu" no Abu, and "Sur River" no Sur.
 */
function isSureOf(place: Found, exact: readonly Found[], [before, after]: readonly (Word | undefined)[]) {
  // A state or country is what it says, but for a slip of the pen for one far away.
  if (place.kind === 'area') return exact.includes(place) || isCountry(place) || place.country === 'IN' || !!place.short;
  const isFamous = place.rank >= RENOWNED && isOwnName(place);
  if ((before && sortOf(before.plain)) || !exact.includes(place)) return false;
  if (!isFamous && ((after && sortOf(after.plain)) || (place.rank < RENOWNED && !isOwnName(place)) || NAMESAKES.has(place.plain))) return false;
  // Dammam goes by Daman too: against a well known place only those count that have the name as their own.
  const same = exact.filter((other) => other.kind !== 'area' && other.kind !== 'station' && (!isFamous || isOwnName(other)));
  return same.every((other) => kilometres(other, place) <= BY_TOWN) || (place.rank >= RENOWNED && outstanding(same, BY_TOWN, 3) === place);
}

/** Trips by these names go to the one in India, though Japan has a Kochi too and Chennai a Manali. */
const INDIAN = new Set(['kochi', 'manali']);

/** Whether `place` is one of those, and no line names a state, a country or a town that another of its name is in or near. */
function isIndian(place: Found, exact: readonly Found[], lines: readonly string[], names: Names) {
  if (place.country !== 'IN' || !INDIAN.has(place.plain)) return false;
  const others = exact.filter((other) => other.kind !== 'station' && kilometres(other, place) > BY_TOWN);
  const isBy = (found: Found, one: Found) => (found.kind === 'area' ? isIn(one, found) : isTownFound(found) && found.rank >= FAMOUS && isOwnName(found) && (one.country !== 'IN' ? found.country === one.country : kilometres(found, one) <= ONE_DAY));
  const said = lines.flatMap((line) => [...runs(wordsOf(line))].flatMap(({ name }) => (name === place.plain || isPlain(name) ? [] : calledSo(names, name).exact)));
  return !said.some((found) => !isBy(found, place) && others.some((other) => isBy(found, other)));
}

/** Whether `text` names `place` as `name`, and the state or country it is in. */
function saysWhere(text: string, name: string, place: Found, names: Names) {
  const said = [...runs(wordsOf(text))].map((run) => run.name);
  return said.includes(name) && said.some((part) => calledSo(names, part).exact.some((area) => area.kind === 'area' && isIn(place, area)));
}

/**
 * The parts of the world a trip's destination names: "Japan: Tokyo and Kyoto" is Japan, Tokyo and Kyoto. `sureBy`: only
 * those that can be no other (`isSureOf`), or whose state or country the destination or one of these lines says, or that
 * are near another one that it names.
 */
export function scopeOf(destination: string, names: Names, sureBy?: readonly string[]): Found[] {
  const words = wordsOf(whereTo(destination));
  const named: { colon: boolean; could: readonly Found[]; isSure: (place: Found) => boolean }[] = [];
  let upTo = 0;
  for (const run of runs(words)) {
    if (run.from < upTo || run.name.length < 3) continue;
    const said = calledSo(names, run.name);
    // "India" is a common word on a plan, and a country here.
    if (run.to - run.from === 1 && isPlain(run.name) && !said.exact.some((found) => found.kind === 'area')) continue;
    const { exact, short, slip } = said;
    // A state or country, a town, or an island; the best known first, and India's of two alike (Punjab).
    const best = (list: readonly Found[], least: number) =>
      list.filter((found) => found.rank >= least && found.kind !== 'station').sort((a, b) => b.rank - a.rank || Number(b.country === 'IN') - Number(a.country === 'IN'));
    // By its own name before one that only also goes by it: Parma is no Perm.
    // The USA is no Usa in Japan.
    const country = exact.filter((found) => isCountry(found) && found.rank > most(exact.filter(isTownFound)));
    const could = [country, best(exact.filter(isExactName), FAMOUS), best(exact, 5), best(short, 30), best(slip, 30)].find((list) => list.length);
    if (!could) continue;
    const next = [words[run.from]!.cut ? undefined : words[run.from - 1], words[run.to]?.cut ? undefined : words[run.to]];
    const isSure = (place: Found) => !sureBy || isSureOf(place, exact, next) || isIndian(place, exact, sureBy, names) || sureBy.some((line) => saysWhere(line, run.name, place, names));
    named.push({ colon: words.slice(1, run.from + 1).some((word) => word.colon), could, isSure });
    upTo = run.to;
  }
  const areas = named.flatMap(({ could: [first] }) => (first?.kind === 'area' ? [first] : []));
  const sure = named.flatMap(({ could: [first], isSure }) => (first && first.kind !== 'area' && isSure(first) ? [first] : []));
  const keep = (place: Found, isSure: (place: Found) => boolean) => (isSure(place) || sure.some((other) => kilometres(other, place) <= ONE_DAY) ? place : []);
  return named.flatMap(({ colon, could, isSure }) => {
    if (could[0]!.kind === 'area' || !areas.length) return cityOf(could) ?? keep(could[0]!, isSure);
    const inside = could.find((found) => areas.some((area) => within(found, area)));
    // "Himachal: Shimla and Manali": what a colon adds is a part of it. "Kashmir and Delhi": beside it, and a place of its own.
    const other = colon ? null : outstanding(could.filter((found) => found.kind !== 'area' && !areas.some((area) => within(found, area))), SAME_TOWN, 3);
    if (other && other.rank >= FAMOUS && (!inside || other.rank >= 3 * inside.rank || (!isExactName(inside) && isExactName(other)))) return keep(other, isSure);
    return inside ?? [];
  });
}

/** Countries that are one town and what is round it. */
const CITY_STATES = new Set(['DJ', 'HK', 'KW', 'LU', 'MC', 'MO', 'SG', 'SM']);
/** The town that a region of its name is no more than: Singapore, Delhi, Dubai. */
function cityOf(could: readonly Found[]) {
  const [area] = could;
  if (area!.kind !== 'area' || !(area!.area ? area!.sorts <= SMALL_AREA : CITY_STATES.has(area!.country))) return undefined;
  return could.find((found) => isTownFound(found) && found.rank >= RENOWNED && found.plain === area!.plain && found.country === area!.country);
}

/** In the state or country `area`, or just over its border. */
function within(place: Found, area: Found) {
  // England ends at its borders.
  if (area.country !== place.country || (area.country === 'GB' && area.area !== '' && place.area.split(' ')[0] !== area.area)) return false;
  return !area.area || ` ${place.area} `.includes(` ${area.area} `) || kilometres(area, place) <= NEAR_AREA;
}

const isCountry = (part: Found) => part.kind === 'area' && !part.area;
const isTownFound = (found: Found) => found.kind === 'town';

/** In the very state or country. */
const isIn = (place: Found, area: Found) => area.country === place.country && (!area.area || ` ${place.area} `.includes(` ${area.area} `));

function inScope(place: Found, scope: readonly Found[], slip = false, least = 12) {
  // Somewhere in a whole country there is a hamlet of nearly any name: there, only places that are known count.
  return scope.some((part) => {
    if (isCountry(part)) return part.country === place.country && place.rank >= least;
    return part.kind === 'area' ? within(place, part) : kilometres(part, place) <= (place.rank >= RENOWNED && !slip ? DAY_TRIP : NEAR_TOWN);
  });
}

/* ---- a line ---- */

interface Span {
  /** A state or country by its own name: it tells towns of one name apart. */
  area?: Found;
  from: number;
  /** The places it could be, all in the destination, found by the likeliest way of writing: towns, or else sights. */
  could: readonly Found[];
  /** Written as one of the place's whole names, or with a slip. */
  how: 'slip' | 'whole';
  /** A hamlet's name, and far more often a town's written wrong. */
  doubted?: true;
  /** A town or region outside the trip: the name is no place here. */
  outside?: true;
  /** How well known the best known place of this very name is that is not in the trip. */
  rival: number;
  /** Several towns of the trip have the name, however little known. */
  shared: readonly Found[];
  /** The name as written. */
  text: string;
  to: number;
}

/** A name of nothing but common words ("City Palace", "Monkey Forest"): every town could have one. */
const isCommon = (words: readonly Word[]) => words.every((word) => isPlain(word.plain));
const most = (list: readonly Found[]) => Math.max(0, ...list.map((found) => found.rank));
const fits = (found: Found, sort: number) => (found.sorts & sort) !== 0;

function spansOf(words: readonly Word[], names: Names, scope: readonly Found[]): Span[] {
  const spans: Span[] = [];
  // From a town one goes anywhere: in a trip to Sendai, Kawasaki is the great one, not the small one near by.
  const onlyTowns = scope.every(isTownFound);
  let upTo = 0;
  for (const run of runs(words)) {
    if (run.from < upTo || run.name.length < 3) continue;
    const inside = words.slice(run.from, run.to);
    // A name does not run over a comma or a dash.
    if (inside.slice(1).some((word) => word.cut)) continue;
    if (!inside.some((word) => word.capital)) continue;
    const text = inside.map((word) => word.text).join(' ');
    const lone = inside.length === 1;
    const common = isCommon(inside);
    if (lone && (common || !inside[0]!.capital)) continue;
    // "The Walk" is a street in Dubai, and a walk: common words name a place only with one for its sort.
    if (common && !inside.some((word) => sortOf(word.plain))) continue;
    if (lone && ALSO_WORDS.has(run.name) && !IN.has(words[run.from - 1]?.plain ?? '')) continue;
    // "Udaipur City Palace" is the City Palace of Udaipur, not the palace of Udaipur City.
    if (inside.length === 2 && inside[1]!.plain === 'city' && run.to < words.length && !words[run.to]!.cut) continue;
    // "Tea at", "The Palace": a name neither starts nor ends with a joining word.
    const ends = [inside[0]!.plain, inside.at(-1)!.plain];
    if (ends.some((end) => IN.has(end) || end === 'and')) continue;
    const { exact, short, slip } = calledSo(names, run.name);
    const said = inside.reduce((all, word) => all | sortOf(word.plain), 0);
    // An airport called "Jodhpur" is no Jodhpur: a station is meant only where the line says station.
    const here = (list: readonly Found[], least: number, isSlip = false) => list.filter((found) => found.kind !== 'area' && (found.kind !== 'station' || fits(found, said)) && found.rank >= least && inScope(found, scope, isSlip));
    const all = here(exact, 1);
    // Of a town and a sight of one name, the better known is meant.
    const towns = all.filter(isTownFound);
    const sights = all.filter((found) => !isTownFound(found));
    // A sight goes by a part of its name too ("Fushimi Inari", for its shrine): known, though not certain.
    const whole = towns.length && most(towns) >= most(all) ? towns : sights.length ? sights : here(short, lone ? 5 : 3);
    const sort = sortOf(ends[1]!);
    // Written right, for a place of the trip too little known to be taken, it is no slip for another.
    const slipped = common || exact.some((place) => place.kind !== 'station' && scope.some((other) => other.country === place.country)) ? [] : here(slip, 8, true).filter((found) => !sort || fits(found, sort));
    // "Munnur" is a village, and far more often Munnar written wrong: either could be meant.
    const doubted = most(slipped) >= 20 && most(slipped) >= 2 * most(whole);
    const areas = [...exact, ...slip].filter((found) => found.kind === 'area' && scope.some((other) => other.country === found.country));
    const found: Pick<Span, 'could' | 'how'> = whole.length ? { could: doubted ? [] : whole, how: 'whole' } : { could: slipped, how: 'slip' };
    const elsewhere = exact.filter((place) => (place.kind === 'town' || place.kind === 'area') && !inScope(place, scope) && !scope.some((part) => part.id === place.id || (part.country === place.country && !place.area && place.kind === 'area')));
    const rival = most(elsewhere);
    const isPart = scope.some((part) => part.kind === 'area' && exact.some((place) => place.id === part.id));
    // "On Dal lake" is no Ondal: a name abroad has its capitals.
    const abroad = rival >= FAMOUS && !isPart && inside[0]!.capital && inside.at(-1)!.capital && (found.how === 'slip' || (found.could.every(isTownFound) && (((most(found.could) < FAMOUS || onlyTowns) && rival >= 3 * most(found.could)) || (rival > most(found.could) && !found.could.some(isExactName)))));
    const shared = exact.filter((place) => isTownFound(place) && inScope(place, scope, false, 0));
    if (abroad) {
      spans.push({ could: [], from: run.from, how: 'whole', outside: true, rival, shared, text, to: run.to });
      upTo = run.to;
      continue;
    }
    if (!whole.length && !found.could.length && !areas.length && !scope.some((other) => other.plain === run.name)) continue;
    // A state or the destination itself is accounted for, and is no pin.
    const isArea = areas.length > 0 && !found.could.some((place) => isTownFound(place) && place.rank >= 20);
    const area = areas.find((place) => place.plain === run.name);
    spans.push({ ...found, could: isArea ? [] : found.could, from: run.from, rival, shared, text, to: run.to, ...(area ? { area } : {}), ...(doubted && whole.length ? { doubted } : {}) });
    upTo = run.to;
  }
  return spans;
}

/** What a line comes to. */
interface Read {
  /** The states and countries it names. */
  areas: readonly Found[];
  /** The one town that it says it is in: "Amber Fort, Jaipur". */
  by: Span | null;
  /** A journey, and a name nobody knows. */
  leaves: boolean;
  /** The town is meant, but the line is about something in it. */
  loose: boolean;
  /** Null: the line is about no place, or about one that is not known. */
  span: Span | null;
  /** All the towns it names, in the trip or not. */
  towns: readonly Span[];
  /** A name nobody knows, that may be a town's: alone on the line, or where a journey ends. */
  unknown: boolean;
}

const NOWHERE: Read = { areas: [], by: null, leaves: false, loose: false, span: null, towns: [], unknown: false };

/** The sights a line can be about: the words right after the name, up to the next comma, colon or joining word, have to fit. */
function sightsOf(words: readonly Word[], { could, to }: Span) {
  const end = words.findIndex((word, index) => index >= to && (word.cut || word.colon || IN.has(word.plain) || /^(?:and|then|with)$/.test(word.plain)));
  const after = words.slice(to, end < 0 ? undefined : end).map(({ plain }) => plain);
  if (!after.every((plain) => sortOf(plain) || OF_TOWN.has(plain) || OF_SIGHT.has(plain) || /^\d/.test(plain))) return [];
  return could.filter((sight) => after.every((plain) => !sortOf(plain) || fits(sight, sortOf(plain))));
}

/** A journey from one town to another, not a ride within one. */
const FAR_JOURNEY = /\b(?:arrive|arrival|bullet|drive|ferry|flight|fly|flies|head|onward|proceed|road trip|sail|train|travel)\b/i;
/** "From Delhi" is where it began. */
const COMES_FROM = /^(?:from|ex)$/;
const beside = ({ plain }: Word) => OF_TOWN.has(plain) || IN.has(plain) || /^\d/.test(plain);
const isName = ({ capital, plain }: Word) => capital && (ALSO_WORDS.has(plain) ? !PLAIN.has(plain) : !isPlain(plain) && !OF_TOWN.has(plain));

/** Whether a line goes to a place nobody knows: "Drive to Quexley", "Arrive Quexley". */
function goesNowhereKnown(text: string, words: readonly Word[], spans: readonly Span[]) {
  if (!FAR_JOURNEY.test(text)) return false;
  const to = words.findLastIndex((word, index) => word.plain === 'to' && words[index + 1]?.capital);
  const start = Math.max(to, words.findLastIndex((word) => FAR_JOURNEY.test(word.plain))) + 1;
  if (spans.some((span) => span.from >= start && (span.could.length || span.area))) return false;
  const end = words.slice(start);
  const rest = end.findIndex((word) => word.cut || word.colon || COMES_FROM.test(word.plain));
  const said = rest > 0 ? end.slice(0, rest) : end;
  return !said.some((word) => OWN_PLACE.has(word.plain)) && said.some(isName);
}

/** Where one sleeps or lands is in the town, whatever it is called. */
const LODGING = new Set(['airport', 'hotel', 'resort']);

/** What one eats at is a house, not a town. */
const MEAL = /\b(?:breakfast|brunch|dinner|lunch|supper|tea)\b/i;

function readLine(text: string, names: Names, scope: readonly Found[]): Read {
  const words = wordsOf(text);
  const spans = spansOf(words, names, scope);
  const rest = words.filter((word) => !beside(word) || isName(word));
  // "Nagano", the town, does not say that it is the Nagano of Nagano.
  const areas = spans.flatMap(({ area, could }) => (area && !could.length ? [area] : []));
  const towns = spans.filter((span) => span.outside || (span.could.length > 0 && isTown(span)));
  // "Orchard Road" is a street, and "Connaught Place".
  const isStreet = words.some((word, index) => index > 0 && word.capital && /^(?:chowk|marg|place|road|square|street)$/.test(word.plain) && isName(words[index - 1]!));
  const nameless = !spans.length && !isStreet && rest.length > 0 && rest.every(isName) && !MEAL.test(text);
  const isStray = (word: Word, index: number) => isName(word) && !spans.some(({ from, to }) => index >= from && index < to);
  const leaves = isJourney(text) && !words.some(({ plain }) => LODGING.has(plain)) && words.some(isStray);
  const read = { ...NOWHERE, areas, leaves, towns, unknown: nameless || spans.some((span) => span.doubted) || goesNowhereKnown(text, words, spans) };
  if (OWN_TIME.test(text)) return read;
  const [town, ...others] = towns;
  // After a comma or an "in", or before a colon: "Hotel Shimla" may be anywhere.
  // And "Jimbaran beach" is no Jimbaran.
  const next = town && words[town.to];
  const isSaid = town && !others.length && (!next || next.cut || next.colon || /^\d/.test(next.plain)) && !COMES_FROM.test(words[town.from - 1]?.plain ?? '') && (words[town.from]!.cut || IN.has(words[town.from - 1]?.plain ?? '') || (town.from === 0 && words[town.to]?.colon));
  // What a journey passes on its way is not where it goes.
  const end = /\s(?:via|passing|en ?route)\b/i.exec(text);
  const own = end ? wordsOf(text.slice(0, end.index)) : words;
  return { ...read, by: isSaid ? town : null, ...readNames(text, own, spans.filter((span) => span.to <= own.length && !COMES_FROM.test(words[span.from - 1]?.plain ?? ''))) };
}

const isTown = (span: Span) => span.could.every(isTownFound);

/** What the line is about, and whether that is the town itself. */
function readNames(text: string, words: readonly Word[], spans: readonly Span[]): Pick<Read, 'loose' | 'span'> {
  const nothing = { loose: false, span: null };
  const named = spans.filter((span) => span.could.length);
  const covered = (index: number) => spans.some((span) => index >= span.from && index < span.to);
  const loose = words.flatMap((word, index) => (word.capital && !covered(index) && !isPlain(word.plain) ? [index] : []));
  const first = named[0];
  if (!first || SEEN_FROM_AFAR.test(text) || spans.some((span) => span.outside)) return nothing;
  const about = (span: Span, since = 0) => {
    if (!isTown(span)) {
      const could = sightsOf(words, span);
      return could.length ? { loose: false, span: { ...span, could } } : nothing;
    }
    // "Srinagar, Uttarakhand" is about the town.
    const said = townSays(words, span, since, new Set(spans.flatMap(({ area, from, to }) => (area && from >= span.to ? words.slice(from, to) : []))));
    return said ? { loose: said === 'loose', span } : nothing;
  };
  // "Drive from Srinagar to Gulmarg", "Srinagar to Gulmarg": where it ends. An end that is not known leaves no pin.
  const to = words.findLastIndex((word, index) => word.plain === 'to' && index + 1 < words.length && (words[index + 1]!.capital || covered(index + 1)));
  if (to >= 0 && (JOURNEY.test(text) || named.some((span) => span.to <= to))) {
    const end = named.find((span) => span.from > to);
    return end && !loose.some((index) => index > to) ? about(end, to) : nothing;
  }
  // "Munnar via Kochi", "Srinagar - Gulmarg - Srinagar": a way, with no one place.
  // "Krabi: Ao Nang" is the town the line goes on to name.
  const sight = named.find((span) => !isTown(span));
  const [area, town] = named;
  const within = area?.from === 0 && named.length === 2 && words[town!.from]!.colon ? town : undefined;
  if (named.length > 1 && !sight && !within) return nothing;
  const pick = sight ?? within ?? first;
  // A name nobody knows may be what the line is about ("Taj Exotica, Dubai"). Only what comes after an "and" or a colon is another matter.
  const after = (index: number) => index >= pick.to && (words.slice(pick.to, index).some((word) => word.plain === 'and' || word.plain === 'then') || words.slice(pick.to, index + 1).some((word) => word.colon));
  return (isTown(pick) ? loose.length : loose.some((index) => !after(index))) ? nothing : about(pick);
}

/** Words that leave a line about the town itself; any other that `OF_TOWN` allows is about something there. */
const TOWN_ITSELF = /^(?:a|about|afternoon|an|and|around|arrival|arrive|arrives|at|back|bullet|bus|by|car|city|coach|coaches|day|days|depart|departure|drive|early|evening|excursion|explore|fly|for|from|full|guided|half|head|hour|hours|hrs|in|journey|late|leave|leaves|local|morning|night|of|on|onward|our|overnight|pm|proceed|return|returning|road|sightseeing|stop|stroll|the|then|this|to|today|tour|towards|town|train|transfer|travel|trip|visit|walk|walking|we|with|\d.*)$/;

/**
 * Whether a town's own pin is right for the line. Null: no, the line is about a hotel, a station or a temple there.
 * `loose`: near enough for a pin ("Seminyak beach"), and not what the line is about. `since`: where a journey's end begins.
 */
function townSays(words: readonly Word[], span: Span, since: number, state: ReadonlySet<Word>): 'loose' | 'town' | null {
  const before = words.slice(since, span.from);
  const after = words.slice(span.to).filter((word) => !state.has(word));
  const allowed = (word: Word) => OF_TOWN.has(word.plain) || IN.has(word.plain) || /^\d/.test(word.plain);
  if (!before.every(allowed)) return null;
  const label = span.from === 0 && after[0]?.colon;
  if (label ? after.some((word) => OWN_PLACE.has(word.plain)) : !after.every(allowed)) return null;
  return [...before, ...after].every((word) => TOWN_ITSELF.test(word.plain)) ? 'town' : 'loose';
}

/* ---- the trip ---- */

/** Where the trip is: a town, or a state or island small enough to be as good as one. */
interface Base extends Placed {
  /** How far it reaches, in km. */
  reach: number;
}
const baseOf = ({ kind, lat, lng, name, sorts }: Found): Base => ({ lat, lng, name, reach: kind === 'area' ? sorts : 0 });
const away = (found: { lat: number; lng: number }, bases: readonly Base[]) => Math.min(...bases.map((base) => kilometres(found, base) - base.reach));

/** The one a name means, of all that have it: the best known when it is far better known than the others, else none. */
function outstanding(could: readonly Found[], apart: number, times: number): Found | null {
  const sorted = [...could].sort((a, b) => b.rank - a.rank);
  const top = sorted[0];
  // Another name of a well known place is also the own name of one near by: either may be meant.
  if (top && !isExactName(top) && sorted.some((found) => found.kind === top.kind && found.plain === plainName(found.name) && found.rank * 8 >= top.rank && kilometres(found, top) > apart)) return null;
  const next = top && sorted.find((found) => kilometres(found, top) > apart);
  return top && (!next || top.rank >= times * next.rank) ? top : null;
}

/** Found by its own name, however that is spelt, not by another it also has. */
const isOwnName = (found: Found) => isExactName(found) || misspelt(found.plain, plainName(found.name));
/** "Hava Mahal" is Hawa Mahal and Kochi is Kōchi-shi, with the word for a city; Rama VII Bridge is not Rama VIII Bridge. */
function isExactName({ name, plain }: Found) {
  const own = plainName(name);
  return plain === own || own === `${plain}shi` || (own.length === plain.length && placeKey(plain) === placeKey(name));
}

/** What a line says beside a town's name, and where the trip is. */
interface Told {
  areas: readonly Found[];
  bases: readonly Base[];
  /** The other towns of the line. */
  beside: readonly Found[];
}

/** The town a name means: the only one of the trip that has it, or that the line tells it by; and one well known, or close to where the trip is. */
function settleTown({ could, how, rival, shared }: Pick<Span, 'could' | 'how' | 'rival' | 'shared'>, { areas, bases, beside }: Told): Found | null {
  const inArea = (town: Found) => areas.some((area) => area.area && isIn(town, area));
  const near = (town: Found) => beside.some((other) => kilometres(other, town) <= ONE_DAY);
  const tells = [inArea, near].find((told) => shared.some(told)) ?? (() => true);
  const written = shared.filter((town) => town.plain === plainName(town.name));
  const own = (written.length ? written : shared).filter(tells);
  if (own.some((town) => kilometres(town, own[0]!) > BY_TOWN)) return null;
  const towns = could.filter((found) => isTownFound(found) && tells(found));
  const known = outstanding(towns, SAME_TOWN, 3);
  // By another of its names ("Hiroshima" is also a small Kitahiroshima), only a town that is well known indeed.
  if (known && known.rank >= (isOwnName(known) ? FAMOUS : RENOWNED) && (isExactName(known) || known.rank > rival)) return known;
  const close = outstanding(towns.filter((found) => bases.length && away(found, bases) <= BY_TOWN), SAME_TOWN, 3);
  return close && how === 'whole' && 3 * close.rank > rival ? close : null;
}

/** The town in a sight's own name, when the list has that sight by that town: "Mysore Zoo", "Udaipur City Palace". */
function townInName(text: string, names: Names, scope: readonly Found[]): { text: string; town: Found } | null {
  const words = wordsOf(text);
  const joined = (from: number, to: number) => words.slice(from, to).map((word) => word.plain).join('');
  for (const { from, name, to } of runs(words)) {
    if (words.slice(from + 1, to).some((word) => word.cut)) continue;
    for (const part of runs(words.slice(from, to))) {
      const sights = (called: string) => calledSo(names, called).exact.filter((found) => found.kind === 'sight' || found.kind === 'station');
      // The whole name is of one place; "City Palace", after the town, may be of many.
      const [whole, rest] = [sights(name).filter((sight) => inScope(sight, scope, false, 0)), part.from === 0 ? sights(joined(from + part.to, to)) : []];
      const isBy = (town: Found) => (whole.length ? whole.every((sight) => kilometres(sight, town) <= BY_TOWN) : rest.some((sight) => kilometres(sight, town) <= BY_TOWN));
      const towns = part.name === name ? [] : calledSo(names, part.name).exact.filter((found) => isTownFound(found) && found.rank >= FAMOUS && inScope(found, scope) && isBy(found));
      if (towns[0]) return { text: words.slice(from + part.from, from + part.to).map((word) => word.text).join(' '), town: towns[0] };
    }
  }
  return null;
}

/** The sight a line means by the towns `bases`: the only one of its name there, or far the best known. */
const settleSight = ({ could }: Span, bases: readonly Base[]) => outstanding(could.filter((found) => !found.short && bases.length && away(found, bases) <= BY_TOWN), SAME_SPOT, 3);

/** A state or an island as small as a town. */
const isSmall = (part: Found) => (part.kind === 'area' ? part.area !== '' && part.sorts <= SMALL_AREA : fits(part, ISLAND));

/** The line as the office wrote it for the map, else as shown. */
function readBoth(line: LineToPlace, names: Names, scope: readonly Found[]): Read {
  const shown = readLine(line.words, names, scope);
  if (!line.map) return shown;
  const mapped = readLine(line.map, names, scope);
  // A town that either names is a town of the day.
  const both = { areas: [...mapped.areas, ...shown.areas], by: mapped.by ?? (mapped.towns.length ? null : shown.by), leaves: shown.leaves || mapped.leaves, towns: [...mapped.towns, ...shown.towns], unknown: shown.unknown };
  return mapped.span ? { ...mapped, ...both } : { ...shown, ...both };
}

/** The part of the trip that a town is in, as the office calls it: "Kashmir", not "Jammu and Kashmir". Agra is near Rajasthan, and not in it. */
function regionOf(town: Found, scope: readonly Found[], destination: string) {
  const area = scope.find((part) => part.kind === 'area' && part.country === town.country && (!part.area || town.area.split(' ')[0] === part.area));
  const [whole = ''] = destination.split(':');
  return area && plainName(whole) && plainName(area.name).includes(plainName(whole)) ? whole.trim() : (area?.name ?? '');
}

/** From this line on the day is somewhere else. */
const TRAVELS = /\b(?:back|depart|departs|departure|leave|leaves|return|returns|returning)\b/i;
/** One comes back from it, and no line says when. */
const AND_BACK = /\b(?:(?:day|side) (?:tour|trip|visit)|excursion|round trip)\b/i;

const isJourney = (text: string) => [AND_BACK, FAR_JOURNEY, JOURNEY, TRAVELS].some((words) => words.test(text));

/** The one town a trip goes to ("Jaipur", "Baku, Azerbaijan"), where the destination says no more and no other can be meant. */
function onlyTown(destination: string, names: Names, scope: readonly Found[]): Found | null {
  const [town, ...around] = scope;
  if (!town || !isTownFound(town) || !around.every((part) => part.kind === 'area' && isIn(town, part))) return null;
  if (wordsOf(destination).some((word) => isName(word) && !scope.some(({ plain }) => plain.includes(word.plain)))) return null;
  const same = calledSo(names, town.plain).exact.filter((found) => isTownFound(found) && around.every((part) => isIn(found, part)));
  // "Gujrat" is a town, and far more often Gujarat written wrong.
  if (calledSo(names, town.plain).slip.some((found) => found.kind !== 'station' && found.rank >= 2 * town.rank)) return null;
  const isAlone = same.every((found) => kilometres(found, town) <= BY_TOWN);
  return isAlone ? (same.length ? town : null) : town.rank >= RENOWNED && outstanding(same, BY_TOWN, 3) === town ? town : null;
}

/** Names that a temple or a hall has in every town: "Durga Temple", "Birla Mandir", "Science Museum". */
const EVERYWHERE = new Set('baba birla durga ganesh ganpati hanuman iskcon jain kali krishna lakshmi laxmi narayan radha ram rama sai science shiv shiva vishnu'.split(' '));

/** Whether `text` names a place outside `town`: another town, a state it is not in, or a thing that stands only elsewhere. */
function namesOther(text: string, read: Read, town: Found, names: Names) {
  if (read.leaves || !read.areas.every((area) => isIn(town, area))) return true;
  if (read.towns.some(({ could, outside, rival }) => outside || rival > Math.max(FAMOUS, most(could)) || !could.every((found) => found.plain.startsWith(town.plain) || kilometres(found, town) <= DISTRICT))) return true;
  const words = wordsOf(text);
  // "Van" and "Nice" are towns too, alone on a line or after "to".
  if (words.some(({ capital, plain }, index) => capital && (words.length === 1 || IN.has(words[index - 1]?.plain ?? '')) && calledSo(names, plain).exact.some((found) => isTownFound(found) && found.rank >= FAMOUS && found.plain !== town.plain && kilometres(found, town) > DISTRICT))) return true;
  let upTo = 0;
  for (const run of runs(words)) {
    const inside = words.slice(run.from, run.to);
    // A whole name: no capital right beside it, and more than common words, which every town can have.
    const isWhole = !inside.slice(1).some((word) => word.cut) && ![words[run.from]!.cut ? undefined : words[run.from - 1], words[run.to]?.cut ? undefined : words[run.to]].some((word) => word && isName(word));
    if (run.from < upTo || run.name.length < 3 || !isWhole || !inside.some((word) => isName(word) && !EVERYWHERE.has(word.plain))) continue;
    const { exact, short } = calledSo(names, run.name);
    const all = [...exact, ...short].filter((found) => found.kind !== 'area' && found.kind !== 'station');
    if (!all.length) continue;
    upTo = run.to;
    const near = all.some((found) => kilometres(found, town) <= BY_TOWN);
    const others = exact.filter((found) => found.kind !== 'area' && found.kind !== 'station' && (found.country === town.country || found.rank >= FAMOUS));
    // "Ganesh Temple" stands in a hundred towns: a name that several places have, none far better known, says nothing.
    if (!near && (others.some(isTownFound) || outstanding(others, BY_TOWN, 3))) return true;
  }
  return false;
}

/** "Marine Drive" is a street, and no journey. */
const noStreet = (text: string) => text.replace(/(\p{Lu}[\p{L}'’]+) Drive\b(?! (?:from|to)\b)/gu, '$1 Road');

export interface TripTowns {
  /** Where each day is, in order; null: no line of it says so for certain. */
  days: (Placed | null)[];
  /** The stops that have a pin, by their key. */
  pins: Map<string, Placed>;
  /** The town in the stop's own name, by its key: it is for the search, and no pin. */
  named: Map<string, Placed>;
  /** The town that a stop's own words say it is in, by its key. */
  towns: Map<string, Placed>;
}

const isAlike = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
/** What both have, and have alike. */
const inBoth = (one: ReadonlyMap<string, Placed>, other: ReadonlyMap<string, Placed>) => new Map([...one].filter(([key, at]) => isAlike(at, other.get(key))));

/**
 * Where the stops of a trip are. When its name may mean another place than the best known one, only what is so without that
 * name too: "Bandipur" is in Nepal, and in Karnataka.
 */
export function placeTrip(trip: TripToPlace, names: Names, sights = SIGHTS_HAVE_PINS): TripTowns {
  const lines = [...(trip.aside ?? []), ...trip.days.flat().flatMap(({ map, notes = [], words }) => [words, map ?? '', ...notes])];
  const [scope, sure] = [scopeOf(trip.destination, names), scopeOf(trip.destination, names, [trip.destination, ...lines])];
  const found = placeIn(scope, trip, names, sights);
  if (isAlike(scope, sure)) return found;
  const other = placeIn(sure, trip, names, sights);
  return { days: found.days.map((day, index) => (isAlike(day, other.days[index]) ? day : null)), named: inBoth(found.named, other.named), pins: inBoth(found.pins, other.pins), towns: inBoth(found.towns, other.towns) };
}

function placeIn(scope: readonly Found[], { aside = [], days, destination }: TripToPlace, names: Names, sights: boolean): TripTowns {
  const trip = { days: days.map((day) => day.map((line) => ({ ...line, map: line.map && noStreet(line.map), notes: line.notes?.map(noStreet) ?? [], words: noStreet(line.words) }))), destination };
  const bases = scope.filter((part) => isTownFound(part) || isSmall(part)).map(baseOf);
  // "Jumeirah" is a part of Dubai, and says nothing of where in Dubai the rest of the day is.
  const isPart = (town: Found) => !scope.includes(town) && scope.some((city) => isTownFound(city) && kilometres(city, town) <= DISTRICT);
  const found: TripTowns = { days: [], named: new Map(), pins: new Map(), towns: new Map() };
  const placed = ({ lat, lng, name }: Found, loose: boolean): Placed => ({ lat, lng, ...(loose ? { loose: true as const } : {}), name });
  /** The town that a line says, as it says it. */
  const inTown = (at: Found, text?: string): Placed => ({ ...placed(at, true), said: [text ?? at.name, regionOf(at, scope, trip.destination)] });
  const readDays = trip.days.map((day) => day.map((line) => readBoth(line, names, scope)));
  const notesLeave = (notes: readonly string[], town: Found) => notes.some((text) => namesOther(text, readLine(text, names, scope), town, names));
  const only = onlyTown(trip.destination, names, scope);
  const isOnly =
    only !== null &&
    trip.days.every((day, at) => day.every((line, index) => !readDays[at]![index]!.unknown && !namesOther([line.words, line.map ?? ''].join('; '), readDays[at]![index]!, only, names))) &&
    !notesLeave([...aside.map(noStreet), ...trip.days.flat().flatMap(({ notes }) => notes)], only);
  const home = isOnly ? only : null;
  for (const [at, day] of trip.days.entries()) {
    const reads = readDays[at]!;
    const settle = (read: Read, by: readonly Base[]) => new Map(read.towns.map((span) => [span, span.outside ? null : settleTown(span, { areas: read.areas, bases: by, beside: read.towns.flatMap((other) => (other === span ? [] : other.could)) })]));
    // A village that only one place of the trip is called may be too little known, but for a town of its day close by.
    const firm = reads.flatMap((read) => [...settle(read, bases).values()].flatMap((town) => (town ? [baseOf(town)] : [])));
    const lines = day.map((line, index) => ({ line, read: reads[index]!, settled: settle(reads[index]!, [...bases, ...firm]) }));
    // With no journey to it, a town far from a better known one of the day is a part of that one ("Ribeira", in Porto).
    const known = lines.flatMap(({ settled }) => [...settled.values()].flatMap((town) => town ?? []));
    for (const { line, settled } of lines) {
      if (JOURNEY.test(line.words) || settled.size > 1) continue;
      for (const [span, town] of settled) if (town && known.some((other) => other.rank > town.rank && kilometres(other, town) > ONE_DAY) && known.every((other) => other.id === town.id || kilometres(other, town) > ONE_DAY)) settled.set(span, null);
    }
    const named = dayTown(lines.map(({ line, read, settled }) => ({ line, read, towns: [...settled.values()] })), isPart);
    // "Then drive to Mathura", under a stop in Agra: nobody knows which of the two the day is in.
    const certain = named && !notesLeave(day.flatMap(({ notes }) => notes), named) ? named : null;
    const whole = home ?? certain;
    found.days.push(whole?.sure ? placed(whole, false) : null);
    lines.forEach(({ line, read, settled }) => {
      const { by, loose, span } = read;
      const said = by && settled.get(by);
      const about = span && isTown(span) ? settled.get(span) : null;
      const own = said ? inTown(said, by.how === 'whole' ? by.text : undefined) : about && loose ? inTown(about) : null;
      const inName = own || about || read.towns.length > 1 ? null : townInName(line.map ?? line.words, names, scope);
      if (own) found.towns.set(line.key, own);
      else if (inName) found.named.set(line.key, inTown(inName.town, inName.text));
      const base = said ?? whole;
      const sight = sights && span && !isTown(span) && base ? settleSight(span, [baseOf(base)]) : null;
      const at = about ?? sight;
      if (at?.sure) found.pins.set(line.key, loose && own ? own : placed(at, false));
      else if (said?.sure && span && own) found.pins.set(line.key, own);
    });
  }
  return found;
}

interface ReadLine {
  line: LineToPlace;
  read: Read;
  /** The towns it names; null: one that is not certain. */
  towns: readonly (Found | null)[];
}

/** The one town that the lines of a day name; null: it may be in more than one place. */
function dayTown(lines: readonly ReadLine[], isPart: (town: Found) => boolean): Found | null {
  const all = lines.flatMap(({ towns }) => towns);
  const [town] = all.flatMap((one) => one ?? []).sort((a, b) => b.rank - a.rank);
  // A line is about the town, or says that it is there; in a sight's own name it only stands in the way of another.
  if (!town || isPart(town) || !lines.some(({ read: { by, span } }) => by || (span && isTown(span))) || all.some((one) => !one || kilometres(one, town) > DISTRICT) || lines.some(({ read }) => read.unknown)) return null;
  // A sight that the list has, and not by this town: the day goes there too.
  return lines.some(({ read: { span } }) => span && !isTown(span) && span.could.every((sight) => kilometres(sight, town) > BY_TOWN)) ? null : town;
}

/**
 * The town that an address says for certain, of `parts`, its pieces, the surest first: one of the trip's, or one anywhere
 * when another piece names its state or country. The first piece that is a town at all decides, and another one far from it
 * makes both uncertain. `part` is the piece that names it.
 */
export function townOf(parts: readonly string[], destination: string, names: Names): { part: string; town: Found } | null {
  const [town, sure] = [scopeOf(destination, names), scopeOf(destination, names, [destination, parts.join(', ')])].map((scope) => townIn(scope, parts, names));
  return town && isAlike(town, sure) ? town : null;
}

function townIn(scope: readonly Found[], parts: readonly string[], names: Names): { part: string; town: Found } | null {
  const pieces = parts.map((part) => ({ part, plain: plainName(part), ...calledSo(names, plainName(part)) }));
  for (const { exact, part, plain, slip } of pieces) {
    // The region of the trip is no town of it.
    if (exact.some((found) => found.kind === 'area' && scope.some((area) => area.id === found.id))) continue;
    const isWhole = exact.some(isTownFound);
    const all = isWhole ? exact.filter(isTownFound) : slip.filter((found) => isTownFound(found) && found.rank >= 8 && inScope(found, scope, true));
    if (!all.length) continue;
    const others = pieces.filter((piece) => piece.plain !== plain);
    const areas = others.flatMap((piece) => piece.exact.filter((found) => found.kind === 'area'));
    const isMeant = (town: Found, least?: number) => (areas.length ? areas.some((area) => isIn(town, area)) : inScope(town, scope, false, least));
    const rival = areas.length ? 0 : most(exact.filter((found) => found.kind !== 'station' && !inScope(found, scope)));
    const bases = scope.filter((area) => isTownFound(area) || isSmall(area)).map(baseOf);
    const beside = others.flatMap((piece) => piece.exact.filter(isTownFound));
    const town = settleTown({ could: all.filter((found) => isMeant(found)), how: isWhole ? 'whole' : 'slip', rival, shared: all.filter((found) => isMeant(found, 0)) }, { areas, bases, beside });
    // One of the trip's that is hardly known, and far better known outside it: either may be meant.
    if (!town || (town.rank < FAMOUS && 3 * town.rank <= rival)) return null;
    // "Dwarka, New Delhi" is not the Dwarka of Gujarat.
    if (others.some((piece) => piece.exact.some((found) => isTownFound(found) && found.country === town.country) && !piece.exact.some((found) => isTownFound(found) && kilometres(found, town) <= BY_TOWN))) return null;
    return { part, town };
  }
  return null;
}

/** Whether `text` is a town's name and no more, and not of common words ("Old Town"). */
export const isTownName = (text: string, names: Names) => calledSo(names, plainName(text)).exact.some(isTownFound) && !isCommon(wordsOf(text));

/**
 * Whether an address without commas ends in a town that is well known: "14 MG Road Udaipur". With a number and a word before
 * it, or "Call Udaipur" would do; and by the town's own name, as "14 Gandhi Nagar" is not in Gandhinagar.
 */
export function endsInTown(address: string, names: Names) {
  const words = wordsOf(address).map(({ plain }) => plain);
  return words.some((_, from) => {
    const [before, name] = [words.slice(0, from), words.slice(from)];
    if (!before.some((word) => /^\d/.test(word)) || before.every((word) => /^\d/.test(word)) || ALSO_WORDS.has(name.join('')) || name.every(isPlain)) return false;
    return calledSo(names, name.join('')).exact.some((found) => isTownFound(found) && found.rank >= FAMOUS && isExactName(found) && plainWords(found.name).length === name.length);
  });
}

/** Whether `text` is the town by another name, or a state or country it is in (`in`), or another state (`out`); null: it is no place of these. */
export function isTownIn(town: Found, text: string, names: Names): 'in' | 'out' | null {
  const { exact } = calledSo(names, plainName(text));
  if (exact.some((found) => (found.kind === 'area' ? isIn(town, found) : isTownFound(found) && kilometres(found, town) <= SAME_TOWN))) return 'in';
  return exact.some((found) => found.kind === 'area') ? 'out' : null;
}

/** The town that the place's own name holds (`townInName`). */
export function townNamed(name: string, destination: string, names: Names): Found | null {
  const [town, sure] = [scopeOf(destination, names), scopeOf(destination, names, [destination, name])].map((scope) => townInName(name, names, scope)?.town);
  return town && town === sure ? town : null;
}
