import { RULES } from './rules';

const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => string }>('node:fs');
const { createHash } = jest.requireActual<{ createHash: (kind: string) => { digest: (as: 'hex') => string; update: (text: string) => { digest: (as: 'hex') => string; update: (text: string) => { digest: (as: 'hex') => string } } } }>('node:crypto');
const read = (name: string) => readFileSync(`${process.cwd()}/src/features/map/${name}`);

it('names the rules that place a stop: when this fails, they changed, and the new name goes into rules.ts', () => {
  expect(RULES).toBe(createHash('md5').update(read('place.ts')).update(read('words.ts')).digest('hex').slice(0, 8));
});
