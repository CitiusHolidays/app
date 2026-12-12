import { face, Icon, PlaneSeal, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

/**
 * The way into a trip, drawn as a pass (board pick 14, as Direction A draws it): raised paper
 * with a lanyard notch cut from its top edge, the round plane seal, the title in the serif, its
 * kind in mono capitals, the small print, and the action as a pill. In the dark the paper is the
 * dark card, so it reads as the same pass at night. `waiting` is an invite link that arrived
 * before sign-in and has not been opened yet: its action is filled, as it is the one to take.
 */
export type PassKind = 'entry' | 'waiting';

/**
 * The pass's paper: the raised card at the hero radius with the lanyard notch cut from its top
 * edge (it shows the ground behind it). Shared by the Journeys pass and the invite's trip pass, so
 * both read as the same object.
 */
export function PassPaper({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.pass, { backgroundColor: theme.color.card, borderRadius: theme.radius.hero, boxShadow: theme.elevation.raised }]}>
      <View style={[styles.notch, { backgroundColor: theme.color.ground }]} />
      <View style={styles.body}>{children}</View>
    </View>
  );
}

/** The pass's facts: mono words in outlined chips, in its blue ink. */
export function PassChips({ labels }: { labels: readonly string[] }) {
  const theme = useAppTheme();
  return (
    <View style={styles.chips}>
      {labels.map((label) => (
        <View key={label} style={[styles.chip, { borderColor: theme.color.border, borderRadius: theme.radius.chip }]}>
          <Text tone="accent" variant="mono">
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
  return <View style={[styles.rule, { borderColor: theme.color.border }]} />;
}

function PaperPass({ kind }: { kind: PassKind }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const waiting = kind === 'waiting';
  return (
    <PassPaper>
      <View style={styles.head}>
        <View style={styles.lines}>
          <Text variant="title">{t(waiting ? 'pass.waitingTitle' : 'pass.entryTitle')}</Text>
          <Text tone="muted" variant="mono">
            {[t('pass.kicker'), waiting ? t('pass.ready') : t('pass.link')].join(' · ')}
          </Text>
        </View>
        <PlaneSeal />
      </View>
      <Text tone="muted" variant="secondary">
        {t(waiting ? 'pass.waitingMeta' : 'pass.entryMeta')}
      </Text>
      {/* A pill on one line; a rounded rectangle when large text wraps the words (a full-round
          blob would cut them). */}
      <View
        style={[
          styles.action,
          waiting ? { backgroundColor: theme.color.primary } : { backgroundColor: theme.color.surface, borderColor: theme.color.border, borderWidth: 1 },
          { borderRadius: Math.min(theme.radius.chip, theme.minTarget / 2), minHeight: theme.minTarget },
        ]}
      >
        {waiting ? null : <Icon color={theme.color.ink} ios="link" md="link" scaleWithText size={17} />}
        <Text style={[styles.actionLabel, face(theme, 'semibold')]} tone={waiting ? 'onPrimary' : undefined} variant="secondary">
          {t(waiting ? 'pass.waitingAction' : 'journeys.haveLink')}
        </Text>
      </View>
    </PassPaper>
  );
}

export function InvitePass({ kind, onPress }: { kind: PassKind; onPress: () => void }) {
  const { t } = useI18n();
  return (
    <PressableScale
      accessibilityHint={t(kind === 'waiting' ? 'pass.waitingMeta' : 'pass.entryMeta')}
      accessibilityLabel={t(kind === 'waiting' ? 'pass.waitingAction' : 'journeys.haveLink')}
      accessibilityRole="button"
      onPress={onPress}
    >
      <PaperPass kind={kind} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  action: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: space.sm, justifyContent: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm },
  actionLabel: { flexShrink: 1, textAlign: 'center' },
  body: { gap: space.md, padding: space.lg + 4 },
  chip: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  head: { alignItems: 'flex-start', flexDirection: 'row', gap: space.md, justifyContent: 'space-between' },
  lines: { flexShrink: 1, gap: space.sm },
  notch: { alignSelf: 'center', borderBottomLeftRadius: 8, borderBottomRightRadius: 8, height: 10, position: 'absolute', top: 0, width: 46, zIndex: 1 },
  pass: {},
  rule: { borderStyle: 'dotted', borderTopWidth: 1.5 },
});
