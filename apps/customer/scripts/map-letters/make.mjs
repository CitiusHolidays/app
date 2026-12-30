/**
 * Makes the letters the app carries for its map: MapLibre's glyph files, drawn from the app's own Allo (SIL Open Font License 1.1),
 * two weights, in one zip. A letter that no file has is left out of its name without a word ("Gnc" for Gəncə), so every Latin
 * letter in these files that Allo has not gets a like one here: itself without its marks, or the nearest by its shape.
 *
 *   npm i --prefix <folder> fontnik@0.7.7 pbf@4.0.2        tools of this script alone, not of the app
 *   node scripts/map-letters/make.mjs <folder>/node_modules
 *
 * Writes assets/map-letters.zip, the same bytes each time. `letters.test.ts` holds it to the fonts and ranges of the map, and to
 * the letters that names on the map have.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { zipSync } from 'fflate';

const [modules] = process.argv.slice(2);
if (!modules) throw new Error('Name the node_modules that holds fontnik and pbf');
const fontnik = createRequire(`${modules}/x.js`)('fontnik');
const { default: Pbf } = await import(`${modules}/pbf/index.js`);
const app = join(import.meta.dirname, '../..');
const FACES = { 'Allo Medium': 'Allo-Medium.otf', 'Allo SemiBold': 'Allo-SemiBold.otf' };
/** Latin, marks that stand alone, Cyrillic (a few names mix it in), more Latin, dashes and quotes, signs such as №, the Japanese dot, and wide Latin letters. */
const STARTS = [0, 256, 512, 768, 1024, 7680, 8192, 8448, 12288, 65280];
/** A zip holds a time for each file: always this one. */
const mtime = new Date(2026, 0, 1);

/** Letters that are not another with a mark, under the one drawn for them. */
const LIKE = {
  '!': 'ǃ',
  '2': 'ƻ',
  '5': 'Ƽƽ',
  A: 'Ⱥ',
  B: 'ƁƂɃʙ',
  C: 'ƇȻʗ',
  D: 'ƉƊƋ',
  E: 'ƎƐɆ',
  F: 'Ƒ',
  G: 'ƓǤɢʛ',
  H: 'ʜ',
  Hv: 'Ƕ',
  I: 'ƖƗɪ',
  J: 'Ɉ',
  K: 'Ƙ',
  L: 'Ƚʟ',
  LL: 'Ỻ',
  N: 'ƝȠɴ',
  O: 'ƆƟʘ',
  OE: 'ɶ',
  OI: 'Ƣ',
  OU: 'Ȣ',
  P: 'Ƥ',
  Q: 'Ɋ',
  R: 'ƦɌʀʁ',
  S: 'ƧƩ',
  T: 'ƬƮȾ',
  U: 'ƱɄ',
  V: 'ƲɅỼ',
  W: 'ƜǷ',
  Y: 'ƔƳȜɎʏỾ',
  Z: 'ƵƷƸǮȤ',
  a: 'ɐɑɒẚ',
  b: 'ƀƃƄƅɓ',
  c: 'ƈȼɕ',
  d: 'ƌƍȡɖɗẟ',
  db: 'ȸ',
  dz: 'ʣʤʥ',
  e: 'ɇɘɛɜɝɞʚ',
  f: 'ƒɸ',
  fn: 'ʩ',
  g: 'ǥɠɡ',
  h: 'ɥɦɧʮʯ',
  hv: 'ƕ',
  i: 'ɨɩ',
  j: 'ȷɉɟʄʝ',
  k: 'ƙʞ',
  l: 'ƚƛȴɫɬɭ',
  ll: 'ỻ',
  ls: 'ʪ',
  lz: 'ɮʫ',
  m: 'ɱ',
  n: 'ƞȵɲɳʭ',
  o: 'ɔɤɵɷ',
  oi: 'ƣ',
  ou: 'ȣ',
  p: 'ƥ',
  q: 'ɋʠ',
  qp: 'ȹ',
  r: 'ɍɹɺɻɼɽɾɿ',
  s: 'ƨƪȿʂʃʅʆẜẝ',
  t: 'ƫƭȶʇʈ',
  tc: 'ʨ',
  ts: 'ƾʦʧ',
  u: 'ʉʊ',
  v: 'ʋʌỽ',
  w: 'ƿɯɰʍʬ',
  y: 'ƴȝɏɣʎỿ',
  z: 'ƶƹƺǯȥɀʐʑʒʓ',
  '|': 'ǀǂ',
  '||': 'ǁ',
  Æ: 'ǢǼ',
  Ø: 'Ǿ',
  ß: 'ẞ',
  æ: 'ǣǽ',
  ø: 'ǿ',
  ə: 'ɚ',
  '‘': 'ʕʢ',
  '’': 'Ɂɂʔʖʡ',
};
/** Cyrillic beyond Russian (Mongolian, Tajik, Kazakh and others), the same way. */
const CYRILLIC = {
  I: 'Ӏӏ',
  V: 'ѴѶ',
  Y: 'ҮҰ',
  h: 'Һһ',
  v: 'ѵѷ',
  Æ: 'Ӕ',
  æ: 'ӕ',
  Г: 'ҒҔӶӺ',
  Е: 'ѤҼҾ',
  Ж: 'Җ',
  З: 'ѮҘӠ',
  Й: 'Ҋ',
  К: 'ҚҜҞҠӃ',
  Л: 'Ӆ',
  М: 'Ӎ',
  Н: 'ҢҤӇӉ',
  О: 'ѠѲѺѼѾҨӨӪ',
  П: 'ѰҦ',
  Р: 'Ҏ',
  С: 'ҀҪ',
  Т: 'Ҭ',
  У: 'ѪѸ',
  Х: 'ҲӼӾ',
  Ц: 'Ҵ',
  Ч: 'ҶҸӋ',
  Ь: 'ѢҌ',
  Э: 'Ӭ',
  Ю: 'Ѭ',
  Я: 'ѦѨ',
  г: 'ғҕӷӻ',
  е: 'ѥҽҿ',
  ж: 'җ',
  з: 'ѯҙӡ',
  й: 'ҋ',
  к: 'қҝҟҡӄ',
  л: 'ӆ',
  м: 'ӎ',
  н: 'ңҥӈӊ',
  о: 'ѡѳѻѽѿҩөӫ',
  п: 'ѱҧ',
  р: 'ҏ',
  с: 'ҁҫ',
  т: 'ҭ',
  у: 'ѫѹүұ',
  х: 'ҳӽӿ',
  ц: 'ҵ',
  ч: 'ҷҹӌ',
  ь: 'ѣҍ',
  ю: 'ѭ',
  я: 'ѧѩ',
};
/** Greek letters that look like a Latin one, which some names have in its place. Names with any other are left out (`style.ts`). */
const GREEK = Object.fromEntries([...'ABEZHIKMNOPTYXo'].map((latin, index) => [latin, 'ΑΒΕΖΗΙΚΜΝΟΡΤΥΧο'[index]]));
/** Signs of other kinds. */
const SIGNS = { '\u2018': 'ʻʽʿˋ‛', '\u2019': 'ʹʼʾˈˊ′', '\u201c': '‟', '\u201d': 'ʺ″', '-': '‐‑⁃', '\u00b7': '‧・･', '\u2026': '‥', '|': '‖' };
const LIKES = new Map([LIKE, CYRILLIC, GREEK, SIGNS].flatMap(Object.entries).flatMap(([like, some]) => [...some].map((letter) => [letter, like])));
/** The schwa of Azerbaijani: an e turned round. */
const TURNED = { Ə: 'E', ə: null, ǝ: null, Ә: 'E', ә: null, Ǝ: 'E' };

