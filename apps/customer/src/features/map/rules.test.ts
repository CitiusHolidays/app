import { RULES } from './rules';

const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => string }>('node:fs');
const { createHash } = jest.requireActual<{ createHash: (kind: string) => { digest: (as: 'hex') => string; update: (text: string) => void } }>('node:crypto');

it('names the rules that place a stop: when this fails, they changed, and the new name goes into rules.ts', () => {
  const hash = createHash('md5');
  for (const name of ['place', 'words', 'namesakes']) hash.update(readFileSync(`${process.cwd()}/src/features/map/${name}.ts`));
  expect(RULES).toBe(hash.digest('hex').slice(0, 8));
});
