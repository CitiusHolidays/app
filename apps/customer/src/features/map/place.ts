import { ISLAND, KIND_WORDS, misspelt, NAMED_AFTER, ON_WATER, OWN_NAMED, placeKey, plainName, plainWords, sortOf, WIDE } from './words';

/**
 * Which place a line of the plan is about, or none: a wrong pin is worse than none, and the right place may be missing
 * from the list (`places-list.ts`), so a place has to show that it is meant.
 * - A sight is pinned by a town that its own line or its own day names, the last one before it, and by no other of that day.
 * - No town is carried to the next day. Only where the trip goes to one town (or to a state or island as small as one)
 *   does that count on every day, until any line names another place, known or not.
 * - A name nobody knows, alone on a line, is a town nobody knows: nothing after it has a pin until the plan names a town again.
 * - In a trip to a region or country, on a day with no town at all, a sight known the world over is pinned, by its full name,
 *   when nothing else has that name.
 * - Every name in the line is accounted for, and a word for the sort of place ("hill", "beach") fits it.
 */

type Point = { lat: number; lng: number };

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
  /** The pin is the town the line is in, and the line is about something there: the maps app has to look for the words. */
  loose?: true;
  name: string;
}

export interface LineToPlace {
  key: string;
  /** The office's own words for the map, which lead; null: none. */
  map: string | null;
  /** The line as shown. */
  words: string;
}

