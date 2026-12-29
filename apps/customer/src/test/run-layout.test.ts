import { runLayout } from './run-layout';

const { mkdtempSync, rmSync, writeFileSync } = jest.requireActual<{ mkdtempSync: (prefix: string) => string; rmSync: (path: string, options: object) => void; writeFileSync: (path: string, text: string) => void }>('node:fs');
const { tmpdir } = jest.requireActual<{ tmpdir: () => string }>('node:os');

let folder: string;
const script = (code: string) => {
  writeFileSync(`${folder}/script.mjs`, code);
  return `${folder}/script.mjs`;
};
beforeEach(() => {
  folder = mkdtempSync(`${tmpdir()}/citius-run-layout-`);
});
afterEach(() => rmSync(folder, { force: true, recursive: true }));

it('stops a process that never finishes, and says so', () => {
  const stuck = script('setInterval(() => undefined, 1000);');
  expect(() => runLayout({}, { limit: 300, script: stuck })).toThrow(`${stuck} did not finish in 0.3 s and was stopped`);
});

it('hands the input over in a file: a process that reads no standard input has nothing to wait for', () => {
  const echo = script("import { readFileSync } from 'node:fs';\nprocess.stdout.write(JSON.stringify([readFileSync(0, 'utf8'), JSON.parse(readFileSync(process.argv[2], 'utf8')).words.length]));");
  expect(runLayout({ words: 'x'.repeat(5_000_000) }, { script: echo })).toEqual(['', 5_000_000]);
});

it('passes on what the process says when it fails', () => {
  expect(() => runLayout({}, { script: script("throw new Error('Not a style this lays out');") })).toThrow(/Not a style this lays out/);
});
