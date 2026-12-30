/**
 * Writes `features/map/namesakes.ts`: names that the list has for one place alone, or for places abroad, while GeoNames has
 * another of that name in India that a trip may as well mean. Bandipur, on the list, is a town in Nepal; the reserve in
 * Karnataka is not on it. After `towns.ts`; run again, it changes nothing.
 *
 *   bun scripts/places/namesakes.ts <folder with GeoNames' IN.txt>
 *
 * - The best known place of the name is abroad: any namesake in India that GeoNames knows by a second name counts.
 *   So it does for one known the world over that only goes by the name too ("Basi" is Bath in some languages).
 * - It is in India, and hardly known itself (Chail, in Uttar Pradesh): one that has more names than it.
 * Hamlets that GeoNames has no more than a name for are left out: nearly every name in India has one.
 */
import { Database } from 'bun:sqlite';
import { readFileSync, writeFileSync } from 'node:fs';

import { plainName } from '../../src/features/map/words';

/** `RENOWNED` and `FAMOUS` in `place.ts`: a place known better than that is meant, whatever else has its name. */
const RENOWNED = 50;
const FAMOUS = 20;
const TOWN = 1;

interface Place {
  lat: number;
  lng: number;
}
interface Entry extends Place {
  /** How many other names GeoNames has for it. */
  names: number;
  people: number;
}
interface Row extends Place {
  country: string;
  kind: number;
  name: string;
  /** Another name it was found by; empty: its own. */
  other: string;
  rank: number;
}
const far = (a: Place, b: Place) => 111.2 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));

const register = new Map<string, Entry[]>();
for (const line of readFileSync(`${process.argv[2] ?? '.'}/IN.txt`, 'utf8').split('\n')) {
  const f = line.split('\t');
  // Towns, hills, lakes and parks.
  if (!/^[HLPT]$/.test(f[6] ?? '')) continue;
  const entry = { lat: Number(f[4]), lng: Number(f[5]), names: f[3] ? f[3].split(',').length : 0, people: Number(f[14]) };
  for (const key of new Set([f[1]!, f[2]!].map(plainName))) (register.get(key) ?? register.set(key, []).get(key)!).push(entry);
}

const db = new Database(`${import.meta.dir}/../../assets/places.db`, { readonly: true });
const rows = (db.query('SELECT p.name, p.country, p.lat, p.lng, p.kind, p.rank, n.name AS other FROM name n JOIN place p ON p.id = n.place WHERE n.short = 0 AND p.kind IN (0, 1, 2, 4)').all() as Row[]).map((row) => ({ ...row, lat: row.lat / 1e4, lng: row.lng / 1e4 }));
const listed = new Map<string, Row[]>();
for (const row of rows) {
  const key = row.other || plainName(row.name);
  (listed.get(key) ?? listed.set(key, []).get(key)!).push(row);
}

const found: string[] = [];
for (const [key, all] of listed) {
  const entries = register.get(key);
  if (!entries || all.some(({ kind }) => kind === 0)) continue;
  const own = all.filter(({ name }) => plainName(name) === key);
  const best = (own.length ? own : all).reduce((one, other) => (other.rank > one.rank ? other : one));
  const isIndian = best.country === 'IN';
  if ((isIndian || own.length > 0) && best.rank >= (isIndian && best.kind === TOWN && own.length ? FAMOUS : RENOWNED)) continue;
  const here = Math.max(0, ...entries.filter((entry) => far(entry, best) <= 25).map(({ names }) => names));
  const isRival = isIndian ? ({ names }: Entry) => names >= 2 && names > here : ({ names, people }: Entry) => names > 0 || people >= 5000;
  if (entries.some((entry) => far(entry, best) > 25 && isRival(entry))) found.push(key);
}
found.sort();
const lines: string[] = [];
for (const name of found) {
  if (lines.length && lines.at(-1)!.length + name.length < 150) lines[lines.length - 1] += ` ${name}`;
  else lines.push(name);
}
writeFileSync(
  `${import.meta.dir}/../../src/features/map/namesakes.ts`,
  `/** Made by \`scripts/places/namesakes.ts\`: names of a place on the list that another in India has too, which is not on it. */\nexport const NAMESAKES: ReadonlySet<string> = new Set(\n  (\n${lines.map((line, index) => `    '${line}${index < lines.length - 1 ? ' ' : ''}'`).join(' +\n')}\n  ).split(' '),\n);\n`,
);
console.log(JSON.stringify({ names: found.length }));
