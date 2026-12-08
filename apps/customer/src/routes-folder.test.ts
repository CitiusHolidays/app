interface Entry {
  isDirectory: () => boolean;
  name: string;
}

const { readdirSync } = jest.requireActual<{
  readdirSync: (path: string, options: { withFileTypes: true }) => Entry[];
}>('node:fs');

// Jest runs from the app's folder.
const ROUTES = `${process.cwd()}/src/app`;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`],
  );
}

describe('routes folder', () => {
  it('holds no tests, since expo-router bundles every file in it into the app', () => {
    const tests = files(ROUTES)
      .filter((file) => /\.test\.[jt]sx?$/.test(file))
      .map((file) => file.slice(ROUTES.length + 1));
    expect(tests).toEqual([]);
    expect(files(ROUTES).length).toBeGreaterThan(0);
  });
});