export interface TripToPlace {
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
const NEAR_AREA = 90;
/** How far a sight may be from the town it goes by, and a part of a town from its middle. */
const BY_TOWN = 25;
const DISTRICT = 12;
/** A state no larger than this is as good as a town (Goa, Bali). */
const SMALL_AREA = 45;
/** The most between two towns of a day, when no journey is between them. */
const ONE_DAY = 150;
/** How well known a sight has to be to stand without a town; and a town, to be the one of its name. */
const FAMOUS = 20;
/** And to go by another name than its own; and to be meant in a country the trip does not go to, whose own the list may lack. */
const RENOWNED = 50;
const WORLD = 150;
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
/** Done on the water: the place has to have some. */
const ON_THE_WATER = new Set('boat cruise dhow ferry kayaking rafting sailing shikara snorkeling snorkelling speedboat swim'.split(' '));
/** What a small town has at its middle or its shore; a city's may be anywhere. */
const OF_SMALL_TOWN = new Set('bamboo beach boat cruise dhow grove sunrise sunset'.split(' '));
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
      return [{ capital: oneWay ? !/^\d+$/.test(plain) : /^\p{Lu}/u.test(piece.replace(/^['’`]/, '')), colon: index === 0 && colon, cut: index === 0 && cut, plain }];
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
export function keysOf({ days, destination }: TripToPlace): string[] {
  const texts = [whereTo(destination), ...days.flatMap((day) => day.flatMap((line) => [line.words, line.map ?? '']))];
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

/** The parts of the world a trip's destination names: "Japan: Tokyo and Kyoto" is Japan, Tokyo and Kyoto. */
export function scopeOf(destination: string, names: Names): Found[] {
  const words = wordsOf(whereTo(destination));
  const named: { colon: boolean; could: readonly Found[] }[] = [];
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
    const could = [best(exact.filter(isExactName), FAMOUS), best(exact, 5), best(short, 30), best(slip, 30)].find((list) => list.length);
    if (!could) continue;
    named.push({ colon: words.slice(1, run.from + 1).some((word) => word.colon), could });
    upTo = run.to;
  }
  const areas = named.flatMap(({ could: [first] }) => (first?.kind === 'area' ? [first] : []));
  return named.flatMap(({ colon, could }) => {
    if (could[0]!.kind === 'area' || !areas.length) return cityOf(could) ?? could[0]!;
    const inside = could.find((found) => areas.some((area) => within(found, area)));
    // "Himachal: Shimla and Manali": what a colon adds is a part of it. "Kashmir and Delhi": beside it, and a place of its own.
    const other = colon ? null : outstanding(could.filter((found) => found.kind !== 'area' && !areas.some((area) => within(found, area))), SAME_TOWN, 3);
    if (other && other.rank >= FAMOUS && (!inside || other.rank >= 3 * inside.rank || (!isExactName(inside) && isExactName(other)))) return other;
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
  if (area.country !== place.country) return false;
  return !area.area || ` ${place.area} `.includes(` ${area.area} `) || kilometres(area, place) <= NEAR_AREA;
}

function inScope(place: Found, scope: readonly Found[]) {
  // Somewhere in a whole country there is a hamlet of nearly any name: there, only places that are known count.
  return scope.some((part) => {
    if (part.kind === 'area' && !part.area) return part.country === place.country && place.rank >= 12;
    return part.kind === 'area' ? within(place, part) : kilometres(part, place) <= NEAR_TOWN;
  });
}

/* ---- a line ---- */

interface Span {
  from: number;
  /** The places it could be, all in the destination, found by the likeliest way of writing. */
  could: readonly Found[];
  /** Written as one of the place's whole names, or as a part of one, or with a slip. */
  how: 'part' | 'slip' | 'whole';
  /** A region of the trip, by its own name. */
  region?: Found;
  /** A town or region outside the trip: the name is no place here. */
  outside?: true;
  /** How well known the best known place of this very name is that is not in the trip. */
  rival: number;
  to: number;
}

/** A name of nothing but common words ("City Palace", "Monkey Forest"): every town could have one. */
const isCommon = (words: readonly Word[]) => words.every((word) => isPlain(word.plain));
const isTownFound = (found: Found) => found.kind === 'town';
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
    const here = (list: readonly Found[], least: number) => list.filter((found) => found.kind !== 'area' && (found.kind !== 'station' || fits(found, said)) && found.rank >= least && inScope(found, scope));
    const all = here(exact, 1);
    // Of a town and a sight of one name, the better known is meant.
    const towns = all.filter(isTownFound);
    const whole = towns.length && most(towns) >= most(all) ? towns : all.filter((found) => !isTownFound(found));
    // "Kiyomizudera temple" is Kiyomizudera, when that is a temple.
    const sort = sortOf(ends[1]!);
    if (!lone && sort && !isCommon(inside.slice(0, -1))) {
      const bare = calledSo(names, run.name.slice(0, -ends[1]!.length)).exact;
      whole.push(...here(bare, 1).filter((found) => !isTownFound(found) && fits(found, sort) && !whole.some((same) => same.id === found.id)));
    }
    // A part of a name is taken only for sights that go by it, and never when it says another sort than they are.
    // Nor before "City": Ho Chi Minh City is not his mausoleum.
    const part = /^(?:city|town|village)$/.test(words[run.to]?.plain ?? '') ? [] : here(short, lone ? 5 : 3).filter((found) => found.short === 'town' || (fits(found, OWN_NAMED) && !fits(found, NAMED_AFTER)));
    // Written right, for a place of the trip too little known to be taken, it is no slip for another.
    const slipped = common || exact.some((place) => place.kind !== 'station' && scope.some((other) => other.country === place.country)) ? [] : here(slip, 8).filter((found) => !sort || fits(found, sort));
    // "Munnur" is a village, and far more often Munnar written wrong: either could be meant.
    const doubted = most(slipped) >= 20 && most(slipped) >= 2 * most(whole);
    const areas = [...exact, ...slip].filter((found) => found.kind === 'area' && scope.some((other) => other.country === found.country));
    const found: Pick<Span, 'could' | 'how'> = whole.length ? { could: doubted ? [] : whole, how: 'whole' } : part.length ? { could: part, how: 'part' } : { could: slipped, how: 'slip' };
    const elsewhere = exact.filter((place) => (place.kind === 'town' || place.kind === 'area') && !inScope(place, scope) && !scope.some((part) => part.id === place.id || (part.country === place.country && !place.area && place.kind === 'area')));
    const rival = most(elsewhere);
    const region = scope.find((part) => part.kind === 'area' && exact.some((place) => place.id === part.id));
    // "On Dal lake" is no Ondal: a name abroad has its capitals.
    const abroad = rival >= FAMOUS && !region && inside[0]!.capital && inside.at(-1)!.capital && (found.how === 'slip' || (found.could.every(isTownFound) && (((most(found.could) < FAMOUS || onlyTowns) && rival >= 3 * most(found.could)) || (rival > most(found.could) && !found.could.some(isExactName)))));
    if (abroad) {
      spans.push({ could: [], from: run.from, how: 'whole', outside: true, rival, to: run.to });
      upTo = run.to;
      continue;
    }
    if (!whole.length && !found.could.length && !areas.length && !scope.some((other) => other.plain === run.name)) continue;
    // A state or the destination itself is accounted for, and is no pin.
    const isArea = areas.length > 0 && !found.could.some((place) => isTownFound(place) && place.rank >= 20);
    spans.push({ ...found, could: isArea ? [] : found.could, from: run.from, rival, to: run.to, ...(region ? { region } : {}) });
    upTo = run.to;
  }
  return spans;
}

/** What a line comes to: what it may be about, and the towns it names. */
interface Read {
  /** Nothing but a name, with no word for a sort of place: a town, unless it is a sight that is known. */
  alone: boolean;
  /** A name of common words alone. */
  common: boolean;
  /** It names a place outside the trip, or goes to one nobody knows. */
  leaves: boolean;
  /** The town is meant, but the line is about something in it. */
  loose: boolean;
  /** Null: the line is about no place, or about one that is not known. */
  span: Span | null;
  /** The towns the line is in or goes to; of a journey, only its end. */
  towns: readonly Span[];
  /** The region of the trip it goes to, when it names no town there. */
  region: Found | null;
}

const NOWHERE: Read = { alone: false, common: false, leaves: false, loose: false, region: null, span: null, towns: [] };

/**
 * The words that belong to a name, right after it and right before it, up to the next comma, colon or joining word: each
 * has to be one that can stand there, and a word for a sort of place has to fit the place.
 */
function sightFits(words: readonly Word[], span: Span): readonly Found[] {
  const stop = (word: Word) => word.cut || word.colon || IN.has(word.plain) || word.plain === 'and' || word.plain === 'then' || word.plain === 'with';
  const end = words.findIndex((word, index) => index >= span.to && stop(word));
  const after = words.slice(span.to, end < 0 ? undefined : end);
  const before = words[span.from]?.cut ? undefined : words[span.from - 1];
  if (!after.every(({ plain }) => sortOf(plain) || OF_TOWN.has(plain) || OF_SIGHT.has(plain) || /^\d/.test(plain))) return [];
  const said = [...after.map(({ plain }) => sortOf(plain)), before ? sortOf(before.plain) : 0].filter(Boolean);
  if (words.some(({ plain }) => ON_THE_WATER.has(plain))) said.push(ON_WATER);
  return span.could.filter((found) => said.every((sort) => fits(found, sort)));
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
  if (spans.some((span) => span.from >= start && (span.could.length || span.region))) return false;
  const end = words.slice(start);
  const rest = end.findIndex((word) => word.cut || word.colon || COMES_FROM.test(word.plain));
  const said = rest > 0 ? end.slice(0, rest) : end;
  return !said.some((word) => OWN_PLACE.has(word.plain)) && said.some(isName);
}

function readLine(text: string, names: Names, scope: readonly Found[]): Read {
  if (OWN_TIME.test(text)) return NOWHERE;
  // What a journey passes on its way is not where it goes.
  const words = wordsOf(text.replace(/\s+(?:via|passing|en ?route)\b.*$/i, ''));
  const spans = spansOf(words, names, scope).filter((span) => !COMES_FROM.test(words[span.from - 1]?.plain ?? ''));
  // "Delhi to Srinagar" ends in Srinagar.
  const past = words.findLastIndex((word) => word.plain === 'to');
  if (spans.some((span) => span.outside && span.from > past) || goesNowhereKnown(text, words, spans)) return { ...NOWHERE, leaves: true };
  const rest = words.filter((word) => !beside(word) || isName(word));
  const region = spans.find((span) => span.region && !span.could.length)?.region ?? null;
  return { ...readNames(text, words, spans), alone: !region && rest.length > 0 && rest.every(isName), region };
}

function readNames(text: string, words: readonly Word[], spans: readonly Span[]): Read {
  const named = spans.filter((span) => span.could.length);
  const covered = (index: number) => spans.some((span) => index >= span.from && index < span.to);
  const loose = words.flatMap((word, index) => (word.capital && !covered(index) && !isPlain(word.plain) ? [index] : []));
  const isTown = (span: Span) => span.could.every(isTownFound);
  const towns = named.filter(isTown);
  // "Aga Khan Palace" is not in Aga: beside a name nobody knows, a town stands after a comma or an "in".
  const said = loose.length ? towns.filter(({ from }) => words[from]!.cut || IN.has(words[from - 1]?.plain ?? '')) : towns;
  const nowhere: Read = { ...NOWHERE, towns: JOURNEY.test(text) ? said.slice(-1) : said };
  const first = named[0];
  if (!first || SEEN_FROM_AFAR.test(text)) return nowhere;
  const sights = named.filter((span) => !isTown(span));
  const about = (span: Span, since = 0): Read => {
    if (isTown(span)) {
      const said = townSays(words, span, since);
      return said === null ? nowhere : { ...nowhere, loose: said === 'loose', span };
    }
    const could = sightFits(words, span);
    return could.length ? { ...nowhere, common: isCommon(words.slice(span.from, span.to)), span: { ...span, could } } : nowhere;
  };

  // "Drive from Srinagar to Gulmarg", "Srinagar to Gulmarg": where it ends. An end that is not known leaves no pin.
  const to = words.findLastIndex((word, index) => word.plain === 'to' && index + 1 < words.length && (words[index + 1]!.capital || covered(index + 1)));
  if (to >= 0 && (JOURNEY.test(text) || named.some((span) => span.to <= to))) {
    const end = named.find((span) => span.from > to);
    if (!end || loose.some((index) => index > to)) return nowhere;
    return about(end, to);
  }
  // "Munnar via Kochi", "Srinagar - Gulmarg - Srinagar": a way, with no one place.
  // "Krabi: Ao Nang" is the town the line goes on to name.
  const [area, town] = towns;
  const within = area?.from === 0 && towns.length === 2 && words[town!.from]!.colon ? town : undefined;
  if (towns.length > 1 && !sights.length && !within) return nowhere;
  const pick = sights[0] ?? within ?? first;
  // A name nobody knows may be what the line is about ("Taj Exotica, Dubai"), or say which of two is meant ("Temple of
  // Poseidon, Sounion"). Only what comes after an "and" or a colon is another matter.
  const after = (index: number) => index >= pick.to && (words.slice(pick.to, index).some((word) => word.plain === 'and' || word.plain === 'then') || words.slice(pick.to, index + 1).some((word) => word.colon));
  if (isTown(pick) ? loose.length : loose.some((index) => !after(index))) return nowhere;
  return about(pick);
}

/** Words that leave a line about the town itself; any other that `OF_TOWN` allows is about something there. */
const TOWN_ITSELF = /^(?:a|about|afternoon|an|and|around|arrival|arrive|arrives|at|back|bullet|bus|by|car|city|coach|coaches|day|days|depart|departure|drive|early|evening|excursion|explore|fly|for|from|full|guided|half|head|hour|hours|hrs|in|journey|late|leave|leaves|local|morning|night|of|on|onward|our|overnight|pm|proceed|return|returning|road|sightseeing|stop|stroll|the|then|this|to|today|tour|towards|town|train|transfer|travel|trip|visit|walk|walking|we|with|\d.*)$/;

/**
 * Whether a town's own pin is right for the line. Null: no, the line is about a hotel, a station or a temple there.
 * `loose`: near enough for a pin ("Seminyak beach"), and not what the line is about. `since`: where a journey's end begins.
 */
function townSays(words: readonly Word[], span: Span, since: number): 'loose' | 'town' | null {
  const before = words.slice(since, span.from);
  const after = words.slice(span.to);
  const allowed = (word: Word) => OF_TOWN.has(word.plain) || IN.has(word.plain) || /^\d/.test(word.plain);
  if (!before.every(allowed)) return null;
  const small = span.could.every((found) => found.rank < 40);
  const label = span.from === 0 && after[0]?.colon;
  if (label ? after.some((word) => OWN_PLACE.has(word.plain)) : !after.every((word) => allowed(word) || (small && OF_SMALL_TOWN.has(word.plain)))) return null;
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

/** The town a name means: one well known, or the only one by where the trip is. */
function settleTown({ could, how, rival }: Span, bases: readonly Base[]): Found | null {
  const towns = could.filter(isTownFound);
  const known = outstanding(towns, SAME_TOWN, 3);
  // By another of its names ("Hiroshima" is also a small Kitahiroshima), only a town that is well known indeed.
  if (known && known.rank >= (isOwnName(known) ? FAMOUS : RENOWNED) && (isExactName(known) || known.rank > rival)) return known;
  const near = outstanding(towns.filter((found) => bases.length && away(found, bases) <= BY_TOWN), SAME_TOWN, 3);
  // One close by, and a better known one of its name in the trip as well: either may be meant.
  return near && how === 'whole' && near.rank >= most(towns) && 3 * near.rank > rival ? near : null;
}

/** "Kyoto National Museum" says Kyoto. */
const isNamedFor = (sight: Found, town: Base) => plainName(sight.name).includes(plainName(town.name));

/** The sight a line means by the towns `bases`: the only one of its name there, or far the best known. */
function settleSight({ span }: Read, bases: readonly Base[]): Found | null {
  const by = (found: Found) => bases.filter((base) => away(found, [base]) <= BY_TOWN);
  // "National Museum" is the Kyoto National Museum in Kyoto, and not in Nara beside it.
  const near = (found: Found) => (found.short === 'town' ? by(found).some((base) => base.reach > 0 || isNamedFor(found, base)) : by(found).length > 0);
  return outstanding((span?.could ?? []).filter((found) => !isTownFound(found) && near(found)), SAME_SPOT, 3);
}

/** With no town to go by: a sight known the world over, by its full name, that nothing else has. The middle of a lake or an island is none. */
function settleFamous({ common, span }: Read): Found | null {
  if (!span || common || span.how !== 'whole' || span.rival > 0) return null;
  const [first, ...others] = span.could;
  return first && !isTownFound(first) && !fits(first, WIDE) && first.rank >= FAMOUS && first.plain === plainName(first.name) && others.every((found) => kilometres(found, first) <= SAME_SPOT) ? first : null;
}

/** A state or an island as small as a town. */
const isSmall = (part: Found) => (part.kind === 'area' ? part.area !== '' && part.sorts <= SMALL_AREA : fits(part, ISLAND));

/** The one town the whole trip is in, or the small region: "Dubai", "Goa", "Baku, Azerbaijan". */
function homeOf(scope: readonly Found[]): Found | null {
  const [home, ...more] = scope.filter((part) => isTownFound(part) || isSmall(part));
  return home && !more.length && scope.every((part) => part === home || (part.kind === 'area' && within(home, part))) ? home : null;
}

/** The line as the office wrote it for the map, else as shown. */
function readBoth(line: LineToPlace, names: Names, scope: readonly Found[]): Read {
  const mapped = line.map ? readLine(line.map, names, scope) : NOWHERE;
  return mapped.span || mapped.leaves ? mapped : readLine(line.words, names, scope);
}

/** Where the stops of a trip are: those that have a place, by their key. */
export function placeTrip(trip: TripToPlace, names: Names): Map<string, Placed> {
  const scope = scopeOf(trip.destination, names);
  const pins = new Map<string, Placed>();
  const cities = scope.filter(isTownFound).map(baseOf);
  // Which of two towns of one name is meant, the destination says.
  const parts = [...cities, ...scope.filter(isSmall).map(baseOf)];
  // A part of a town of the destination is no town of its own ("Chinatown", in a trip to Singapore that has left it).
  const isPart = (town: Found) => !scope.includes(town) && cities.some((city) => away(town, [city]) <= DISTRICT);
  const start = homeOf(scope);
  // The one place of the whole trip, until a line names another.
  let home = start && baseOf(start);
  for (const day of trip.days) {
    const lines = day.map((line) => ({ journey: JOURNEY.test(line.words), line, read: readBoth(line, names, scope) }));
    const firm = lines.flatMap(({ read }) => read.towns.flatMap((span) => settleTown(span, parts) ?? [])).map(baseOf);
    const townsIn = (read: Read) => read.towns.flatMap((span) => settleTown(span, [...parts, ...firm]) ?? []);
    // What stands before the day's first town is by it too, but not before a journey there.
    const whole = (read: Read) => townsIn(read).filter((town) => !isPart(town));
    const first = lines.find(({ read }) => whole(read).length);
    let here = first && !first.journey ? whole(first.read).map(baseOf) : [];
    let lost = false;
    const named: Base[] = [];
    const sights: { at: Found; line: LineToPlace; read: Read }[] = [];
    const pin = (line: LineToPlace, read: Read, at: Found) => at.sure && pins.set(line.key, { lat: at.lat, lng: at.lng, ...(read.loose ? { loose: true as const } : {}), name: at.name });
    const leave = () => [here, home, lost] = [[], null, true];
    for (const { journey, line, read } of lines) {
      if (read.leaves) {
        leave();
        continue;
      }
      const inside = (town: Found) => (home !== null && away(town, [home]) <= (home.reach ? 0 : DISTRICT)) || (!lost && here.length > 0 && away(town, here) <= DISTRICT);
      const own = townsIn(read).filter((town) => (isPart(town) ? inside(town) : (!lost || journey) && (journey || !named.length || away(town, named) <= ONE_DAY)));
      const towns = own.filter((town) => !isPart(town)).map(baseOf);
      if (towns.length || (read.region && isSmall(read.region))) {
        here = towns.length ? towns : [baseOf(read.region!)];
        lost = false;
        named.push(...here);
        if (home && here.some((base) => away(base, [home!]) > (home!.reach ? 0 : DISTRICT))) home = null;
      }
      const { span } = read;
      if (span?.could.every(isTownFound)) {
        const meant = new Set(span.could);
        const at = own.find((town) => meant.has(town));
        if (at) pin(line, read, at);
        else if (read.alone && !townsIn(read).length) leave();
        continue;
      }
      const inLine = own.map(baseOf);
      const byDay = () => settleSight(read, here) ?? (home && (!here.length || (!read.common && span?.how === 'whole')) ? settleSight(read, [home]) : null);
      const at = inLine.length ? settleSight(read, inLine) : lost ? null : (byDay() ?? (here.length || start || first ? null : settleFamous(read)));
      if (at && inLine.length) pin(line, read, at);
      else if (at) sights.push({ at, line, read });
      else if (read.alone && !own.length) leave();
    }
    // One that another town of the day has as well is left out: the plan does not say which is meant.
    for (const { at, line, read } of sights) if (named.every((town) => kilometres(settleSight(read, [town]) ?? at, at) <= SAME_SPOT)) pin(line, read, at);
  }
  return pins;
}

/**
 * The town that `name`, an address or a hotel's city, says for certain: one of the trip's, as a plan names it; else one known
 * far better than any other of its name. `region` is the part of the trip it lies in, by name; null: it is not in the trip.
 */
export function townOf(name: string, destination: string, names: Names): (Point & { region: string | null }) | null {
  const [run] = [...runs(wordsOf(name))];
  if (!run || run.to !== wordsOf(name).length) return null;
  const scope = scopeOf(destination, names);
  const bases = scope.filter((part) => isTownFound(part) || isSmall(part)).map(baseOf);
  const { exact, slip } = calledSo(names, run.name);
  // The region of the trip is no town of it.
  if (exact.some((found) => found.kind === 'area' && scope.some((area) => area.id === found.id))) return null;
  const all = exact.filter(isTownFound);
  const rival = most([...exact, ...(all.length ? [] : slip)].filter((found) => found.kind !== 'station' && !inScope(found, scope)));
  const span = (could: readonly Found[], how: Span['how']): Span => ({ could: could.filter((found) => isTownFound(found) && inScope(found, scope)), from: 0, how, rival, to: 1 });
  const inside = all.length ? settleTown(span(all, 'whole'), bases) : settleTown(span(slip.filter((found) => found.rank >= 8), 'slip'), bases);
  const part = inside && scope.find((area) => area.kind === 'area' && within(inside, area));
  // One of the trip's that is hardly known, and far better known outside it: either may be meant.
  if (inside && ((inside.rank >= FAMOUS && isOwnName(inside)) || 3 * inside.rank > rival)) return { lat: inside.lat, lng: inside.lng, region: part?.name ?? '' };
  const known = outstanding(all, SAME_TOWN, 3);
  // Not where the trip, or its own country, has one of that name that is more than a hamlet.
  const doubted = all.some((found) => known && found !== known && found.rank * 8 >= known.rank && (inScope(found, scope) || (found.country !== known.country && scope.some((area) => area.country === found.country))));
  return known && !doubted && known.rank >= (scope.some((area) => area.country === known.country) ? RENOWNED : WORLD) && isOwnName(known) ? { lat: known.lat, lng: known.lng, region: null } : null;
}
