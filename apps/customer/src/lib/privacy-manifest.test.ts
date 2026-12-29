import appJson from '../../app.json';

const manifest = appJson.expo.ios.privacyManifests;

describe('iOS privacy manifest', () => {
  it('declares only what the app sends to Citius, for app functionality, with no tracking', () => {
    expect(manifest.NSPrivacyTracking).toBe(false);
    expect(manifest.NSPrivacyCollectedDataTypes.map((entry) => entry.NSPrivacyCollectedDataType).sort()).toEqual([
      'NSPrivacyCollectedDataTypeEmailAddress',
      'NSPrivacyCollectedDataTypeName',
      // Trip feedback: the words, and the photos chosen for it.
      'NSPrivacyCollectedDataTypeOtherUserContent',
      'NSPrivacyCollectedDataTypePhotosorVideos',
      'NSPrivacyCollectedDataTypeUserID',
    ]);
    for (const entry of manifest.NSPrivacyCollectedDataTypes) {
      expect(entry.NSPrivacyCollectedDataTypeTracking).toBe(false);
      expect(entry.NSPrivacyCollectedDataTypePurposes).toEqual(['NSPrivacyCollectedDataTypePurposeAppFunctionality']);
    }
  });

  // The map's own code can ask for a location, so Apple wants the words; the app never asks, and Android is not even allowed to.
  it('asks nobody where they are', () => {
    const { permissions, ...android } = { permissions: [] as string[], ...appJson.expo.android };
    expect(android.blockedPermissions).toEqual(['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION']);
    expect(permissions).toEqual([]);
    expect(manifest.NSPrivacyCollectedDataTypes.map((entry) => entry.NSPrivacyCollectedDataType).filter((type) => /Location/.test(type))).toEqual([]);
  });

  it('uses the scheme the website hands links to', () => {
    expect(appJson.expo.scheme).toBe('citius');
  });
});
