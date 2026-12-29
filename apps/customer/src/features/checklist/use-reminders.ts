import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useI18n } from '@/i18n/i18n';
import { useStoredValue } from '@/lib/app-store';
import { logEvent } from '@/lib/safe-log';

import { askPermission, type Permission, readPermission } from './notifications';
import { remindersKey } from './reminders';

/** Off, on, or wanted while the phone refuses Citius's notifications. */
export type RemindersState = 'blocked' | 'off' | 'on';

/**
 * Reminders for one trip: what the traveller chose on this phone, and whether the phone allows it. The phone's
 * question comes only from `turnOn`. Coming back from Settings reads the permission again.
 */
export function useReminders(tripId: string) {
  const { t } = useI18n();
  const [wanted, setWanted] = useStoredValue<boolean>(remindersKey(tripId), false);
  const [permission, setPermission] = useState<Permission | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    const read = () => {
      readPermission()
        .then((next) => {
          if (active) setPermission(next);
        })
        .catch((error: unknown) => logEvent('checklist.permission-failed', error));
    };
    read();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [wanted]);
  const turnOn = async () => {
    try {
      const answer = await askPermission(t('checklist.title'));
      setPermission(answer);
      // Kept when refused too: allowed later in Settings, the reminders start.
      if (answer !== 'unasked') await setWanted(true);
    } catch (error) {
      logEvent('checklist.permission-failed', error);
    }
  };
  const state: RemindersState = !wanted || permission === 'unasked' ? 'off' : permission === 'refused' ? 'blocked' : 'on';
  return { state, turnOff: () => void setWanted(false), turnOn: () => void turnOn() };
}
