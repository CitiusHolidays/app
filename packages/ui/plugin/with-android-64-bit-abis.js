/**
 * Expo config plugin: every Android build compiles and ships native code for the 64-bit ABIs only,
 * arm64-v8a (phones, tablets and Apple silicon emulators) and x86_64 (emulators on Linux and Intel
 * hosts, and Chromebooks).
 *
 * React Native compiles every native module once per ABI in `reactNativeArchitectures`, and the
 * `android/gradle.properties` that prebuild writes lists the 32-bit armeabi-v7a and x86 as well. The
 * React Native Gradle plugin also turns the list into the app's `abiFilters`, so it decides which
 * ABIs the APK or app bundle carries. Setting it here, rather than in the generated file, holds for
 * `expo run:android`, every EAS profile and CI alike, because each of them runs prebuild first.
 * (`expo run:android` with one device attached narrows the list further, to that device's ABI.)
 *
 * Usage in app.json: `"../../packages/ui/plugin/with-android-64-bit-abis.js"`.
 */
const { AndroidConfig, withGradleProperties } = require("expo/config-plugins");

const ARCHITECTURES_PROPERTY = "reactNativeArchitectures";
const ANDROID_ABIS = ["arm64-v8a", "x86_64"];

/**
 * Points `reactNativeArchitectures` at the 64-bit ABIs, in place if prebuild wrote the property.
 * @param {import("expo/config-plugins").AndroidConfig.Properties.PropertiesItem[]} properties
 */
function applyAndroidAbis(properties) {
  return AndroidConfig.BuildProperties.updateAndroidBuildProperty(
    properties,
    ARCHITECTURES_PROPERTY,
    ANDROID_ABIS.join(","),
  );
}

/** @param {import("expo/config-plugins").ExpoConfig} config */
function withAndroid64BitAbis(config) {
  return withGradleProperties(config, (mod) => {
    mod.modResults = applyAndroidAbis(mod.modResults);
    return mod;
  });
}

module.exports = withAndroid64BitAbis;
module.exports.applyAndroidAbis = applyAndroidAbis;
module.exports.ANDROID_ABIS = ANDROID_ABIS;
