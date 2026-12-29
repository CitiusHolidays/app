import { useNow } from '@citius/core/clock';
import { SERVER_STALL_MS } from '@citius/data';
import { Icon, NOTICE_IN, NOTICE_OUT, NoticeRoom, space, Text, TEXT_SWAP_IN, TEXT_SWAP_OUT, useAppTheme, useReducedMotion, useShowAfter } from '@citius/ui';
import { type ReactNode, useState } from 'react';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { useI18n } from '@/i18n/i18n';

/**
 * The line itself: "Offline" in the warning colour and/or when the saved copy is from. It swaps in
 * with a 4 pt rise; under reduced motion it only fades (200 ms in, 150 out) while the room under
 * it snaps (F6).
 */
function FreshnessLine({ line, offline, variant = 'label' }: { line: string; offline: boolean; variant?: 'label' | 'secondary' }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View
      accessible
      accessibilityLabel={line}
      entering={reduced ? NOTICE_IN : TEXT_SWAP_IN}
      exiting={reduced ? NOTICE_OUT : TEXT_SWAP_OUT}
      style={{ alignItems: 'center', flexDirection: 'row', gap: space.sm }}>
      <Icon color={offline ? theme.color.now : theme.color.quiet} ios={offline ? 'wifi.slash' : 'checkmark.icloud'} md={offline ? 'wifi_off' : 'cloud_done'} scaleWithText size={variant === 'label' ? 14 : 18} />
      <Text style={{ flex: 1 }} tone={offline ? 'now' : 'quiet'} variant={variant}>
        {line}
      </Text>
    </Animated.View>
  );
}

/**
 * Online, a saved copy is only a stand-in for the live answer, which can take a few seconds on a
 * slow link (a cold start opens from the saved copy): a screen that opens on it online says when it
 * was saved only once the server counts as not answering (SERVER_STALL_MS, as the session does), so
 * it does not show the line and then close it up a moment later (N13).
 */
export const SAVED_LINE_AFTER_MS = SERVER_STALL_MS;

/** Whether there is something to say about how fresh the screen is, by the rules `Freshness` explains. */
function useFreshnessShown(offline: boolean, savedAt: number | null) {
  const saved = savedAt !== null;
  const late = useShowAfter(!offline && saved, SAVED_LINE_AFTER_MS);
  // The saved time has been on screen for this copy (adjusted in render, like useShowAfter).
  const [told, setTold] = useState(false);
  const shown = offline || (saved && (late || told));
  if (shown && saved && !told) setTold(true);
  if (!saved && told) setTold(false);
  return shown;
}

/**
 * "Updated 07:12" ("Updated 7 Dec, 07:12" from an earlier day), with an offline note when the phone
 * cannot reach Citius. Online, the saved time shows only when the live answer is late
 * (SAVED_LINE_AFTER_MS, 8 s). Once the line is up it stays while the copy on screen is still the
 * saved one: finding signal again drops "Offline" and keeps "Updated …" until the live answer
 * replaces the copy (`savedAt` null), so the line never closes and comes back. The line sits in a `NoticeRoom` (F6): when it arrives or goes (the phone
 * losing or finding signal with nothing saved to show), the blocks under it slide to make room
 * (200 ms in, 150 out) instead of jumping in one frame. `gap` is the space the screen keeps between
 * its blocks and `edge` the side of the line it falls on, so an empty line takes no room.
 */
export function Freshness({ edge, gap, offline, savedAt }: { edge?: 'top' | 'bottom'; gap?: number; offline: boolean; savedAt: number | null }) {
  const { moment, t } = useI18n();
  const now = useNow();
  const shown = useFreshnessShown(offline, savedAt);
  const line = [offline ? t('common.offline') : '', savedAt ? t('common.updatedAt', { time: moment(savedAt, now) }) : ''].filter(Boolean).join(' ');
  // Going offline, or saved data arriving, swaps the line in place (a 4pt rise over 150ms) as the
  // old one leaves. Opening a screen shows the line as it is: only a real change moves it.
  return (
    <NoticeRoom edge={edge} gap={gap} shown={shown}>
      <LayoutAnimationConfig skipEntering>
        {shown ? <FreshnessLine key={offline ? 'offline' : 'saved'} line={line} offline={offline} /> : null}
      </LayoutAnimationConfig>
    </NoticeRoom>
  );
}

/**
 * The same news in the line under Journeys' title, where the date stands otherwise (`children`):
 * "Offline. Saved today at 07:12". It takes the date's own place, so nothing under it moves.
 */
export function TitleFreshness({ children, offline, savedAt }: { children: ReactNode; offline: boolean; savedAt: number | null }) {
  const { moment, t, time } = useI18n();
  const now = useNow();
  if (!useFreshnessShown(offline, savedAt)) return children;
  const today = savedAt !== null && new Date(savedAt).toDateString() === new Date(now).toDateString();
  const line = savedAt === null ? t('journeys.offline') : !offline ? t('common.updatedAt', { time: moment(savedAt, now) }) : today ? t('journeys.offlineToday', { time: time(savedAt) }) : t('journeys.offlineSaved', { time: moment(savedAt, now) });
  return (
    <LayoutAnimationConfig skipEntering>
      <FreshnessLine key={offline ? 'offline' : 'saved'} line={line} offline={offline} variant="secondary" />
    </LayoutAnimationConfig>
  );
}
