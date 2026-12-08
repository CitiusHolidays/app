import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AndroidConfig } from 'expo/config-plugins';

import { ANDROID_ABIS, applyAndroidAbis } from '../plugin/with-android-64-bit-abis';

const { parsePropertiesFile, propertiesListToString } = AndroidConfig.Properties;

/** The end of the gradle.properties `expo prebuild` writes for both apps before any plugin of ours runs. */
const PREBUILD_PROPERTIES = `android.enableMinifyInReleaseBuilds=true

# Use this property to specify which architecture you want to build.
# You can also override it from the CLI using
# ./gradlew <task> -PreactNativeArchitectures=x86_64
reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64

# Use this property to enable support to the new architecture.
newArchEnabled=true`;

const PREBUILD_ABIS = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'];
const THIRTY_TWO_BIT_ABIS = ['armeabi-v7a', 'x86'];

const apply = (text: string) => propertiesListToString(applyAndroidAbis(parsePropertiesFile(text)));
const architectures = (text: string) =>
  parsePropertiesFile(text).flatMap((item) =>
    item.type === 'property' && item.key === 'reactNativeArchitectures' ? [item.value] : [],
  );

describe('with-android-64-bit-abis', () => {
  it('lists only 64-bit ABIs React Native builds, for phones and for emulators', () => {
    expect(ANDROID_ABIS.length).toBeGreaterThan(0);
    for (const abi of ANDROID_ABIS) {
      expect(PREBUILD_ABIS).toContain(abi);
      expect(THIRTY_TWO_BIT_ABIS).not.toContain(abi);
    }
    // A phone and an emulator on an x86 host each need their own ABI.
    expect(ANDROID_ABIS).toContain('arm64-v8a');
    expect(ANDROID_ABIS).toContain('x86_64');
  });

  it("replaces prebuild's list in place and leaves the rest of the file alone", () => {
    const out = apply(PREBUILD_PROPERTIES);
    expect(architectures(out)).toEqual([ANDROID_ABIS.join(',')]);
    expect(out.replace(/^reactNativeArchitectures=.*$/m, '')).toBe(
      PREBUILD_PROPERTIES.replace(/^reactNativeArchitectures=.*$/m, ''),
    );
  });

  it('adds the list when prebuild wrote none, and gives the same file when run again', () => {
    const once = apply('newArchEnabled=true');
    expect(architectures(once)).toEqual([ANDROID_ABIS.join(',')]);
    expect(apply(once)).toBe(once);
  });

  it.each(['connect', 'customer'])('is in the %s app’s plugins', (app) => {
    const appJson = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'apps', app, 'app.json'), 'utf8'));
    expect(appJson.expo.plugins).toContain('../../packages/ui/plugin/with-android-64-bit-abis.js');
  });
});
