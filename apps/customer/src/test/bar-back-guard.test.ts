/**
 * The compact bar takes a page's title and leaves room for a way back it does not have: that is the
 * page's `PinnedBack`. A page without one has no Back once it has scrolled. This reads the source, so a new page is held to it too.
 */
const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (path: string, options: { withFileTypes: true }) => { isDirectory: () => boolean; name: string }[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');
// Jest runs from the app's folder.
const SRC = `${process.cwd()}/src`;
/** The bar's own file. */
const OWN = `${SRC}/components/trip/compact-bar.tsx`;

/**
 * Every page that uses the small bar, and the test that finds its one Back wherever it is scrolled to.
 * A new one is added here with a test of its own (`stepThrough` in `one-back.ts`).
 */
const CHECKED: Record<string, string> = {
  'app/trip/[id]/about.tsx': 'features/destination/about-back.test.tsx',
  'app/trip/[id]/checklist.tsx': 'features/checklist/checklist-back.test.tsx',
  'app/trip/[id]/index.tsx': 'components/trip/trip-back.test.tsx',
  'features/feedback/form.tsx': 'features/feedback/feedback-back.test.tsx',
};

/** Takes something from the bar's file, by whatever name it is then drawn. */
const usesBar = (source: string) => /from ['"][^'"]*\/compact-bar['"]/.test(source);
const gap = (source: string) => usesBar(source) && !/<PinnedBack\b/.test(source);
const read = (path: string) => readFileSync(`${SRC}/${path}`, 'utf8');

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && path !== OWN ? [path.slice(SRC.length + 1)] : [];
  });
const pages = sources(SRC).filter((path) => usesBar(read(path)));

it('knows every page that uses the small bar', () => {
  expect(pages.sort()).toEqual(Object.keys(CHECKED).sort());
});

it.each(Object.entries(CHECKED))('has a Back beside or in the bar of %s, and a test that finds it', (page, test) => {
  expect(gap(read(page))).toBe(false);
  const check = read(test);
  expect(check).toContain(`@/${page.replace(/\.tsx$/, '')}'`.replace('@/features/feedback/form', '@/app/trip/[id]/feedback'));
  expect(check).toContain('stepThrough(');
  expect(check).toContain('it.each(PHONES)');
});

it('knows a page with a gap, whatever it calls the bar', () => {
  const bar = (name: string) => `import { ${name} } from '@/components/trip/compact-bar';`;
  expect(gap(`${bar('CompactBar')} <CompactBar title={title} />`)).toBe(true);
  expect(gap(`${bar('CompactBar as Bar')} <Bar title={title} />`)).toBe(true);
  expect(gap(`${bar('CompactBar, PinnedBack')} <PinnedBack paper /><CompactBar title={title} />`)).toBe(false);
});
