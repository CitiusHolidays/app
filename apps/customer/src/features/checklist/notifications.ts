import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { type Planned, PLANNED_PREFIX, plannedChanges, type Shown, shownToClear } from './reminders';

/**
 * The phone's own notifications, for reminders it plans and shows by itself. Nothing here talks to a server
 * and no push token is ever asked for.
 */

/** Android's channel: the name the traveller sees in the phone's settings. */
const CHANNEL = 'checklist';

export type Permission = 'granted' | 'refused' | 'unasked';

function permissionOf({ canAskAgain, granted, status }: Notifications.NotificationPermissionsStatus): Permission {
  if (granted) return 'granted';
  return canAskAgain && status === 'undetermined' ? 'unasked' : 'refused';
}

/** Whether the phone lets Citius show notifications. Looking never asks. */
export async function readPermission(): Promise<Permission> {
  return permissionOf(await Notifications.getPermissionsAsync());
}

/** Asks, where the phone still allows the question; otherwise the answer already given. */
export async function askPermission(channelName: string): Promise<Permission> {
  // Android 13 only shows its question once the app has a channel.
  await prepareChannel(channelName);
  const now = await Notifications.getPermissionsAsync();
  if (now.granted || !now.canAskAgain) return permissionOf(now);
  return permissionOf(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } }));
}

async function prepareChannel(name: string) {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL, { importance: AndroidImportance.DEFAULT, name });
}

/** Shows a reminder that comes while the app is open too, quietly. */
export function showWhileOpen() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
}

const rowsOf = (data: Record<string, unknown> | undefined) => (Array.isArray(data?.rows) ? data.rows.map(String) : []);

async function held(): Promise<Planned[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all
    .filter(({ identifier }) => identifier.startsWith(PLANNED_PREFIX))
    .map(({ content, identifier }) => ({
      at: Number(content.data?.at),
      body: content.body ?? '',
      id: identifier,
      rows: rowsOf(content.data),
      title: content.title ?? '',
      tripId: String(content.data?.tripId ?? ''),
    }));
}

async function shown(): Promise<Shown[]> {
  const all = await Notifications.getPresentedNotificationsAsync();
  return all
    .filter(({ request }) => request.identifier.startsWith(PLANNED_PREFIX))
    .map(({ request: { content, identifier } }) => ({ id: identifier, rows: rowsOf(content.data), tripId: String(content.data?.tripId ?? '') }));
}

/** Takes off the phone's list the reminders it already showed that nobody needs any more (`shownToClear`). */
export async function clearShown(open: ReadonlyMap<string, ReadonlySet<string> | null>) {
  await Promise.all(shownToClear(await shown(), open).map((id) => Notifications.dismissNotificationAsync(id)));
}

/**
 * Makes the phone hold exactly these reminders still to come; a wiped phone wants none, so it holds none. Permission taken
 * back changes nothing here: the phone shows none of them meanwhile, and they are there if it is given again.
 */
export async function holdReminders(wanted: readonly Planned[], channelName: string) {
  const { add, remove } = plannedChanges(await held(), wanted);
  // All of these are gone before any is put back: a changed one keeps its id.
  await Promise.all(remove.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  if (!add.length) return;
  await prepareChannel(channelName);
  await Promise.all(
    add.map(({ at, body, id, rows, title, tripId }) =>
      Notifications.scheduleNotificationAsync({
        content: { body, data: { at, rows, tripId }, sound: 'default', title },
        identifier: id,
        trigger: { channelId: CHANNEL, date: at, type: Notifications.SchedulableTriggerInputTypes.DATE },
      })
    )
  );
}

/** A tapped reminder: its trip, and the rows it named. */
export type Tapped = Pick<Planned, 'rows' | 'tripId'>;

function tapped(response: Notifications.NotificationResponse | null): Tapped | null {
  const request = response?.notification.request;
  if (!request?.identifier.startsWith(PLANNED_PREFIX)) return null;
  const tripId = request.content.data?.tripId;
  return typeof tripId === 'string' && tripId ? { rows: rowsOf(request.content.data), tripId } : null;
}

/** Tells which reminder was tapped, once for each tap, also the tap that started the app. */
export function onReminderOpened(open: (reminder: Tapped) => void) {
  const take = (response: Notifications.NotificationResponse | null) => {
    const reminder = tapped(response);
    if (!reminder) return;
    Notifications.clearLastNotificationResponse();
    open(reminder);
  };
  if (Platform.OS === 'web') return () => undefined;
  take(Notifications.getLastNotificationResponse());
  const subscription = Notifications.addNotificationResponseReceivedListener(take);
  return () => subscription.remove();
}
