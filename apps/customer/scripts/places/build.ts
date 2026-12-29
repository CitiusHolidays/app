/**
 * Builds the list of places the app carries (`assets/places.db`): towns, sights and stations with where they are.
 *
 *   bun scripts/places/build.ts <folder with the downloaded sources>
 *
 * Sources: Wikidata (CC0) for the names and sights, GeoNames (CC BY 4.0) for the towns and the states they are in.
 * `fetch.ts` downloads them, and `spots.ts` comes after this one, each time: it takes out what lies in the wrong spot.
 */
import { Database } from 'bun:sqlite';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';

import { KIND_WORDS, NAMED_AFTER, OWN_NAMED, placeKey, plainName, plainWords, sortOf } from '../../src/features/map/words';

const from = process.argv[2] ?? '.';
const out = `${import.meta.dir}/../../assets/places.db`;
const read = (name: string) => readFileSync(`${from}/${name}`, 'utf8').split('\n').filter(Boolean);

/** As `PlaceKind` in `features/map/place.ts`. */
const AREA = 0;
const TOWN = 1;
const SIGHT = 2;
const STATION = 3;
/** A town whose middle is not known to 3 km: it says where the trip is, and is no pin. */
const TOWN_ABOUT = 4;

interface Row {
  area: string;
  country: string;
  kind: number;
  lat: number;
  lng: number;
  name: string;
  names: Set<string>;
  /** OpenStreetMap has the town at the same place. */
  agreed?: boolean;
  rank: number;
  /** Its sorts as bits (`sortOf`); for a state, how far its towns reach from its middle, in km. */
  sorts: number;
}

