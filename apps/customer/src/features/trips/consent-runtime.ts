import { useWaitingRows } from '@/lib/use-waiting-rows';

import { closeOpenChoices } from './consent-choice';
import { CONSENT_PREFIX, isOpen, type SavedConsent } from './consent-row';

/**
 * Settles the consent choices this phone got no answer for, on any screen and after a restart. Mounted once, inside the
 * session.
 */
export function ConsentRuntime() {
  useWaitingRows<SavedConsent>(CONSENT_PREFIX, isOpen, closeOpenChoices, 'trip.consent-close-run-failed');
  return null;
}
