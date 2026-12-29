/**
 * Makes the list's towns towns. After `spots.ts`, the very last step: only towns have a pin (`SIGHTS_HAVE_PINS` in
 * `features/map/place.ts`), and Wikidata calls a good deal a town that is none (the Brandenburg Gate, Troy, a resort).
 *
 *   bun scripts/places/towns.ts <folder with the downloaded sources> [--dry-run]        run again, it changes nothing
 *
 * - A town that GeoNames, the register of towns, has none of its name for: no pin, but still a name (`TOWN_ABOUT`).
 * - A town that has its name from another in the list, 25 km off or more, and is missing from it: in, with no pin, so that
 *   the name is known to be shared ("Bilaspur" is in Himachal too). Only where the list has small towns at all (`SMALL`).
 * - A town that GeoNames has none of, by the name of a well known one of its state: out. It is that one in a wrong spot
 *   (Cần Thơ), or another under its name ("Ajmer", which is Jalor), and would make the name a shared one.
 * - What was measured by hand in OpenStreetMap is put there (`MEASURED`).
 */
import { $ } from 'bun';
import { Database } from 'bun:sqlite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { placeKey, plainName, plainWords, sortOf } from '../../src/features/map/words';

const from = process.argv[2] ?? '.';
const dry = process.argv.includes('--dry-run');
const db = new Database(`${import.meta.dir}/../../assets/places.db`, { readonly: dry });

/** As in `build.ts`. */
const TOWN = 1;
const TOWN_ABOUT = 4;
const SMALL = 'IN NP BT LK MV TH ID MY SG VN JP AE GR'.split(' ');
/** The smallest town that counts in a trip to a whole country (`inScope` in `place.ts`): about 6,800 people. */
const LEAST_RANK = 12;
const rankOf = (people: number) => Math.round(Math.log10(people + 10) * 3);
const WELL_KNOWN = 60;
const MEASURED: readonly { at: readonly [lat: number, lng: number]; country: string; name: string }[] = [{ at: [19.8654, 86.1122], country: 'IN', name: 'Chandrabhaga beach' }];

interface Town {
  area: string;
  lat: number;
  lng: number;
  name: string;
  people: number;
}
interface Row {
  country: string;
  id: number;
  kind: number;
  lat: number;
  lng: number;
  name: string;
  rank: number;
}
const far = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => 111.2 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));

async function geonames(file: string) {
  const path = `${from}/${file}.txt`;
  if (!existsSync(path)) {
    const answer = await fetch(`https://download.geonames.org/export/dump/${file}.zip`, { headers: { 'User-Agent': 'offline-place-list-build/1.0' } });
    if (!answer.ok) throw new Error(`${file}: HTTP ${answer.status}`);
    await Bun.write(`${from}/${file}.zip`, answer);
    writeFileSync(path, await $`unzip -p ${from}/${file}.zip ${file}.txt`.quiet().text());
  }
  return readFileSync(path, 'utf8').split('\n');
}

/** GeoNames' towns by the sound of each of their names: Cologne is Köln, and Baramulla is Baramula. */
const register = new Map<string, Town[]>();
const large: (Town & { country: string })[] = [];
for (const file of ['cities500', ...SMALL]) {
  for (const line of await geonames(file)) {
    const f = line.split('\t');
    if (f[6] !== 'P') continue;
    const town = { area: f[10]!, country: f[8]!, lat: Number(f[4]), lng: Number(f[5]), name: f[1]!, people: Number(f[14]) };
    if (file === 'cities500') large.push(town);
    for (const key of new Set([f[1]!, f[2]!, ...f[3]!.split(',')].filter((name) => plainName(name)).map(placeKey))) (register.get(key) ?? register.set(key, []).get(key)!).push(town);
  }
}

