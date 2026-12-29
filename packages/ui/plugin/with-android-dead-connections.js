/**
 * Expo config plugin: Android closes a dead network connection by itself instead of sending every
 * request out on it. What it does and why: `android/DeadConnections.kt`. iOS is untouched: its
 * requests go through URLSession, not OkHttp.
 *
 * Prebuild copies that file into the app and calls it from `MainApplication.onCreate`, right after
 * Expo's own start-up listeners. One of them (expo-app-metrics) sets React Native's client factory,
 * and the last one set wins. React Native starts later, so the piece is there before any request.
 *
 * File uploads take part through `patches/expo-file-system@*.patch`: expo-file-system builds its
 * upload client past the factory, and the patch has it start from React Native's client. The patch
 * counts only when the module is built from source (`expo.autolinking` in each app's package.json).
 *
 * Usage in app.json: `"../../packages/ui/plugin/with-android-dead-connections.js"`.
 */
const fs = require("node:fs");
const path = require("node:path");

const { withDangerousMod, withMainApplication } = require("expo/config-plugins");

const SOURCE = path.join(__dirname, "android", "DeadConnections.kt");
const PACKAGE_PATH = path.join("com", "citiusholidays", "network");
const CALL = "com.citiusholidays.network.DeadConnections.install()";
const START_UP = /^([ \t]*)ApplicationLifecycleDispatcher\.onApplicationCreate\(this\)[ \t]*$/m;

/**
 * Adds the call to a `MainApplication.kt`. Running it twice gives the same file.
 * @param {string} contents
 */
function applyDeadConnections(contents) {
  if (contents.includes(CALL)) return contents;
  if (!START_UP.test(contents)) {
    throw new Error(
      "with-android-dead-connections: MainApplication has no ApplicationLifecycleDispatcher.onApplicationCreate(this) to follow",
    );
  }
  return contents.replace(START_UP, (line, indent) => `${line}\n${indent}${CALL}`);
}

/** @param {import("expo/config-plugins").ExpoConfig} config */
function withAndroidDeadConnections(config) {
  config = withMainApplication(config, (mod) => {
    mod.modResults.contents = applyDeadConnections(mod.modResults.contents);
    return mod;
  });
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const folder = path.join(mod.modRequest.platformProjectRoot, "app", "src", "main", "java", PACKAGE_PATH);
      await fs.promises.mkdir(folder, { recursive: true });
      await fs.promises.copyFile(SOURCE, path.join(folder, path.basename(SOURCE)));
      return mod;
    },
  ]);
}

module.exports = withAndroidDeadConnections;
module.exports.applyDeadConnections = applyDeadConnections;
module.exports.CALL = CALL;
