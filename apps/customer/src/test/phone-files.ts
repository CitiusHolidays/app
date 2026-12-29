import { gzipSync, strToU8 } from 'fflate';

/** Stands in for `expo-file-system`: `jest.mock('expo-file-system', () => jest.requireActual('@/test/phone-files'))`. */
export const phoneFiles = {
  /** Path → what is in it. */
  disk: new Map<string, Uint8Array>(),
  /** Called before each file is written. */
  onWrite: (_path: string): void => undefined,
};

const join = (parts: unknown[]) => parts.map((part) => (typeof part === 'string' ? part : (part as { uri: string }).uri).replace(/\/$/, '')).join('/');
const nameOf = (uri: string) => uri.replace(/\/$/, '').split('/').at(-1)!;
export class Directory {
  uri: string;
  constructor(...parts: unknown[]) {
    this.uri = `${join(parts)}/`;
  }
  get name() {
    return nameOf(this.uri);
  }
  get exists() {
    return [...phoneFiles.disk.keys()].some((path) => path.startsWith(this.uri));
  }
  create() {
    phoneFiles.disk.set(this.uri, new Uint8Array(0));
  }
  delete() {
    if (!this.exists) throw new Error('UnableToDelete');
    for (const path of [...phoneFiles.disk.keys()]) if (path.startsWith(this.uri)) phoneFiles.disk.delete(path);
  }
  list() {
    const names = new Map<string, boolean>();
    for (const path of phoneFiles.disk.keys()) {
      if (!path.startsWith(this.uri) || path === this.uri) continue;
      const [name, ...rest] = path.slice(this.uri.length).split('/');
      names.set(name!, names.get(name!) || rest.length > 0);
    }
    return [...names].map(([name, folder]) => (folder ? new Directory(this, name) : new File(this, name)));
  }
}
export class File {
  uri: string;
  constructor(...parts: unknown[]) {
    this.uri = join(parts);
  }
  get name() {
    return nameOf(this.uri);
  }
  get exists() {
    return phoneFiles.disk.has(this.uri);
  }
  delete() {
    phoneFiles.disk.delete(this.uri);
  }
  async bytes() {
    return new Uint8Array(jest.requireActual('node:fs').readFileSync('assets/map-letters.zip'));
  }
  textSync() {
    return String.fromCharCode(...phoneFiles.disk.get(this.uri)!);
  }
  async write(content: string | Uint8Array) {
    this.writeSync(content);
  }
  writeSync(content: string | Uint8Array) {
    phoneFiles.onWrite(this.uri);
    // As the phone does, it makes no folder.
    const folder = `${this.uri.slice(0, this.uri.lastIndexOf('/'))}/`;
    if (![...phoneFiles.disk.keys()].some((path) => path.startsWith(folder))) throw new Error(`UnableToWrite ${this.uri}`);
    phoneFiles.disk.set(this.uri, typeof content === 'string' ? Uint8Array.from(content, (letter) => letter.charCodeAt(0)) : content);
  }
}
export const Paths = { document: { parentDirectory: { uri: 'file:///home/' }, uri: 'file:///app/' } };

/** A height as its source sends it: how a PNG of 256 by 256 begins and ends, and `said` between. */
export const heightOf = (said: string) =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, ...strToU8('IHDR'), 0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0, ...strToU8(said), 0, 0, 0, 0, ...strToU8('IEND'), 0xae, 0x42, 0x60, 0x82]);

/** A trip's piece as the server sends it, `said` in each of its squares. Without `heights` it is that of a server that knows of none. */
export function pieceOf(names: readonly string[], said = 'town', v = 1, heights?: Readonly<Record<string, Uint8Array>>) {
  const parts: Uint8Array[] = [];
  let at = 0;
  const put = (name: string, bytes: Uint8Array) => {
    const entry = [name, at, bytes.length];
    at += bytes.length;
    parts.push(bytes);
    return entry;
  };
  const tiles = names.map((name) => put(name, gzipSync(strToU8(`${said} ${name}`))));
  const list = heights && Object.entries(heights).map(([name, png]) => put(name, png));
  const index = strToU8(JSON.stringify({ heights: list, tiles, v }));
  const start = new Uint8Array(4);
  new DataView(start.buffer).setUint32(0, index.length, true);
  return Uint8Array.from([start, index, ...parts].flatMap((part) => [...part]));
}
