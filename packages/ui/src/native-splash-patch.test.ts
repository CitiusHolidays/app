import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The customer app's launch curtain holds entrances until `SplashScreen.hideAsync()` settles, which only means "the
 * splash has left the screen" because of patches/expo-splash-screen@<version>.patch. Bun skips a patch
 * whose version no longer matches the installed one with only a warning, and Jest mocks the module, so
 * without this check an Expo upgrade would drop the patch silently and entrances would start under the
 * native fade again. On an upgrade, re-create the patch with `bun patch expo-splash-screen` (or delete
 * it and the curtain's wait once Expo settles hideAsync on the fade's end itself).
 */
const ROOT = join(__dirname, '../../..');

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

const patched = (readJson(join(ROOT, 'package.json')).patchedDependencies ?? {}) as Record<string, string>;

test('every patched dependency names the version that is installed', () => {
  const entries = Object.entries(patched);
  expect(entries.length).toBeGreaterThan(0);
  for (const [key, patch] of entries) {
    const at = key.lastIndexOf('@');
    const name = key.slice(0, at);
    const version = key.slice(at + 1);
    expect(existsSync(join(ROOT, patch))).toBe(true);
    expect({ name, version: readJson(join(ROOT, 'node_modules', name, 'package.json')).version }).toEqual({ name, version });
  }
});

test('the installed expo-splash-screen waits for the native fade before hideAsync settles', () => {
  const source = readFileSync(join(ROOT, 'node_modules/expo-splash-screen/build/SplashScreen.native.js'), 'utf8');
  expect(source).toMatch(/export async function hideAsync\(\) \{[^}]*\}[^}]*await SplashModule\.hideAsync\(\)/);
});

test('the installed expo-symbols keeps the phone font size off its Android glyphs', () => {
  // patches/expo-symbols@<version>.patch: icons are sized from the text beside them (`Icon`
  // scaleWithText), so a glyph the font size scaled again would be cut off by its box.
  const source = readFileSync(join(ROOT, 'node_modules/expo-symbols/build/SymbolView.js'), 'utf8');
  expect(source).toMatch(/"aria-hidden": true,[^}]*allowFontScaling: false/);
});
