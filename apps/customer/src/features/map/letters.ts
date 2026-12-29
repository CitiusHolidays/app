import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { unzipSync } from 'fflate';
import { useEffect, useState } from 'react';

import { logEvent } from '@/lib/safe-log';

import { MAP_FONTS } from './style';

/**
 * The letters of the map. The app carries them (`assets/map-letters.zip`, made by `scripts/map-letters`), so none is ever
 * asked of a server; MapLibre reads them from files, so before the first map they are laid out on the phone, once. They
 * say nothing of the traveller, and stay when one signs out.
 */

/** Latin letters with all their marks (Tōkyō, Gəncə, București), dashes and quotes, and what else names in Latin letters have in them. */
const CARRIED = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '7680-7935', '8192-8447', '8448-8703', '12288-12543', '65280-65535'];
/** Every file of letters MapLibre may ask for. */
const ALL = Array.from({ length: 256 }, (_, index) => `${index * 256}-${index * 256 + 255}`);
/** Written when the last file is: without it the folder is half made. */
const ALL_THERE = 'all-there';
/** How many small files are written at once. */
const AT_A_TIME = 32;

const letters = Asset.fromModule(require('@/assets/map-letters.zip'));
const home = () => new Directory(Paths.document, 'map-letters');
/** Named by the fingerprint of what the app carries, so that new letters are never taken for the old. */
const folderOf = () => new Directory(home(), letters.hash ?? 'unknown');
const addressIn = (folder: Directory) => `${folder.uri.replace(/\/$/, '')}/{fontstack}/{range}.pbf`;

/**
 * A letter file (protocol buffer: field 1 a font, in it field 1 its name and field 2 its range) with no letter in it. A file
 * MapLibre cannot have stops the whole map: it waits for it for good, and nothing is ever drawn. And no style can rule one
 * out, for the tiles have Arabic, Korean and hearts in names they call English.
 */
function empty(font: string, range: string) {
  const field = (number: number, text: string) => String.fromCharCode(number * 8 + 2, text.length) + text;
  return field(1, field(1, font) + field(2, range));
}

/** Runs `work` on each of `items`, `atOnce` at a time. */
async function inTurn<T>(items: readonly T[], atOnce: number, work: (item: T) => Promise<unknown>, from = 0): Promise<void> {
  if (from >= items.length) return;
  await Promise.all(items.slice(from, from + atOnce).map(work));
  return inTurn(items, atOnce, work, from + atOnce);
}

function lettersHere(): string | null {
  try {
    const folder = folderOf();
    return new File(folder, ALL_THERE).exists ? addressIn(folder) : null;
  } catch (error) {
    logEvent('map.letters-read-failed', error);
    return null;
  }
}

async function layOut(): Promise<string> {
  const { localUri } = await letters.downloadAsync();
  if (!localUri) throw new Error('NoLetters');
  const zip = await new File(localUri).bytes();
  const folder = folderOf();
  for (const font of MAP_FONTS) new Directory(folder, font).create({ idempotent: true, intermediates: true });
  const files = MAP_FONTS.flatMap((font) => ALL.map((range) => ({ font, range })));
  await inTurn(files, AT_A_TIME, async ({ font, range }) => {
    const name = `${font}/${range}.pbf`;
    const carried = CARRIED.includes(range);
    const content = carried ? unzipSync(zip, { filter: (file) => file.name === name })[name] : empty(font, range);
    if (!content) throw new Error('NoLetters');
    await new File(folder, font, `${range}.pbf`).write(content);
  });
  await new File(folder, ALL_THERE).write('yes');
  dropOld(folder.name);
  return addressIn(folder);
}

/** The letters of earlier versions of the app. */
function dropOld(now: string) {
  try {
    for (const entry of home().list()) if (entry instanceof Directory && entry.name !== now) entry.delete();
  } catch (error) {
    logEvent('map.old-letters-delete-failed', error);
  }
}

let laying: Promise<string> | null = null;

/** Where the map reads its letters, once they are laid out. */
function putLetters(): Promise<string> {
  laying ??= layOut().finally(() => {
    laying = null;
  });
  return laying;
}

/** Where the map reads its letters, as `mapStyle` takes it. Undefined: they are being laid out. Null: they could not be, and are tried again with the next map. */
export function useLetters(): string | null | undefined {
  const [address, setAddress] = useState<string | null | undefined>(() => lettersHere() ?? undefined);
  const wanted = address === undefined;
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    putLetters()
      .catch((error: unknown) => {
        logEvent('map.letters-failed', error);
        return null;
      })
      .then((found) => {
        if (active) setAddress(found);
      });
    return () => {
      active = false;
    };
  }, [wanted]);
  return address;
}
