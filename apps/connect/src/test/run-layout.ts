/** The process that lays screens out (`layout.mjs`), run so that it and the test can never wait on each other. */

const { execFileSync } = jest.requireActual<{ execFileSync: (file: string, args: string[], options: object) => string }>('node:child_process');
const { mkdtempSync, rmSync, writeFileSync } = jest.requireActual<{ mkdtempSync: (prefix: string) => string; rmSync: (path: string, options: object) => void; writeFileSync: (path: string, text: string) => void }>('node:fs');
const { tmpdir } = jest.requireActual<{ tmpdir: () => string }>('node:os');

/**
 * What `layout.mjs` prints for `input`. The input goes in a file, never through a pipe both sides hold, and a
 * process that has not finished after `limit` milliseconds is stopped, with an error that says so.
 */
export function runLayout<T>(input: object, { limit = 60_000, script = `${process.cwd()}/src/test/layout.mjs` } = {}): T {
  const folder = mkdtempSync(`${tmpdir()}/citius-layout-`);
  const file = `${folder}/input.json`;
  try {
    writeFileSync(file, JSON.stringify(input));
    return JSON.parse(execFileSync(process.execPath, [script, file], { encoding: 'utf8', killSignal: 'SIGKILL', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'pipe'], timeout: limit })) as T;
  } catch (error) {
    if ((error as { code?: string }).code !== 'ETIMEDOUT') throw error;
    throw new Error(`${script} did not finish in ${limit / 1000} s and was stopped`, { cause: error });
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
}
