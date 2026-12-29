/**
 * On Android a map destroyed while it is delivering a call to its own listeners crashes the app (maplibre-native issue
 * 4710, SIGSEGV in Map::Impl::onUpdate). React Native can drop the map's view inside such a call, so
 * patches/@maplibre%2Fmaplibre-react-native@<version>.patch has the library destroy it in a later message of the main
 * thread. Bun leaves out a patch for another version with only a warning. On an upgrade, make the patch again, or drop it
 * once the library, or MapLibre itself, no longer destroys a map there.
 */
const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
// Jest runs from the app's folder.
const ANDROID = `${process.cwd()}/../../node_modules/@maplibre/maplibre-react-native/android/src/main/java/org/maplibre/reactnative`;
const view = readFileSync(`${ANDROID}/components/mapview/MLRNMapView.kt`, 'utf8');

/** What stands between the brace after `start` and the one that closes it. */
function block(source: string, start: string) {
  const from = source.indexOf('{', source.indexOf(start));
  let depth = 0;
  for (let at = from; at < source.length; at += 1) {
    if (source[at] === '{') depth += 1;
    if (source[at] === '}') depth -= 1;
    if (depth === 0) return source.slice(from + 1, at);
  }
  throw new Error(`no end to ${start}`);
}

describe('the installed map library, on Android', () => {
  const dispose = block(view, 'fun dispose()');

  it('destroys a map only in a later message of the main thread, and once', () => {
    const later = block(dispose, 'handler.post');
    expect(later).toContain('onDestroy()');
    const now = dispose.replace(later, '');
    expect(now).not.toMatch(/\bon(Pause|Stop|Destroy)\(\)/);
    expect(now).toMatch(/if \(disposing \|\| destroyed\) \{\s*return\s*\}\s*disposing = true/);
    expect(view).toContain('handler = Handler(Looper.getMainLooper())');
  });

  it('has no other way to destroy one', () => {
    // Its own override, and the one call above.
    expect(view.match(/\bonDestroy\(\)/g)).toHaveLength(3);
    const manager = readFileSync(`${ANDROID}/components/mapview/MLRNMapViewManager.kt`, 'utf8');
    expect(manager).not.toContain('onDestroy()');
  });

  it('says nothing more to a page that has let go of it', () => {
    expect(block(view, 'private fun handleMapChangedEvent')).toMatch(/^[^{}]*if \(disposing\) \{\s*return\s*\}/);
  });
});
