/**
 * Takes out of the list of places what OpenStreetMap has somewhere else. The last step, after `build.ts`: that one asks by
 * Wikidata number, which most temples and towns do not carry there; this one asks by name. Nothing is copied: a place stays
 * where the list has it, or goes.
 *
 *   bun scripts/places/spots.ts <folder for the answers> [--dry-run]        about a minute; answers that are there are not asked again
 *
 * - A sight on the very spot of another: out, unless OpenStreetMap has one of its name within 1 km.
 * - An Indian temple, mosque or church that OpenStreetMap has by name within 25 km, and not within 1 km: out.
 * - An Indian town that OpenStreetMap has by name within 25 km, and not within 3 km: no pin, but still a town (`TOWN_ABOUT`).
 *   A city of 300,000 people or more, with what is built on to it, may be 5 km off: its middle is a matter of opinion.
 * - What is out takes along the lesser known of its name within a day's drive: it cannot be told from it.
 */
import { $ } from 'bun';
import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { placeKey, plainName, plainWords, sortOf } from '../../src/features/map/words';

const to = process.argv[2] ?? '.';
const dry = process.argv.includes('--dry-run');
mkdirSync(to, { recursive: true });
const db = new Database(`${import.meta.dir}/../../assets/places.db`, { readonly: dry });

interface Row {
  country: string;
  id: number;
  kind: number;
  lat: number;
  lng: number;
  name: string;
  rank: number;
  sorts: number;
}
interface Other {
  lat: number;
  lng: number;
  /** The words of each of its names, as they sound: its own, in English, and the others. */
  each: readonly (readonly string[])[];
  /** All of them. */
  words: ReadonlySet<string>;
}

const PREFIXES = 'PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:> PREFIX geo: <http://www.opengis.net/ont/geosparql#> PREFIX geof: <http://www.opengis.net/def/function/geosparql/>';
const NAMES = '?o osmkey:name ?name OPTIONAL { ?o osmkey:name:en ?en } OPTIONAL { ?o osmkey:alt_name ?alt } ?o geo:hasGeometry/geo:asWKT ?g';
const INDIA = 'FILTER(geof:latitude(geof:centroid(?g)) > 6 && geof:latitude(geof:centroid(?g)) < 37 && geof:longitude(geof:centroid(?g)) > 68 && geof:longitude(geof:centroid(?g)) < 98)';
async function ask(file: string, where: string): Promise<Other[]> {
  const path = `${to}/${file}`;
  if (!existsSync(path)) {
    const query = `${PREFIXES} SELECT ?name ?en ?alt (geof:latitude(geof:centroid(?g)) AS ?lat) (geof:longitude(geof:centroid(?g)) AS ?lng) WHERE { ${where} }`;
    const answer = await fetch('https://qlever.dev/api/osm-planet', { body: new URLSearchParams({ query }), headers: { Accept: 'text/tab-separated-values', 'User-Agent': 'offline-place-list-check/1.0' }, method: 'POST', signal: AbortSignal.timeout(280_000) });
    if (!answer.ok) throw new Error(`${file}: HTTP ${answer.status}`);
    writeFileSync(path, await answer.text());
  }
  return readFileSync(path, 'utf8').split('\n').slice(1).filter(Boolean).map((line) => {
    const [name = '', en = '', alt = '', lat, lng] = line.split('\t');
    const each = [name, en, ...alt.split(';')].map(coreOf);
    return { each, lat: Number(lat), lng: Number(lng), words: new Set(each.flat()) };
  });
}

/** GeoNames' towns with their people: the file `fetch.ts` brings, or the smaller one of the same kind. */
async function geonames() {
  const path = `${to}/cities15000.txt`;
  if (!existsSync(path)) {
    const answer = await fetch('https://download.geonames.org/export/dump/cities15000.zip', { headers: { 'User-Agent': 'offline-place-list-build/1.0' } });
    if (!answer.ok) throw new Error(`cities15000: HTTP ${answer.status}`);
    await Bun.write(`${path}.zip`, answer);
    writeFileSync(path, await $`unzip -p ${path}.zip cities15000.txt`.quiet().text());
  }
  return readFileSync(path, 'utf8').split('\n').filter(Boolean);
}

/** Said of any temple, and no part of its name. */
const HONOUR = new Set('arulmigu arulmighu bhagwan devasthanam dham jee ji lord maharaj new old shree shri sree sri swami swamy the of and'.split(' '));
/** The words that tell a place from others, as they sound: "Shri Vishnupad Temple" is Vishnupad. */
function coreOf(name: string) {
  return plainWords(name).filter((word) => !HONOUR.has(word) && !sortOf(word) && word.length > 1).map(placeKey);
}
const far = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => 111.2 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));

/** Further off, one of its name is another of that name, and says nothing. */
const REACH = 25;
/** The nearest of its name, in km; null: none near. */
function nearest(row: Row, others: ReadonlyMap<string, readonly Other[]>) {
  const core = coreOf(row.name);
  const all = core.flatMap((word) => others.get(word) ?? []).filter((other) => core.every((word) => other.words.has(word))).map((other) => far(row, other)).filter((km) => km < REACH);
  return all.length ? Math.min(...all) : null;
}
function byWord(others: readonly Other[]) {
  const words = new Map<string, Other[]>();
  for (const other of others) for (const word of other.words) (words.get(word) ?? words.set(word, []).get(word)!).push(other);
  return words;
}