/** What is drawn for a letter Allo has not, as letters it may have. Null: nothing, for it is no letter one would miss. */
function standIn(letter) {
  if (LIKES.has(letter)) return LIKES.get(letter);
  if (/\p{Zs}/u.test(letter)) return ' ';
  if (!/[\p{Script=Latin}\p{Script=Cyrillic}\p{N}\p{P}\p{S}]/u.test(letter)) return null;
  const plain = letter.normalize('NFKD').replace(/\p{M}/gu, '');
  return plain && plain !== letter ? [...plain].map((one) => LIKES.get(one) ?? one).join('') : null;
}

const EDGE = 3;
/** The value of a letter's outline in its picture, and how much a pixel further in or out is. */
const LINE = 191;
const STEP = 32;

const at = (glyph, x, y) => (x < 0 || y < 0 || x >= glyph.width + EDGE * 2 || y >= glyph.height + EDGE * 2 ? 0 : glyph.bitmap[y * (glyph.width + EDGE * 2) + x]);

/** A letter turned half round on its own middle; as tall as `tall`, when given, its lines made hardly thicker. */
function turned(glyph, tall) {
  const scale = tall ? tall.height / glyph.height : 1;
  const [width, height] = [Math.round(glyph.width * scale), Math.round(glyph.height * scale)];
  const across = width + EDGE * 2;
  const bitmap = Buffer.alloc(across * (height + EDGE * 2));
  // Drawn larger its lines are thicker by as much; most of that is taken off, half on each side of a line some 2.6 pixels wide.
  const thinner = Math.max(0, scale - 1.08) * 1.3 * STEP;
  for (let y = 0; y < height + EDGE * 2; y += 1)
    for (let x = 0; x < across; x += 1) {
      const [u, v] = [(width - 1 - (x - EDGE) + 0.5) / scale - 0.5 + EDGE, (height - 1 - (y - EDGE) + 0.5) / scale - 0.5 + EDGE];
      const [left, top] = [Math.floor(u), Math.floor(v)];
      const [a, b] = [u - left, v - top];
      const value = (at(glyph, left, top) * (1 - a) + at(glyph, left + 1, top) * a) * (1 - b) + (at(glyph, left, top + 1) * (1 - a) + at(glyph, left + 1, top + 1) * a) * b;
      bitmap[y * across + x] = value === 0 ? 0 : Math.max(0, Math.min(255, Math.round(LINE + (value - LINE) * scale - thinner)));
    }
  const advance = Math.round(glyph.advance * scale);
  return { advance, bitmap, height, left: Math.max(0, advance - Math.round(glyph.left * scale) - width), top: tall ? tall.top : glyph.top, width };
}

