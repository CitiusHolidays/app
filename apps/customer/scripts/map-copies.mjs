/**
 * Counts the copies of the map library in the app's bundle for each phone; there must be one. It has a build for `import`
 * and one for `require`: with both in the bundle, the second registers every native view again and the app closes.
 *
 *   node scripts/map-copies.mjs          takes about a minute, and writes only to a temporary folder
 *
 * Prints {"android":1,"ios":1}. Exit code 0 with one copy on each, 1 with any other count or no bundle.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Stands once in each copy: the camera's native view, as it is registered. */
const ONCE = /uiViewClassName:\s*["']MLRNCamera["']/g;
const PHONES = ['android', 'ios'];

function count() {
  const out = mkdtempSync(join(tmpdir(), 'map-copies-'));
  try {
    const made = spawnSync('bunx', ['expo', 'export', ...PHONES.flatMap((phone) => ['--platform', phone]), '--no-bytecode', '--no-minify', '--output-dir', out], { cwd: join(import.meta.dirname, '..'), stdio: ['ignore', 'ignore', 'inherit'] });
    if (made.status !== 0) throw new Error(`expo export ended with ${made.status}`);
    const files = readdirSync(out, { recursive: true }).map(String);
    return PHONES.map((phone) => {
      const code = files.filter((file) => file.includes(`js/${phone}/`) && file.endsWith('.js'));
      return [phone, code.reduce((all, file) => all + (readFileSync(join(out, file), 'utf8').match(ONCE)?.length ?? 0), 0)];
    });
  } finally {
    rmSync(out, { force: true, recursive: true });
  }
}

if (process.argv.includes('--help')) {
  console.log('node scripts/map-copies.mjs: about a minute; exits 0 when the bundle for each phone holds the map library once.');
} else {
  const copies = count();
  console.log(JSON.stringify(Object.fromEntries(copies)));
  process.exitCode = copies.every(([, copy]) => copy === 1) ? 0 : 1;
}
