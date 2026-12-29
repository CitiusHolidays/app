import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { type AndroidConfig, XML } from 'expo/config-plugins';

import { applyTextWidth } from '../plugin/with-android-text-width';

type ResourceXML = AndroidConfig.Resources.ResourceXML;

const read = (path: string) => readFileSync(join(__dirname, '..', '..', '..', path), 'utf8');

/** The part of the `styles.xml` that `expo prebuild` writes for both apps. */
const PREBUILD_STYLES = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="colorPrimary">@color/colorPrimary</item>
  </style>
</resources>`;

describe('with-android-text-width', () => {
  it("draws the app's text at the width it was measured by, once", async () => {
    const once = applyTextWidth((await XML.parseXMLAsync(PREBUILD_STYLES)) as ResourceXML);
    const xml = XML.format(once);
    expect(xml).toMatch(/<style name="AppTheme"[^>]*>[^]*?<item name="android:textViewStyle">@style\/Citius\.Text<\/item>[^]*?<\/style>/);
    expect(xml).toMatch(/<style name="Citius\.Text"[^>]*>\s*<item name="android:useBoundsForWidth"[^>]*>false<\/item>/);
    expect(XML.format(applyTextWidth(once))).toBe(xml);
  });

  it.each(['connect', 'customer'])('is in the %s app’s plugins', (app) => {
    expect(JSON.parse(read(`apps/${app}/app.json`)).expo.plugins).toContain('../../packages/ui/plugin/with-android-text-width.js');
  });

  // React Native 0.88.2 has the same cure in its text view. When this fails, that or a later version is in: drop the plugin.
  it('is still needed: React Native leaves the rule on in its text view', () => {
    const view = join(dirname(require.resolve('react-native/package.json')), 'ReactAndroid/src/main/java/com/facebook/react/views/text/ReactTextView.java');
    expect(readFileSync(view, 'utf8')).not.toMatch(/setUseBoundsForWidth/);
  });
});
