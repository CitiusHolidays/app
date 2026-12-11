import { Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

/**
 * The way into a trip, drawn as a pass (board pick 14): a paper card with a lanyard slot, the
 * Citius mark, a round seal, the title in the serif, mono facts in outlined chips, a dotted rule
 * and a pill, in Citius blue ink on the card fill with a hairline. In the dark the paper is the
 * dark card and the ink the light Citius blue, so it reads as the same pass at night. `waiting` is
 * an invite link that arrived before sign-in and has not been opened yet.
 */
export type PassKind = 'entry' | 'waiting';

function Seal() {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.seal, { borderColor: theme.color.accent }]}>
      <View style={[styles.sealInner, { borderColor: theme.color.accent }]}>
        <Icon color={theme.color.accent} ios="airplane" md="flight" size={18} />
      </View>
    </View>
  );
}

/**
 * The pass's paper: the card fill with a hairline at the hero radius, and the lanyard slot cut
 * through its top (it shows the ground behind it). Shared by the Journeys pass and the invite's
 * trip pass, so both read as the same object.
 */
export function PassPaper({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  const edge = theme.color.border;
  return (
    <View style={[styles.pass, { backgroundColor: theme.color.card, borderColor: edge, borderRadius: theme.radius.hero }]}>
      <View style={styles.body}>
        <View style={[styles.slot, { backgroundColor: theme.color.ground, borderColor: edge }]} />
        {children}
      </View>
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
  return (
    <PassPaper>
      <View style={styles.head}>
        <View style={[styles.mark, { backgroundColor: theme.color.accentSoft }]}>
          <Icon color={theme.color.accent} ios="suitcase.rolling" md="luggage" size={18} />
        </View>
        <Seal />
      </View>
      <View style={styles.lines}>
        <Text tone="accent" variant="mono">
          {t('pass.kicker')}
        </Text>
        <Text variant="title">{t(kind === 'waiting' ? 'pass.waitingTitle' : 'pass.entryTitle')}</Text>
        <PassChips labels={[t('pass.link'), kind === 'waiting' ? t('pass.ready') : t('pass.seal')]} />
      </View>
      <PassRule />
      <Text tone="muted" variant="secondary">
        {t(kind === 'waiting' ? 'pass.waitingMeta' : 'pass.entryMeta')}
      </Text>
      {/* A pill on one line; a rounded rectangle when large text wraps the words (a full-round
          blob would cut them). */}
      <View style={[styles.action, { backgroundColor: theme.color.primary, borderRadius: Math.min(theme.radius.chip, theme.minTarget / 2), minHeight: theme.minTarget }]}>
        <Text style={styles.actionLabel} tone="onPrimary" variant="bodyStrong">
          {t(kind === 'waiting' ? 'pass.waitingAction' : 'journeys.haveLink')}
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
  action: { alignItems: 'center', justifyContent: 'center', marginTop: space.xs, paddingHorizontal: space.xl, paddingVertical: space.sm },
  actionLabel: { textAlign: 'center' },
  body: { gap: space.lg, padding: space.xl },
  chip: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  head: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
  lines: { gap: space.md },
  mark: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  pass: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  rule: { borderStyle: 'dotted', borderTopWidth: 1.5 },
  seal: { alignItems: 'center', borderRadius: 34, borderWidth: 1, height: 68, justifyContent: 'center', width: 68 },
  sealInner: { alignItems: 'center', borderRadius: 26, borderStyle: 'dashed', borderWidth: 1, height: 52, justifyContent: 'center', width: 52 },
  slot: { alignSelf: 'center', borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, height: 14, marginTop: -space.sm, width: 64 },
});
