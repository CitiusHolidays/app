/**
 * On Android a map destroyed while it is delivering a call to its own listeners crashes the app (maplibre-native issue
 * 4710, SIGSEGV in Map::Impl::onUpdate). React Native can drop the map's view inside such a call, so
 * patches/@maplibre%2Fmaplibre-react-native@<version>.patch has the library destroy it in a later message of the main
 * thread. Bun leaves out a patch for another version with only a warning. On an upgrade, make the patch again, or drop it
 * once the library, or MapLibre itself, no longer destroys a map there.
 */
const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
// Jest runs from the app's folder.
const LIBRARY = `${process.cwd()}/../../node_modules/@maplibre/maplibre-react-native`;
const ANDROID = `${LIBRARY}/android/src/main/java/org/maplibre/reactnative`;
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

/**
 * Made without a style, or given none, MapLibre's map on iOS takes its default one, which it fetches from its demo server
 * (demotiles.maplibre.org). The same patch has the library make every map on an empty file of the phone's own.
 */
describe('the installed map library, on iOS', () => {
  const map = readFileSync(`${LIBRARY}/ios/components/map-view/MLRNMapView.m`, 'utf8');

  it('never makes a map without a style', () => {
    expect(map).not.toContain('[super initWithFrame:frame]');
    expect(map).toContain('[super initWithFrame:frame styleURL:[NSURL fileURLWithPath:@"/dev/null"]]');
  });

  it('gives a map no style that is none', () => {
    expect(map.match(/self\.styleURL = /g)).toHaveLength(1);
    expect(map).toContain('if (styleURL) self.styleURL = styleURL;');
  });

  /**
   * iOS never shows what a map draws outside the window, and MapLibre rests after it: without this, a map that was drawn
   * below the screen is bare ground, or its last picture, once the page is scrolled to it.
   */
  it('draws once more as the map comes into the window', () => {
    const frame = block(map, '- (void)updateFromDisplayLink:(CADisplayLink *)displayLink {');
    expect(frame).toMatch(/BOOL inSight =[^;]*CGRectIntersectsRect\(\[self convertRect:self\.bounds toView:self\.window\], self\.window\.bounds\);/);
    // Asked for before the library looks whether there is something to draw, and only as it comes in.
    expect(frame).toMatch(/if \(inSight && !_inSight\) \[self triggerRepaint\];\s*_inSight = inSight;\s*\[super updateFromDisplayLink:displayLink\];/);
  });
});