/** Letters one after another as one. */
function row(glyphs) {
  if (glyphs.length === 1) return glyphs[0];
  let pen = 0;
  const placed = glyphs.map((glyph) => {
    const one = { ...glyph, left: pen + glyph.left };
    pen += glyph.advance;
    return one;
  });
  const drawn = placed.filter(({ width }) => width > 0);
  const left = Math.min(...drawn.map((one) => one.left));
  const top = Math.max(...drawn.map((one) => one.top));
  const width = Math.max(...drawn.map((one) => one.left + one.width)) - left;
  const height = top - Math.min(...drawn.map((one) => one.top - one.height));
  const across = width + EDGE * 2;
  const bitmap = Buffer.alloc(across * (height + EDGE * 2));
  for (const one of drawn)
    for (let y = 0; y < one.height + EDGE * 2; y += 1)
      for (let x = 0; x < one.width + EDGE * 2; x += 1) {
        const spot = (y + top - one.top) * across + x + one.left - left;
        bitmap[spot] = Math.max(bitmap[spot], at(one, x, y));
      }
  return { advance: pen, bitmap, height, left, top, width };
}

const FIELDS = [, 'id', 'bitmap', 'width', 'height', 'left', 'top', 'advance'];
function read(data) {
  const glyphs = new Map();
  const glyph = (tag, item, pbf) => {
    if (tag === 2) item.bitmap = Buffer.from(pbf.readBytes());
    else if (tag === 5 || tag === 6) item[FIELDS[tag]] = pbf.readSVarint();
    else if (FIELDS[tag]) item[FIELDS[tag]] = pbf.readVarint();
  };
  const stack = (tag, _, pbf) => {
    if (tag !== 3) return;
    const { id, ...item } = pbf.readMessage(glyph, { advance: 0, bitmap: null, height: 0, id: 0, left: 0, top: 0, width: 0 });
    glyphs.set(String.fromCodePoint(id), item);
  };
  new Pbf(data).readFields((tag, _, pbf) => tag === 1 && pbf.readMessage(stack, null), null);
  return glyphs;
}
function write(face, start, glyphs) {
  const pbf = new Pbf();
  pbf.writeMessage(1, (_, stack) => {
    stack.writeStringField(1, face);
    stack.writeStringField(2, `${start}-${start + 255}`);
    for (const [letter, item] of glyphs)
      stack.writeMessage(3, (__, out) => {
        out.writeVarintField(1, letter.codePointAt(0));
        if (item.bitmap?.length) out.writeBytesField(2, item.bitmap);
        out.writeVarintField(3, item.width);
        out.writeVarintField(4, item.height);
        out.writeSVarintField(5, item.left);
        out.writeSVarintField(6, item.top);
        out.writeVarintField(7, item.advance);
      }, null);
  }, null);
  return new Uint8Array(pbf.finish());
}

const range = (font, start) => new Promise((resolve, reject) => fontnik.range({ end: start + 255, font, start }, (error, data) => (error ? reject(error) : resolve(read(data)))));
async function filesOf([face, file]) {
  const font = readFileSync(join(app, '../../packages/ui/fonts/allo', file));
  const own = await Promise.all(STARTS.map((start) => range(font, start)));
  const all = new Map(own.flatMap((glyphs) => [...glyphs]));
  const drawn = (letter) => {
    if (letter in TURNED) return turned(all.get('e'), TURNED[letter] && all.get(TURNED[letter]));
    const like = standIn(letter);
    const parts = like === null ? [] : [...like].map((one) => (one in TURNED ? turned(all.get('e'), TURNED[one] && all.get(TURNED[one])) : all.get(one)));
    return parts.length && parts.every(Boolean) ? row(parts) : null;
  };
  return STARTS.map((start, index) => {
    const glyphs = Array.from({ length: 256 }, (_, more) => String.fromCodePoint(start + more)).flatMap((letter) => {
      const glyph = own[index].get(letter) ?? drawn(letter);
      return glyph ? [[letter, glyph]] : [];
    });
    return [`${face}/${start}-${start + 255}.pbf`, [write(face, start, glyphs), { mtime }]];
  });
}

const files = Object.fromEntries((await Promise.all(Object.entries(FACES).map(filesOf))).flat());
const zip = zipSync(files, { level: 9 });
writeFileSync(join(app, 'assets/map-letters.zip'), zip);
console.log(JSON.stringify({ bytes: zip.length, files: Object.keys(files).length }));