const rows = (db.query('SELECT * FROM place').all() as Row[]).map((row) => ({ ...row, lat: row.lat / 1e4, lng: row.lng / 1e4 }));
const spots = new Map<string, Row[]>();
for (const row of rows) if (row.kind === 2) {
  const spot = `${row.lat} ${row.lng}`;
  (spots.get(spot) ?? spots.set(spot, []).get(spot)!).push(row);
}
const shared = [...spots.values()].filter((all) => all.length > 1).flat();
const quoted = [...new Set(shared.map(({ name }) => JSON.stringify(name)))].join(' ');
const worship = byWord(await ask('worship.tsv', `?o osmkey:amenity "place_of_worship" . ${NAMES} . ${INDIA}`));
const towns = byWord(await ask('towns.tsv', `VALUES ?p { "city" "town" "village" "suburb" } ?o osmkey:place ?p . ${NAMES} . ${INDIA}`));
const named = byWord([...(await ask('named.tsv', `VALUES ?name { ${quoted} } ${NAMES}`)), ...(await ask('named-en.tsv', `VALUES ?en { ${quoted} } ?o osmkey:name:en ?en . ?o osmkey:name ?name . ?o geo:hasGeometry/geo:asWKT ?g`))]);

/** By hand, each looked at in OpenStreetMap: 18.6, 13.9 and 3.8 km off. */
const BY_HAND = new Set(['Vishnupad Temple IN', 'Padmavathi Temple IN', 'Kaal Bhairav Mandir IN']);
/** The middle of a very large city is where people mean (`MIDDLE` in `build.ts`), not where a map writes its name. */
const CHOSEN = new Set(['Delhi', 'Mumbai', 'New Delhi']);
const CITY = 300_000;
const CITY_OFF = 5;
/** Under that by their own count, and over it with what is built on to them (census of India, 2011, urban agglomerations). */
const WITH_AROUND = new Set(['Haridwar']);
const cities = (await geonames()).map((line) => line.split('\t')).filter((f) => f[8] === 'IN' && Number(f[14]) >= CITY).map((f) => ({ lat: Number(f[4]), lng: Number(f[5]), names: new Set([f[1]!, ...f[3]!.split(',')].map(plainName)) }));
const isCity = (row: Row) => WITH_AROUND.has(row.name) || cities.some((city) => city.names.has(plainName(row.name)) && far(city, row) < REACH);
const WORSHIP = ['temple', 'church', 'mosque'].reduce((all, word) => all | sortOf(word), 0);
const out = new Map<number, string>();
const about: string[] = [];
/** Cities that keep their pin at 3 to 5 km. */
const back: string[] = [];
const move = db.prepare('UPDATE place SET kind = 4 WHERE id = ?');
for (const row of shared) {
  const km = Math.min(nearest(row, named) ?? Infinity, row.country === 'IN' ? (nearest(row, worship) ?? Infinity) : Infinity);
  if (!(km <= 1)) out.set(row.id, `${row.name} ${row.country}: shares its spot`);
}
for (const row of rows) {
  if (row.country !== 'IN') continue;
  if (row.kind === 2 && (BY_HAND.has(`${row.name} ${row.country}`) || (row.sorts & WORSHIP && (nearest(row, worship) ?? 0) > 1))) out.set(row.id, out.get(row.id) ?? `${row.name} (${row.rank}): ${nearest(row, worship)?.toFixed(1) ?? 'by hand'} km`);
  if (row.kind !== 1 || CHOSEN.has(row.name)) continue;
  // Of a town, the very name: "Gaya" is no Bodh Gaya.
  const core = coreOf(row.name);
  const same = core.flatMap((word) => towns.get(word) ?? []).filter((other) => other.each.some((name) => name.length <= core.length + 1 && core.every((word) => name.includes(word)))).map((other) => far(row, other)).filter((km) => km < REACH);
  if (same.length && Math.min(...same) > 3 && Math.min(...same) <= CITY_OFF && isCity(row)) back.push(`${row.name}: ${Math.min(...same).toFixed(1)} km`);
  else if (same.length && Math.min(...same) > 3) {
    about.push(`${row.name} (${row.rank}): ${Math.min(...same).toFixed(1)} km`);
    if (!dry) move.run(row.id);
  }
}
const gone = rows.filter((row) => out.has(row.id));
const ghosts = new Map<string, Row[]>();
for (const row of gone) (ghosts.get(plainName(row.name)) ?? ghosts.set(plainName(row.name), []).get(plainName(row.name))!).push(row);
for (const row of rows) {
  if (row.kind !== 2 || out.has(row.id) || row.rank >= 20) continue;
  const ghost = (ghosts.get(plainName(row.name)) ?? []).find((other) => other.country === row.country && far(other, row) < 75);
  if (ghost && !((nearest(row, worship) ?? Infinity) <= 1)) out.set(row.id, `${row.name} ${row.country}: as another that is out`);
}
if (!dry) {
  db.transaction(() => {
    const [place, name] = [db.prepare('DELETE FROM place WHERE id = ?'), db.prepare('DELETE FROM name WHERE place = ?')];
    for (const id of out.keys()) {
      place.run(id);
      name.run(id);
    }
  })();
  db.run('VACUUM');
}
writeFileSync(`${to}/out.txt`, [...out.values()].join('\n'));
writeFileSync(`${to}/about.txt`, about.join('\n'));
console.log(JSON.stringify({ cities: back, out: out.size, ofThemShared: shared.filter((row) => out.has(row.id)).length, shared: shared.length, townsWithNoPin: about.length }));
