import { TurboModuleRegistry } from 'react-native';

/** Whether this build has the map inside it. Without it (an older build, Expo Go) loading the map would stop the app. */
export const MAP_BUILT = TurboModuleRegistry.get('MLRNMapViewModule') !== null;
