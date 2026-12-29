import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { applyDeadConnections, CALL } from '../plugin/with-android-dead-connections';

const root = join(__dirname, '..', '..', '..');
const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8');

/** The start of the `MainApplication.kt` that `expo prebuild` writes for both apps. */
const MAIN_APPLICATION = `  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
`;

describe('with-android-dead-connections', () => {
  it("starts the piece after Expo's start-up listeners, once", () => {
    const once = applyDeadConnections(MAIN_APPLICATION);
    expect(once).toContain(`    ApplicationLifecycleDispatcher.onApplicationCreate(this)\n    ${CALL}\n  }`);
    expect(applyDeadConnections(once)).toBe(once);
  });

  it('stops the build when there is nothing to follow', () => {
    expect(() => applyDeadConnections('class MainApplication')).toThrow('with-android-dead-connections');
  });

  it('calls what the Kotlin file declares', () => {
    const source = read('packages', 'ui', 'plugin', 'android', 'DeadConnections.kt');
    const declared = [/^package (\S+)/m, /^object (\w+)/m, /^ {2}fun (install)\(\)/m].map((part) => part.exec(source)?.[1]);
    expect(`${declared.join('.')}()`).toBe(CALL);
  });

  it.each(['connect', 'customer'])('is in the %s app’s plugins, with uploads built from the patched source', (app) => {
    const { expo } = JSON.parse(read('apps', app, 'app.json'));
    expect(expo.plugins).toContain('../../packages/ui/plugin/with-android-dead-connections.js');
    const { expo: build } = JSON.parse(read('apps', app, 'package.json'));
    expect(build.autolinking.android.buildFromSource).toContain('expo-file-system');
  });

  it('finds the upload client patched in the installed expo-file-system', () => {
    const folder = dirname(require.resolve('expo-file-system/package.json'));
    const task = join(folder, 'android/src/main/java/expo/modules/filesystem/FileSystemUploadTask.kt');
    expect(existsSync(task)).toBe(true);
    expect(readFileSync(task, 'utf8')).toContain('OkHttpClientProvider.getOkHttpClient().newBuilder()');
  });
});
