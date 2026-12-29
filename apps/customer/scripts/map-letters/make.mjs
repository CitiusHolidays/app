/**
 * Makes the letters the app carries for its map: MapLibre's glyph files, drawn from the app's own Allo (SIL Open Font License 1.1).
 * Two weights, and for each the four files of Latin letters with their marks, dashes and quotes, in one zip.
 *
 *   npm i --prefix <folder> fontnik@0.7.7        a tool of this script alone, not of the app
 *   node scripts/map-letters/make.mjs <folder>/node_modules
 *
 * Writes assets/map-letters.zip, the same bytes each time. `letters.test.ts` holds it to the fonts and ranges of the map.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { zipSync } from 'fflate';

const [modules] = process.argv.slice(2);
if (!modules) throw new Error('Name the node_modules that holds fontnik');
const fontnik = createRequire(`${modules}/x.js`)('fontnik');
const app = join(import.meta.dirname, '../..');
const FACES = { 'Allo Medium': 'Allo-Medium.otf', 'Allo SemiBold': 'Allo-SemiBold.otf' };
const STARTS = [0, 256, 7680, 8192];
/** A zip holds a time for each file: always this one. */
const mtime = new Date(2026, 0, 1);

const range = (font, start) => new Promise((resolve, reject) => fontnik.range({ end: start + 255, font, start }, (error, data) => (error ? reject(error) : resolve(new Uint8Array(data)))));
const files = Object.fromEntries(
  await Promise.all(
    Object.entries(FACES).flatMap(([face, file]) => {
      const font = readFileSync(join(app, '../../packages/ui/fonts/allo', file));
      return STARTS.map((start) => range(font, start).then((letters) => [`${face}/${start}-${start + 255}.pbf`, [letters, { mtime }]]));
    }),
  ),
);
const zip = zipSync(files, { level: 9 });
writeFileSync(join(app, 'assets/map-letters.zip'), zip);
console.log(JSON.stringify({ bytes: zip.length, files: Object.keys(files).length }));