const rows = (db.query('SELECT * FROM place').all() as Row[]).map((row) => ({ ...row, lat: row.lat / 1e4, lng: row.lng / 1e4 }));
const PORT = sortOf('port');
const saysSight = (name: string) => plainWords(name).some((word) => sortOf(word) & ~PORT);
/** Old names and ruins that the town beside them also goes by in the register, and quarters that are a beach or a square. */
const NO_TOWN = new Set(['Bondi Beach AU', 'Constantinople TR', 'Edo JP', 'Ephesus TR', 'Times Square US']);
/** "Nikkō-shi" and "Malacca City" say the word for a city with their name. */
const bare = (name: string) => name.replace(/(?:-shi|-chō| City| Town)$/, '');
/** A hamlet with no people counted is one of thousands of its name, and no witness for a beach or a fort. */
const isTown = (row: Row) =>
  !NO_TOWN.has(`${row.name} ${row.country}`) &&
  [row.name, bare(row.name)].some((name) => (register.get(placeKey(name)) ?? []).some((town) => (town.people > 0 ? far(town, row) < (plainName(town.name) === plainName(name) ? 25 : 10) : far(town, row) < 5 && !saysSight(name))));
const none = rows.filter((row) => row.kind === TOWN && !isTown(row));

const listed = new Map<string, { lat: number; lng: number }[]>();
for (const row of rows) if (row.kind === TOWN || row.kind === TOWN_ABOUT) {
  const key = `${row.country} ${plainName(row.name)}`;
  (listed.get(key) ?? listed.set(key, []).get(key)!).push(row);
}
const same = (row: Row) => (listed.get(`${row.country} ${plainName(row.name)}`) ?? []) as Row[];
/** Each with the town it takes its name from, which is as well known as the better known of the two. */
const ghosts = rows.flatMap((row) => {
  if (row.kind !== TOWN_ABOUT || isTown(row)) return [];
  const real = same(row).find((other) => other.kind === TOWN && Math.max(other.rank, row.rank) >= WELL_KNOWN && other.area.split(' ')[0] === row.area.split(' ')[0] && far(other, row) > 25);
  return real ? [{ rank: Math.max(real.rank, row.rank), real, row }] : [];
});
const missing = large.filter((town) => {
  if (!SMALL.includes(town.country) || rankOf(town.people) < LEAST_RANK) return false;
  const same = listed.get(`${town.country} ${plainName(town.name)}`);
  if (!same || same.some((other) => far(other, town) < 25)) return false;
  same.push(town);
  return true;
});

if (!dry) {
  db.transaction(() => {
    const about = db.prepare('UPDATE place SET kind = ? WHERE id = ?');
    for (const row of none) about.run(TOWN_ABOUT, row.id);
    const [place, name] = [db.prepare('INSERT INTO place VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)'), db.prepare("INSERT INTO name VALUES (?, ?, '', 0)")];
    let id = Math.max(...rows.map((row) => row.id));
    for (const town of missing) {
      id += 1;
      place.run(id, town.name, town.country, town.area, Math.round(town.lat * 1e4), Math.round(town.lng * 1e4), TOWN_ABOUT, rankOf(town.people));
      name.run(placeKey(town.name), id);
    }
    const put = db.prepare('UPDATE place SET lat = ?, lng = ? WHERE name = ? AND country = ?');
    for (const { at, country, name: called } of MEASURED) if (put.run(Math.round(at[0] * 1e4), Math.round(at[1] * 1e4), called, country).changes !== 1) throw new Error(`not one ${called}`);
    for (const { rank, real, row } of ghosts) {
      db.run('UPDATE place SET rank = ? WHERE id = ?', [rank, real.id]);
      db.run('DELETE FROM name WHERE place = ?', [row.id]);
      db.run('DELETE FROM place WHERE id = ?', [row.id]);
    }
  })();
  db.run('VACUUM');
}
writeFileSync(`${from}/no-town.txt`, none.sort((a, b) => b.rank - a.rank).map((row) => `${row.name} ${row.country} (${row.rank})`).join('\n'));
console.log(JSON.stringify({ added: missing.map((town) => `${town.name} ${town.country}.${town.area}`), noTown: none.length, out: ghosts.map(({ row }) => `${row.name} ${row.country} ${row.id}`) }));
