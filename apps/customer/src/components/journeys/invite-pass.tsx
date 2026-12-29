import { face, PlaneGlyph, PressableScale, REST_OF_ROW, space, Text, useAppTheme, useLargeText } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import { useI18n } from '@/i18n/i18n';

import { INVITE_SHADE } from './shade';
import { TripWindow } from './trip-window';
import { FIRST_LIGHT } from './window-art';

/** entry: paste a link. waiting: an invite link that arrived before sign-in and has not been opened yet. */
export type PassKind = 'entry' | 'waiting';

/**
 * The pass's paper: a raised card with the lanyard notch cut
 * from its top edge (it shows the ground behind it). Shared by the Journeys pass and the invite's trip pass, so
 * both read as the same object.
 */
export function PassPaper({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.pass, { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest }]}>
      <View style={[styles.notch, { backgroundColor: theme.color.paper }]} />
      <View style={styles.body}>{children}</View>
    </View>
  );
}

/** The pass's facts: small words in outlined chips, in the link blue. */
export function PassChips({ labels }: { labels: readonly string[] }) {
  const theme = useAppTheme();
  // At a large text size a fact wraps inside the pass, in a block instead of a pill.
  const large = useLargeText();
  return (
    <View style={styles.chips}>
      {labels.map((label) => (
        <View key={label} style={[styles.chip, { borderColor: theme.color.line, borderRadius: large ? theme.radius.inner : theme.radius.pill }]}>
          <Text tone="link" variant="meta">
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The dotted rule across the pass, above its small print. */
export function PassRule() {
  const theme = useAppTheme();
  return <View style={[styles.rule, { borderColor: theme.color.line }]} />;
}

/**
 * The way into a trip on Journeys, a raised card whose whole face is the button. `entry` asks for a
 * link, with Citius's plane beside it. `waiting` is an invite to open: its own small window with
 * first light under the shade, and its action as a pill, as it is the one to take.
 */
export function InvitePass({ kind, onPress }: { kind: PassKind; onPress: () => void }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  const waiting = kind === 'waiting';
  return (
    <PressableScale
      accessibilityHint={t(waiting ? 'pass.waitingMeta' : 'pass.entryMeta')}
      accessibilityLabel={t(waiting ? 'pass.waitingAction' : 'journeys.haveLink')}
      accessibilityRole="button"
      onPress={onPress}
    >
      <View
        style={[
          styles.card,
          waiting ? styles.waiting : styles.entry,
          large && styles.cardLarge,
          { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest },
        ]}
      >
        {waiting && !large ? <TripWindow size="small" skyTop={FIRST_LIGHT} style={styles.window} unit={1} up={INVITE_SHADE} /> : null}
        <View style={large ? null : styles.words}>
          <Text variant={waiting ? 'bodyStrong' : 'title'}>{t(waiting ? 'pass.waitingTitle' : 'pass.entryTitle')}</Text>
          <Text tone="quiet" variant="secondary">
            {t(waiting ? 'pass.waitingShort' : 'pass.entryMeta')}
          </Text>
        </View>
        {waiting ? (
          <View style={[styles.action, { backgroundColor: theme.color.action, borderRadius: theme.minTarget / 2, minHeight: theme.minTarget }]}>
            <Text style={face(theme, 'semibold')} tone="onAction" variant="secondary">
              {t('pass.waitingOpen')}
            </Text>
          </View>
        ) : large ? null : (
          <PlaneGlyph height={27} />
        )}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  action: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg + 4, paddingVertical: space.sm },
  // As the cards it stands with, so their words start on one line.
  body: { gap: space.md, padding: space.lg },
  card: { alignItems: 'center', flexDirection: 'row' },
  cardLarge: { alignItems: 'flex-start', flexDirection: 'column', gap: space.md, padding: space.lg + 4 },
  chip: { borderWidth: 1, maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  entry: { gap: space.md, minHeight: 96, paddingLeft: space.lg + 8, paddingRight: space.lg + 8, paddingVertical: space.md },
  notch: { alignSelf: 'center', borderBottomLeftRadius: corners.small, borderBottomRightRadius: corners.small, height: 10, position: 'absolute', top: 0, width: 46, zIndex: 1 },
  pass: {},
  rule: { borderStyle: 'dotted', borderTopWidth: 1.5 },
  waiting: { gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  window: { marginBottom: -6, marginLeft: -6, marginRight: -4, marginTop: -6 },
  words: { ...REST_OF_ROW, gap: 2 },
});
