import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { logEvent } from '@/lib/safe-log';

import type { Found, Names, PlaceKind } from './place';
import { plainName } from './words';

/**
 * The list of places the app carries (`assets/places.db`, made by `scripts/places`): towns, sights and stations by
 * name. It is asked on the phone itself, so where a traveller goes is told to nobody, and it answers with no line.
 */

const list = Asset.fromModule(require('@/assets/places.db'));
/** Which list this is: the fingerprint of the file itself, so a new list is never taken for the old one. */
export const PLACES_VERSION = list.hash ?? 'unknown';

interface Row {
  area: string;
  country: string;
  id: number;
  kind: number;
  lat: number;
  lng: number;
  name: string;
  nameKey: string;
  /** Empty: the place's own name. */
  plain: string;
  rank: number;
  short: number;
  sorts: number;
}

/** The last is a town whose middle is not known well enough for a pin. */
const KINDS: readonly PlaceKind[] = ['area', 'town', 'sight', 'station', 'town'];
const TOWN_ABOUT = 4;
const SHORT = [null, 'sort', 'town'] as const;
/** Under SQLite's own limit on the values of one question. */
const AT_ONCE = 400;

export const REGION_QUERY = "SELECT area, name FROM place WHERE kind = 0 AND country = ? AND area IN ('', ?)";
export const placesQuery = (count: number) =>
  `SELECT n.key AS nameKey, n.name AS plain, n.short, p.* FROM name n JOIN place p ON p.id = n.place WHERE n.key IN (${Array.from({ length: count }, () => '?').join(',')})`;

/** The rows by the key they were found with. */
export function namesFrom(rows: readonly Row[]): Names {
  const names = new Map<string, Found[]>();
  for (const row of rows) {
    const kind = KINDS[row.kind];
    if (!kind) continue;
    const found: Found = { area: row.area, country: row.country, id: row.id, kind, lat: row.lat / 1e4, lng: row.lng / 1e4, name: row.name, plain: row.plain || plainName(row.name), rank: row.rank, short: SHORT[row.short] ?? null, sorts: row.sorts, sure: row.kind !== TOWN_ABOUT };
    const same = names.get(row.nameKey);
    if (same) same.push(found);
    else names.set(row.nameKey, [found]);
  }
  return names;
}

let opened: Promise<SQLiteDatabase> | null = null;

/** The copies of earlier lists that Android made (`open`): their names have another fingerprint. */
function dropOldLists() {
  try {
    const old = new Directory(Paths.cache).list().filter((entry) => entry instanceof File && /^ExponentAsset-.*\.db$/.test(entry.name) && !entry.name.includes(PLACES_VERSION));
    for (const file of old) file.delete();
  } catch (error) {
    logEvent('map.old-list-delete-failed', error);
  }
}

/**
 * An iPhone reads the list where it lies in the app. Android cannot open a file inside the app, so expo-asset copies it
 * out, and compares the copy's fingerprint with the app's own each time: one cut short, by a full phone or a closed app,
 * is made again before it is used.
 */
async function open() {
  const { localUri } = await list.downloadAsync();
  if (!localUri) throw new Error('No list of places');
  dropOldLists();
  const slash = localUri.lastIndexOf('/');
  return openDatabaseAsync(localUri.slice(slash + 1), undefined, localUri.slice(0, slash));
}

/** The country that a town is in, and its state there; empty: the list has none. A town near a border has its own state first. */
export async function findRegion({ area, country }: Pick<Found, 'area' | 'country'>): Promise<{ country: string; state: string }> {
  const db = await opened;
  const [own = ''] = area.split(' ');
  const rows = (await db?.getAllAsync<{ area: string; name: string }>(REGION_QUERY, [country, own])) ?? [];
  return { country: rows.find((row) => row.area === '')?.name ?? '', state: own ? (rows.find((row) => row.area === own)?.name ?? '') : '' };
}

/** What the list has for these keys. */
export async function findNames(keys: readonly string[]): Promise<Names> {
  opened ??= open().catch((error: unknown) => {
    // Asked again next time.
    opened = null;
    throw error;
  });
  const db = await opened;
  const parts = Array.from({ length: Math.ceil(keys.length / AT_ONCE) }, (_, index) => keys.slice(index * AT_ONCE, (index + 1) * AT_ONCE));
  const rows = await Promise.all(parts.map((part) => db.getAllAsync<Row>(placesQuery(part.length), [...part])));
  return namesFrom(rows.flat());
}