/* ---- towns and states: GeoNames ---- */
const rows: Row[] = [];
const cells = new Map<string, Row[]>();
const cell = (lat: number, lng: number) => `${Math.floor(lat)} ${Math.floor(lng)}`;
const latin = /^[\p{Script=Latin}\s.'’()-]+$/u;
/** Countries whose small towns are in too. The others have towns of 40,000 people and more. */
const NEAR = new Set('IN NP BT LK MV TH ID MY SG VN JP AE GR'.split(' '));
const states = new Map<string, Row>();
for (const line of read('admin1.txt')) {
  const [code = '', name = '', ascii = ''] = line.split('\t');
  const country = code.slice(0, 2);
  states.set(code, { area: code.slice(3), country, kind: AREA, lat: 0, lng: 0, name: name.replace(/^State of /, ''), names: new Set([ascii, ascii.replace(/^State of /, '')]), rank: 100, sorts: 0 });
}
/** What a trip calls a state or a country and GeoNames does not. */
const CALLED: Record<string, string[]> = { 'IN.01': ['Andaman', 'Andamans', 'Andaman Islands'], 'IN.11': ['Himachal'], 'IN.12': ['Kashmir', 'Kashmir Valley'], 'IN.19': ['Coorg'] };
const COUNTRIES: Record<string, string[]> = { AE: ['UAE', 'Emirates'], GB: ['Great Britain'], TR: ['Turkey'], US: ['USA', 'America'] };
for (const [code, names] of Object.entries(CALLED)) {
  const state = states.get(code);
  if (!state) throw new Error(`no state ${code}`);
  for (const name of names) state.names.add(name);
}
const weights = new Map<string, number>();
for (const line of read('cities500.txt')) {
  const f = line.split('\t');
  const people = Number(f[14]);
  const country = f[8]!;
  const lat = Number(f[4]);
  const lng = Number(f[5]);
  const capital = f[7] === 'PPLC' || f[7] === 'PPLA';
  const row: Row = { area: f[10]!, country, kind: TOWN, lat, lng, name: f[1]!, names: new Set([f[2]!]), rank: Math.round(Math.log10(people + 10) * 3) + (capital ? 10 : 0), sorts: 0 };
  // Where each state is: its towns' middle.
  const state = states.get(`${country}.${row.area}`);
  if (state) {
    const weight = (weights.get(`${country}.${row.area}`) ?? 0) + 1;
    weights.set(`${country}.${row.area}`, weight);
    state.lat += (lat - state.lat) / weight;
    state.lng += (lng - state.lng) / weight;
  }
  const key = cell(lat, lng);
  (cells.get(key) ?? cells.set(key, []).get(key)!).push(row);
  if (!capital && people < (NEAR.has(country) ? 2000 : 40000)) continue;
  if (people > 100_000 || capital) for (const other of f[3]!.split(',')) if (latin.test(other) && other.length > 4 && plainName(other).slice(0, 1) === plainName(row.name).slice(0, 1)) row.names.add(other);
  rows.push(row);
}
// How far a state reaches: nine in ten of its towns.
const reaches = new Map<string, number[]>();
for (const towns of cells.values()) {
  for (const town of towns) {
    const code = `${town.country}.${town.area}`;
    const state = states.get(code);
    if (state) (reaches.get(code) ?? reaches.set(code, []).get(code)!).push(111 * Math.hypot(town.lat - state.lat, (town.lng - state.lng) * Math.cos((state.lat * Math.PI) / 180)));
  }
}
for (const [code, all] of reaches) states.get(code)!.sorts = Math.ceil(all.sort((a, b) => a - b)[Math.floor(all.length * 0.9)]!);
rows.push(...[...states.values()].filter((row) => row.lat || row.lng));
for (const line of read('country.txt')) {
  if (line.startsWith('#')) continue;
  const f = line.split('\t');
  rows.push({ area: '', country: f[0]!, kind: AREA, lat: 0, lng: 0, name: f[4]!, names: new Set(COUNTRIES[f[0]!] ?? []), rank: 300, sorts: 9999 });
}
/** The state of a point: its nearest town's, and near a border those of the towns within 45 km. */
function stateOf(country: string, lat: number, lng: number) {
  let best = '';
  let least = Infinity;
  const near = new Set<string>();
  for (let y = -1; y <= 1; y += 1) {
    for (let x = -1; x <= 1; x += 1) {
      for (const town of cells.get(cell(lat + y, lng + x)) ?? []) {
        if (town.country !== country) continue;
        const far = (town.lat - lat) ** 2 + ((town.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
        if (far < least) [least, best] = [far, town.area];
        if (far < 0.16) near.add(town.area);
      }
    }
  }
  return [...new Set([best, ...near])].slice(0, 3).join(' ');
}

/* ---- sights: Wikidata ---- */
/** What a thing is, by the name of its class. The first that fits; a class that fits none is left out. */
const DROP =
  /\b(battle|siege|war|attack|accident|crash|disaster|earthquake|event|festival|river|stream|tributary|road|street|highway|expressway|railway line|line|district|province|state|country|region|division|county|constituency|diocese|archdiocese|eparchy|language|company|organi[sz]ation|business|school|university|college|institute|stadium|airbase|prison|power station|dam|embassy|border|boundary|ecoregion|range|desert|plateau|sea|gulf|strait|bay|peninsula|peak district|administrative|prefecture|former|historical|ancient civilization|civilization|tehsil|taluk|mandal|commune of|government|circle of latitude|television|newspaper|hospital|hotel|restaurant|artefact|archipelago|island group|group of islands|atoll|nuclear|tunnel|cemetery|military|naval|mine|project|building complex|unfinished|proposed|destroyed|demolished|fictional|earth|ocean|continent)\b/i;
const STATIONS = /\b(airport|railway station|ferry terminal|cruise terminal|cruise port)\b/i;
const SIGHTS =
  /\b(minaret|crossing|pedestrian scramble|building|prosperous area|entertainment district|shopping district|cenotaph|jantar mantar|commercial area|built structure|landmark|temple|mosque|church|cathedral|basilica|chapel|monastery|gompa|gurdwara|dargah|synagogue|shrine|jinja|wat|pagoda|stupa|vih[aā]ra|abbey|fort|fortress|fortification|citadel|castle|palace|ch[aâ]teau|museum|gallery|monument|memorial|statue|mausoleum|tomb|tower|skyscraper|observation|observatory|garden|park|zoo|aquarium|beach|lake|lagoon|waterfall|cave|hill|hillock|mountain|volcano|summit|mountain pass|pass|valley|glacier|island|islet|canyon|gorge|rock formation|hot spring|onsen|geyser|market|bazaar|souq|shopping|mall|square|plaza|pier|bridge|gate|arch|ghat|stepwell|ruins|archaeological site|rock-cut|world heritage|tourist|attraction|landmark|historic site|theme park|water park|amusement|ropeway|cable car|gondola|ferris wheel|opera house|theatre|amphitheatre|sanctuary|reserve|viewpoint|marina|spring|historic house|heritage|garden square|fountain|lighthouse|vineyard|winery|show cave|forest)\b/i;
const TOWNS = /\b(city|town|village|settlement|neighbou?rhood|suburb|hill station|municipality|locality|hamlet|quarter|big city|metropolis|capital|resort|tambon|banjar|desa|kelurahan|commune|locality|megacity|resort town)\b/i;

const labels = new Map(read('labels.tsv').map((line) => line.split('\t') as [string, string]));
const types = new Map<string, Set<string>>();
const files = readdirSync(from);
for (const file of files.filter((name) => /^t\..*\.tsv$/.test(name))) {
  for (const line of read(file)) {
    const [thing, type] = line.match(/Q\d+/g) ?? [];
    if (thing && type) (types.get(thing) ?? types.set(thing, new Set()).get(thing)!).add(labels.get(type) ?? '');
  }
}

function kindOf(id: string, listed: boolean, rank: number) {
  // Files of sights by class (`s.`) hold nothing else.
  const known = types.get(id);
  if (!known) return listed ? SIGHT : null;
  const names = [...known];
  if (names.some((name) => STATIONS.test(name))) return STATION;
  if (names.some((name) => TOWNS.test(name) && !/former|ancient|municipality of west|administrative/i.test(name))) return TOWN;
  if (names.some((name) => /battle|siege|accident|disaster|earthquake|attack|festival|crash|riot|massacre|fire\b/i.test(name))) return null;
  if (names.some((name) => SIGHTS.test(name) && (!DROP.test(name) || /entertainment|shopping/.test(name)))) return SIGHT;
  // A hotel the world knows is a sight; any other shares its name with too many.
  if (rank >= 25 && names.some((name) => /\bhotel\b/i.test(name))) return SIGHT;
  return listed ? SIGHT : null;
}
/** What its classes and its name say it is. */
const sortsOf = (id: string, names: readonly string[]) => [...(types.get(id) ?? []), ...names].flatMap(plainWords).reduce((all, word) => all | sortOf(word), 0);

/** GeoNames' own points for sights, by country and name: a second opinion on Wikidata's. */
const second = new Map<string, { lat: number; lng: number }[]>();
for (const file of existsSync(`${from}/geo`) ? readdirSync(`${from}/geo`) : []) {
  for (const line of read(`geo/${file}`)) {
    const [name = '', ascii = '', lat, lng] = line.split('\t');
    for (const plain of new Set([plainName(name), plainName(ascii)])) {
      const key = `${file.slice(0, 2)} ${plain}`;
      (second.get(key) ?? second.set(key, []).get(key)!).push({ lat: Number(lat), lng: Number(lng) });
    }
  }
}
const far = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => 111 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));
/** How far GeoNames has the nearest place of this name, within 60 km; null: it has none. */
function apart(country: string, name: string, at: { lat: number; lng: number }) {
  const others = (second.get(`${country} ${plainName(name)}`) ?? []).map((other) => far(at, other)).filter((distance) => distance < 60);
  return others.length ? Math.min(...others) : null;
}
/** A point written to a hundredth of a degree, or to a whole minute, may be a kilometre or more off. */
const rough = (lng: string, lat: string) =>
  [lng, lat].some((part) => (part.split('.')[1] ?? '').length <= 1) || [lng, lat].every((part) => (part.split('.')[1] ?? '').length <= 2) || [lng, lat].every((part) => Math.abs(Number(part) * 60 - Math.round(Number(part) * 60)) < 0.002);
/** Things so large that their middle can be this far from any point on them, in km; the rest are a spot. */
const LARGE = ['lake', 'beach', 'hill', 'valley', 'island', 'garden', 'pass'].reduce((all, word) => all | sortOf(word), 0);
/** Looked at by hand: Wikidata has them to the minute only, and GeoNames, which has them finer, is where they are. */
/** Left out by hand: the list has the summit, and everybody means the temple 3 km below it. */
const NOT_MEANT = new Set(['Q669271' /* Doi Suthep */]);
const FINER: Record<string, readonly [lat: number, lng: number]> = { Q7136985: [34.08101, 74.87704] /* Pari Mahal, 0.6 km */ };
const LAKE = /\b(lake|lagoon|reservoir|tso|jheel)\b/i;
const townNear = (at: { lat: number; lng: number }, km: number) => [-1, 0, 1].some((y) => [-1, 0, 1].some((x) => (cells.get(cell(at.lat + y, at.lng + x)) ?? []).some((town) => far(at, town) <= km)));

/** The names of the towns within 30 km. */
const townsBy = (at: { lat: number; lng: number }) =>
  new Set([-1, 0, 1].flatMap((y) => [-1, 0, 1].flatMap((x) => (cells.get(cell(at.lat + y, at.lng + x)) ?? []).filter((town) => far(at, town) <= 30).map((town) => plainName(town.name)))));

/** Not a name on a plan: a list, a year, a code, a long title. */
const badName = (name: string) => /\d{3}|,|\/|:|\(|"/.test(name) || !latin.test(name) || name.length > 48 || plainName(name).length < 3;
/** Where what one language knows is still worth having: few have written about these. */
const RARE = new Set('IN NP BT LK AE MV'.split(' '));
const WORSHIP = /masjid|mosque|church|\bwat\b|temple|\bpura\b|gereja|chapel|cathedral|gurdwara|monastery|shrine/i;
const seen = new Set<string>();
/** The things that are in, for `check.ts` to ask OpenStreetMap about. */
const taken: string[] = [];
const read2 = (file: string) => read(file).slice(1);
const left = { bad: 0, class: 0, disputed: 0, lakes: 0, rough: 0 };
/** The names of what is left out, and where: another of the same name nearby cannot be told from it. */
const ghosts = new Map<string, { lat: number; lng: number }[]>();
const haunt = (country: string, names: Iterable<string>, at: { lat: number; lng: number }) => {
  for (const name of names) {
    const key = `${country} ${plainName(name)}`;
    (ghosts.get(key) ?? ghosts.set(key, []).get(key)!).push(at);
  }
};
/** Every position Wikidata has for a thing: some have two, and nothing says which is right. */
const positions = new Map<string, { lat: number; lng: number }[]>();
const things = files.filter((name) => /^[ns]\..*\.tsv$/.test(name)).sort();
for (const file of things) {
  for (const line of read2(file)) {
    const [, id, , lng, lat] = /(Q\d+)>\t(.*?)\t"Point\((-?[\d.]+) (-?[\d.]+)\)/.exec(line) ?? [];
    if (id) (positions.get(id) ?? positions.set(id, []).get(id)!).push({ lat: Number(lat), lng: Number(lng) });
  }
}
const spread = (id: string) => {
  const [first, ...rest] = positions.get(id) ?? [];
  return first ? Math.max(0, ...rest.map((other) => far(first, other))) : 0;
};
/** Where OpenStreetMap has the things that name their Wikidata number (`osm.tsv`): asked whether the two agree, never copied. */
const elsewhere = new Map<string, { lat: number; lng: number }[]>();
if (existsSync(`${from}/osm.tsv`)) {
  for (const line of read('osm.tsv')) {
    const [id = '', lat, lng] = line.split('\t');
    (elsewhere.get(id) ?? elsewhere.set(id, []).get(id)!).push({ lat: Number(lat), lng: Number(lng) });
  }
}
/** Whether OpenStreetMap has it `slack` or more from there; what it does not have says nothing. */
const astray = (id: string, at: { lat: number; lng: number }, slack: number) => {
  const others = elsewhere.get(id);
  return others !== undefined && Math.min(...others.map((other) => far(at, other))) > slack;
};
for (const file of things) {
  const country = file.split('.')[1]!;
  for (const line of read2(file)) {
    const f = line.split('\t');
    const id = /Q\d+/.exec(f[0]!)?.[0];
    const point = /Point\((-?[\d.]+(?:E-?\d+)?) (-?[\d.]+(?:E-?\d+)?)\)/.exec(f[2] ?? '');
    if (!id || !point || NOT_MEANT.has(id) || seen.has(`${country}${id}`)) continue;
    const unquote = (text: string) => text.replace(/^"|"(@en)?$/g, '');
    const label = unquote(f[1]!);
    const kind = kindOf(id, file.startsWith('s.'), Number(f[3]));
    const [lat, lng] = FINER[id] ?? [Number(point[2]), Number(point[1])];
    const name = label.replace(/\s*\(.*\)$/, '').replace(/,.*$/, '').trim();
    const others = unquote(f[4] ?? '').split('|').filter((other) => other && !badName(other) && plainName(other).length >= 4);
    const names = new Set(others.length > (Number(f[3]) >= 40 ? 40 : 12) ? [] : others);
    const drop = (why: keyof typeof left | null) => {
      if (why) left[why] += 1;
      haunt(country, [name, ...names], { lat, lng });
    };
    if (kind === null) {
      left.class += 1;
      continue;
    }
    // A hill, a mosque or a wat that one or two languages know is one of thousands of the same name.
    if (Number(f[3]) < 3 && kind === SIGHT && (!RARE.has(country) || WORSHIP.test(label))) {
      drop(null);
      continue;
    }
    if (kind === STATION && Number(f[3]) < 6) continue;
    // Abroad, a small town is in for being known.
    if (kind === TOWN && !NEAR.has(country) && Number(f[3]) < 45) continue;
    if (badName(name)) {
      left.bad += 1;
      continue;
    }
    const sorts = sortsOf(id, [name, ...names]);
    const row: Row = { area: stateOf(country, lat, lng), country, kind, lat, lng, name, names, rank: Number(f[3]), sorts };
    taken.push(id);
    const known = elsewhere.get(id);
    const agreed = (km: number) => known !== undefined && !astray(id, { lat, lng }, km);
    const imprecise = rough(point[1]!, point[2]!);
    if (kind === SIGHT || kind === STATION) {
      // Sources that put it apart: either may be right, so it is no pin, unless a third settles it. One rough point alone is none either.
      const other = apart(country, name, { lat, lng });
      const slack = kind === STATION || sorts & LARGE ? 3 : 1.5;
      const why = astray(id, { lat, lng }, slack) || (!agreed(1) && ((other !== null && other > slack) || spread(id) > slack)) ? 'disputed' : other === null && imprecise && !agreed(1) ? 'rough' : LAKE.test(name) && !townNear({ lat, lng }, 8) ? 'lakes' : null;
      // The middle of a lake with no town on it can be a day's drive from where anyone sees it (Pangong).
      if (why) {
        drop(why);
        continue;
      }
    } else if (!agreed(2) && (imprecise || spread(id) > (row.rank >= 60 ? 8 : 3) || astray(id, { lat, lng }, row.rank >= 60 ? 8 : 3))) {
      row.kind = TOWN_ABOUT;
    } else {
      row.agreed = agreed(2);
    }
    seen.add(`${country}${id}`);
    rows.push(row);
  }
}

/* ---- the middle of a very large city is where people mean ---- */
/** Its best known place, where a register has the city hall (Tokyo's is out in Shinjuku) or the middle of the ward map. */
const MIDDLE: Record<string, string> = {
  'AE Dubai': 'Burj Khalifa',
  'IN Delhi': 'Connaught Place',
  'IN Mumbai': 'Gateway of India',
  'IN New Delhi': 'Connaught Place',
  'JP Tokyo': 'Tokyo Station',
  'SG Singapore': 'Merlion Park',
  'VN Ho Chi Minh City': 'Bến Thành Market',
};
const middles = new Map<string, { lat: number; lng: number }>();
for (const file of files.filter((name) => /^n\..*\.tsv$/.test(name))) {
  for (const line of read2(file)) {
    const [, label = '', at = ''] = line.split('\t');
    const point = /Point\((-?[\d.]+) (-?[\d.]+)\)/.exec(at);
    const key = `${file.split('.')[1]} ${label.replace(/^"|"@en$/g, '')}`;
    if (point && !middles.has(key)) middles.set(key, { lat: Number(point[2]), lng: Number(point[1]) });
  }
}

writeFileSync(`${from}/taken.txt`, taken.join('\n'));

/* ---- one row for a town both have ---- */
const isTown = (row: Row) => row.kind === TOWN || row.kind === TOWN_ABOUT;
/** GeoNames' towns of every size, by country and name. */
const everyTown = new Map<string, Row[]>();
for (const all of cells.values()) for (const town of all) for (const plain of new Set([plainName(town.name), ...[...town.names].map(plainName)])) {
  const key = `${town.country} ${plain}`;
  (everyTown.get(key) ?? everyTown.set(key, []).get(key)!).push(town);
}
/** Towns too large for one middle: any of these is in the thick of it. */
const CITY = 60;
const kept: Row[] = [];
const towns = new Map<string, Row[]>();
for (const row of rows.sort((a, b) => b.rank - a.rank)) {
  if (isTown(row)) {
    const key = `${row.country} ${plainName(row.name)}`;
    const same = (towns.get(key) ?? towns.set(key, []).get(key)!).find((town) => Math.abs(town.lat - row.lat) < 0.15 && Math.abs(town.lng - row.lng) < 0.15);
    if (same) {
      for (const name of row.names) same.names.add(name);
      continue;
    }
    towns.get(key)!.push(row);
    // Where GeoNames has it too, the two have to agree; a rough point needs that second word.
    const twins = (everyTown.get(key) ?? []).filter((town) => town !== row).map((town) => ({ km: far(town, row), town })).filter(({ km }) => km < 25).sort((a, b) => a.km - b.km);
    const twin = twins[0];
    if (twin && !row.agreed) {
      row.kind = twin.km <= (row.rank >= CITY ? 8 : 3) ? TOWN : TOWN_ABOUT;
    }
  }
  kept.push(row);
}
for (const [city, sight] of Object.entries(MIDDLE)) {
  const country = city.slice(0, 2);
  const row = kept.find((town) => isTown(town) && town.country === country && town.name === city.slice(3));
  const at = middles.get(`${country} ${sight}`);
  if (!row || !at) throw new Error(`no middle for ${city}`);
  Object.assign(row, at, { kind: TOWN });
}
/* ---- a name that something left out also has, within a day's drive, is nobody's ---- */
const haunted = (row: Row) => row.kind === SIGHT && (ghosts.get(`${row.country} ${plainName(row.name)}`) ?? []).some((ghost) => far(ghost, row) > 1.5 && far(ghost, row) < 75) && row.rank < 20;
/**
 * A town that shares its name with something elsewhere in its country that is about as well known, and that the list lacks:
 * "Gobustan" is a town, and far oftener the rock carvings 60 km from it. The town cannot be told to be meant.
 */
const BIG = 60;
const PART = /\b(national|reserve|rock|archaeological|heritage|wildlife|tiger)\b/i;
const OFFICE = /\b(airport|canton|college|constituency|county|department|district|division|governorate|municipality|port|prefecture|province|railway|region|river|road|stadium|state|station|subdistrict|taluk|tehsil|university)\b/i;
const listed = new Map<string, Row[]>();
for (const row of kept) for (const plain of new Set([plainName(row.name)])) {
  const key = `${row.country} ${plain}`;
  (listed.get(key) ?? listed.set(key, []).get(key)!).push(row);
}
const spots = new Set(kept.map((row) => `${row.lat} ${row.lng}`));
const shared = new Set<Row>();
for (const file of files.filter((name) => /^[ns]\..*\.tsv$/.test(name))) {
  const country = file.split('.')[1]!;
  for (const line of read2(file)) {
    const [, text = '', at = '', known = '0'] = line.split('\t');
    const label = text.replace(/^"|"(@en)?$/g, '').replace(/\s*\(.*\)$/, '');
    const point = /Point\((-?[\d.]+) (-?[\d.]+)\)/.exec(at);
    if (!point || Number(known) < 12 || OFFICE.test(label)) continue;
    const place = { lat: Number(point[2]), lng: Number(point[1]) };
    const words = plainWords(label);
    for (let take = 1; take <= Math.min(4, words.length); take += 1) {
      const rest = words.slice(take);
      if (rest.length && !rest.some((word) => sortOf(word)) && !PART.test(rest.join(' '))) continue;
      const namesakes = listed.get(`${country} ${words.slice(0, take).join('')}`) ?? [];
      // It is in the list itself: which of them is meant is for the rules to tell.
      if (namesakes.some((row) => far(row, place) < 8) || (rest.length > 0 && spots.has(`${place.lat} ${place.lng}`))) continue;
      // Of the very same name and close by, it is the town's own province.
      for (const row of namesakes) if (isTown(row) && row.rank < BIG && Number(known) >= row.rank * 0.6 && far(row, place) > (rest.length ? 25 : 100)) shared.add(row);
    }
  }
}
const clear = kept.filter((row) => !haunted(row) && !shared.has(row));

/* ---- the file ---- */
if (existsSync(out)) rmSync(out);
const db = new Database(out);
db.run('PRAGMA page_size = 4096');
db.run('CREATE TABLE place (id INTEGER PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL, area TEXT NOT NULL, lat INTEGER NOT NULL, lng INTEGER NOT NULL, kind INTEGER NOT NULL, rank INTEGER NOT NULL, sorts INTEGER NOT NULL)');
db.run('CREATE TABLE name (key TEXT NOT NULL, place INTEGER NOT NULL, name TEXT NOT NULL, short INTEGER NOT NULL, PRIMARY KEY (key, place, name)) WITHOUT ROWID');
const addPlace = db.prepare('INSERT INTO place VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
const addName = db.prepare('INSERT OR IGNORE INTO name VALUES (?, ?, ?, ?)');
let names = 0;
/** Whether the rules can ever take a place by this name (`spansOf` in `place.ts`); the others only weigh. */
function isUsed(row: Row, words: readonly string[], short: number) {
  if (words.length > 5 || words.join('').length < 3) return false;
  if (short === 1 && (!(row.sorts & OWN_NAMED) || row.sorts & NAMED_AFTER)) return false;
  if (short && row.rank < (words.length === 1 ? 5 : 3)) return false;
  // A station is meant only where the line says so.
  if (row.kind === STATION) return words.some((word) => sortOf(word) & row.sorts);
  return true;
}
db.transaction(() => {
  clear.forEach((row, id) => {
    addPlace.run(id, row.name, row.country, row.area, Math.round(row.lat * 1e4), Math.round(row.lng * 1e4), row.kind, Math.min(row.rank, 400), row.sorts);
    const done = new Set<string>();
    const add = (name: string, short: number) => {
      const plain = plainName(name);
      if (!plain || done.has(plain)) return;
      done.add(plain);
      if (!isUsed(row, plainWords(name), short)) return;
      names += 1;
      // The place's own name is there already: an empty one stands for it.
      addName.run(placeKey(name), id, plain === plainName(row.name) ? '' : plain, short);
    };
    add(row.name, 0);
    for (const name of row.names) add(name, 0);
    // "Fushimi Inari Taisha" is also "Fushimi Inari": the name without the word for what it is.
    if (row.kind !== SIGHT) return;
    const towns = townsBy(row);
    for (const name of [row.name, ...row.names]) {
      const words = plainWords(name);
      // "Dubai Gold Souk" is "Gold Souk" on a plan for Dubai, "Universal Studios Singapore" is "Universal Studios".
      if (words.length > 2 && towns.has(words[0]!)) add(words.slice(1).join(' '), 2);
      if (words.length > 2 && towns.has(words.at(-1)!)) add(words.slice(0, -1).join(' '), 2);
      if (words.length > 1 && KIND_WORDS.has(words.at(-1)!)) add(words.slice(0, -1).join(' '), 1);
    }
  });
})();
db.run('VACUUM');
db.close();
const count = (kind: number) => kept.filter((row) => row.kind === kind).length;
console.log(JSON.stringify({ areas: count(AREA), bytes: statSync(out).size, left, names, haunted: kept.length - clear.length - shared.size, namesakes: shared.size, places: clear.length, sights: count(SIGHT), stations: count(STATION), towns: count(TOWN), townsAbout: count(TOWN_ABOUT) }));
