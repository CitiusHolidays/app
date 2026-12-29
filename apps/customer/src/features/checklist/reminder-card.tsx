import { CSS_EASE_OUT, face, Icon, motion, PressableScale, REST_OF_ROW, space, Surface, Text, useAppTheme, useLargeText, useReducedMotion } from '@citius/ui';
import type { ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useI18n } from '@/i18n/i18n';
import { logEvent } from '@/lib/safe-log';

import type { ChecklistPerson } from './model';
import type { Reminder } from './reminders';
import { useReminders } from './use-reminders';
import { WholeText } from './whole-text';
import { nextReminderText } from './words';

/** The switch's track and its thumb, which grows as it comes on. */
const TRACK = { height: 32, width: 52 } as const;
const THUMB = { inset: 7, on: 1.33, size: 18, travel: 20 } as const;

function Switch({ on }: { on: boolean }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const colour = { transitionDuration: motion.stateChange, transitionTimingFunction: CSS_EASE_OUT } as const;
  return (
    <Animated.View
      style={[
        styles.track,
        { backgroundColor: on ? theme.color.action : theme.color.raised, borderColor: on ? theme.color.action : theme.color.quiet, transitionProperty: ['backgroundColor', 'borderColor'], ...colour },
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          {
            backgroundColor: on ? theme.color.onAction : theme.color.quiet,
            transform: [{ translateX: on ? THUMB.travel : 0 }, { scale: on ? THUMB.on : 1 }],
            transitionProperty: reduced ? ['backgroundColor'] : ['backgroundColor', 'transform'],
            ...colour,
          },
        ]}
      />
    </Animated.View>
  );
}

function CardBody({ children, off, text, title }: { children: ReactNode; off?: boolean; text: string; title: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <Surface style={[styles.card, large ? styles.cardLarge : null]}>
      <Icon color={theme.color.link} ios={off ? 'bell.slash' : 'bell'} md={off ? 'notifications_off' : 'notifications'} size={26} />
      <View style={large ? null : styles.words}>
        <WholeText variant="bodyStrong">{title}</WholeText>
        <WholeText tone="quiet" variant="secondary">
          {text}
        </WholeText>
      </View>
      {children}
    </Surface>
  );
}

/** Reminders for this trip, on this phone: off until the traveller turns them on, and the way to Settings when the phone refuses them. */
export function ReminderCard({ people, reminders, today, tripId }: { people: readonly ChecklistPerson[]; reminders: readonly Reminder[]; today: number; tripId: string }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { t } = i18n;
  const { state, turnOff, turnOn } = useReminders(tripId);
  // Nothing to be reminded of, and never asked for: no offer.
  if (state === 'off' && !reminders.length) return null;
  if (state === 'blocked') {
    return (
      <CardBody off text={t('checklist.remindBlockedBody')} title={t('checklist.remindBlocked')}>
        <PressableScale
          accessibilityLabel={t('checklist.openSettings')}
          accessibilityRole="button"
          onPress={() => void Linking.openSettings().catch((error: unknown) => logEvent('link.open-failed', error))}
          style={[styles.settings, { backgroundColor: theme.color.action, borderRadius: theme.radius.pill, minHeight: theme.minTarget }]}
        >
          <Text style={face(theme, 'semibold')} tone="onAction" variant="secondary">
            {t('checklist.settings')}
          </Text>
        </PressableScale>
      </CardBody>
    );
  }
  const on = state === 'on';
  const title = t(on ? 'checklist.remindOn' : 'checklist.remind');
  const text = on ? nextReminderText(i18n, reminders[0], people, today) : t('checklist.remindBody');
  return (
    <PressableScale accessibilityHint={text} accessibilityLabel={t('checklist.remind')} accessibilityRole="switch" accessibilityState={{ checked: on }} onPress={on ? turnOff : turnOn}>
      <CardBody text={text} title={title}>
        <Switch on={on} />
      </CardBody>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', columnGap: 14, flexDirection: 'row', minHeight: 72, paddingVertical: 14 },
  cardLarge: { alignItems: 'flex-start', flexDirection: 'column', rowGap: space.md },
  settings: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  thumb: { borderRadius: THUMB.size / 2, height: THUMB.size, left: THUMB.inset - 2, position: 'absolute', top: THUMB.inset - 2, width: THUMB.size },
  track: { borderRadius: TRACK.height / 2, borderWidth: 2, height: TRACK.height, width: TRACK.width },
  words: { ...REST_OF_ROW, gap: 1 },
});
