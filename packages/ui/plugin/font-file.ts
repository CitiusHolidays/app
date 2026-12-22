/** What the type generator and its tests read from a font file, and the one thing they change in one. */

interface Table {
  length: number;
  offset: number;
  /** Where the table's entry in the file's directory starts. */
  record: number;
}

function tablesOf(font: Buffer) {
  const tables = new Map<string, Table>();
  for (let i = 0, count = font.readUInt16BE(4); i < count; i += 1) {
    const record = 12 + i * 16;
    tables.set(font.toString("latin1", record, record + 4), { length: font.readUInt32BE(record + 12), offset: font.readUInt32BE(record + 8), record });
  }
  const at = (name: string) => {
    const table = tables.get(name);
    if (!table) throw new Error(`The font has no ${name} table`);
    return table;
  };
  return { at, tables };
}

/** The font's PostScript name (name ID 6). */
function postScriptNameOf(font: Buffer, name: number) {
  const strings = name + font.readUInt16BE(name + 4);
  for (let i = 0, count = font.readUInt16BE(name + 2); i < count; i += 1) {
    const record = name + 6 + i * 12;
    if (font.readUInt16BE(record + 6) !== 6) continue;
    const platform = font.readUInt16BE(record);
    const start = strings + font.readUInt16BE(record + 10);
    const bytes = Buffer.from(font.subarray(start, start + font.readUInt16BE(record + 8)));
    return platform === 3 || platform === 0 ? bytes.swap16().toString("utf16le") : bytes.toString("latin1");
  }
  throw new Error("The font has no PostScript name");
}

/** What a font file says about itself: its PostScript name, OS/2 weight class, and heights in ems. */
export function readFont(font: Buffer) {
  const { at } = tablesOf(font);
  const unitsPerEm = font.readUInt16BE(at("head").offset + 18);
  const hhea = at("hhea").offset;
  const os2 = at("OS/2").offset;
  return {
    ascent: font.readInt16BE(hhea + 4) / unitsPerEm,
    cap: font.readInt16BE(os2 + 88) / unitsPerEm,
    descent: -font.readInt16BE(hhea + 6) / unitsPerEm,
    postScriptName: postScriptNameOf(font, at("name").offset),
    weight: String(font.readUInt16BE(os2 + 4)),
  };
}

/** The sum of a run of 32-bit words, the last one padded with zeros (the OpenType table checksum). */
function checksum(bytes: Buffer) {
  const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

/**
 * A copy of `source` whose line is `ascent` ems up and `descent` ems down, in both places a phone
 * may read it from (hhea, and OS/2's typographic heights), with the file's checksums made good.
 * Nothing it draws changes.
 */
export function withLineHeights(source: Buffer, { ascent, descent }: { ascent: number; descent: number }) {
  const font = Buffer.from(source);
  const { at, tables } = tablesOf(font);
  const head = at("head").offset;
  const unitsPerEm = font.readUInt16BE(head + 18);
  for (const start of [at("hhea").offset + 4, at("OS/2").offset + 68]) {
    font.writeInt16BE(Math.round(ascent * unitsPerEm), start);
    font.writeInt16BE(-Math.round(descent * unitsPerEm), start + 2);
    font.writeInt16BE(0, start + 4);
  }
  // The whole file's adjustment lives in `head` and counts as zero while the sums are made.
  font.writeUInt32BE(0, head + 8);
  for (const { length, offset, record } of tables.values()) font.writeUInt32BE(checksum(font.subarray(offset, offset + length)), record + 4);
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, head + 8);
  return font;
}
