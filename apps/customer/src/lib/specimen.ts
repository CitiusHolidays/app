/**
 * The design-system specimen (`/dev/specimen`): on in dev builds, and in a release build made with
 * EXPO_PUBLIC_SPECIMEN=1 so the owner can review it on a device. Off in every other release build.
 */
export const SPECIMEN = __DEV__ || process.env.EXPO_PUBLIC_SPECIMEN === '1';
