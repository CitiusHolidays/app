import { Linking } from 'react-native';

import { logEvent } from './safe-log';

/**
 * Hands a mailto:, tel: or web link to the system. When the phone has no app for it, `otherwise` is
 * opened instead; with none, or none for that either, it logs and stays put.
 */
export function openUrl(url: string, otherwise?: string) {
  void Linking.openURL(url).catch((error: unknown) => {
    logEvent('link.open-failed', error);
    if (otherwise) openUrl(otherwise);
  });
}
