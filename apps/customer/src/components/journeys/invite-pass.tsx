import { Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

/**
 * The way into a trip, drawn as a pass (board pick 14): a badge-like card with a lanyard slot,
 * the Citius mark, a round seal, the title in the serif, mono facts in outlined chips, a dotted
 * rule and a pill. Two finishes for the owner to pick from: paper (A) and night (B). `waiting` is
 * an invite link that arrived before sign-in and has not been opened yet.
 */
export type PassKind = 'entry' | 'waiting';

function Seal({ onDark }: { onDark: boolean }) {
  const theme = useAppTheme();
  const ink = onDark ? theme.color.onDarkMuted : theme.color.accent;
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.seal, { borderColor: ink }]}>
      <View style={[styles.sealInner, { borderColor: ink }]}>
        <Icon color={ink} ios="airplane" md="flight" size={18} />
      </View>
    </View>
  );
}

function PassBody({ kind, onDark }: { kind: PassKind; onDark: boolean }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const ink = onDark ? ('onDark' as const) : ('ink' as const);
  const soft = onDark ? ('onDarkMuted' as const) : ('accent' as const);
  const edge = onDark ? theme.color.glassEdge : theme.color.border;
  return (
    <View style={styles.body}>
      <View style={[styles.slot, { backgroundColor: onDark ? theme.color.darkRaised : theme.color.inset, borderColor: edge }]} />
      <View style={styles.head}>
        <View style={[styles.mark, { backgroundColor: onDark ? theme.color.darkRaised : theme.color.accentSoft }]}>
          <Icon color={onDark ? theme.color.onDark : theme.color.accent} ios="suitcase.rolling" md="luggage" size={18} />
        </View>
        <Seal onDark={onDark} />
      </View>
      <View style={{ gap: space.md }}>
        <Text tone={soft} variant="mono">
          {t('pass.kicker')}
        </Text>
        <Text tone={ink} variant="title">
          {t(kind === 'waiting' ? 'pass.waitingTitle' : 'pass.entryTitle')}
        </Text>
        <View style={styles.chips}>
          {[t('pass.link'), kind === 'waiting' ? t('pass.ready') : t('pass.seal')].map((label) => (
            <View key={label} style={[styles.chip, { borderColor: edge, borderRadius: theme.radius.chip }]}>
              <Text tone={soft} variant="mono">
                {label}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View style={[styles.rule, { borderColor: edge }]} />
      <Text tone={onDark ? 'onDarkMuted' : 'muted'} variant="secondary">
        {t(kind === 'waiting' ? 'pass.waitingMeta' : 'pass.entryMeta')}
      </Text>
      <View style={[styles.action, { backgroundColor: onDark ? theme.color.onDark : theme.color.primary, borderRadius: theme.radius.chip, minHeight: theme.minTarget }]}>
        <Text style={{ color: onDark ? theme.color.photoBase : theme.color.onPrimary }} variant="bodyStrong">
          {t(kind === 'waiting' ? 'pass.waitingAction' : 'journeys.haveLink')}
        </Text>
      </View>
    </View>
  );
}

/** A: paper, the Citius blue ink on the card fill with a hairline (14, first shot). */
function PaperPass({ kind }: { kind: PassKind }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.pass, { backgroundColor: theme.color.card, borderColor: theme.color.border, borderRadius: theme.radius.hero }]}>
      <PassBody kind={kind} onDark={false} />
    </View>
  );
}

/** B: night, the Citius night with a low orange glow (14, the gradient shot). */
function NightPass({ kind }: { kind: PassKind }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.pass, { backgroundColor: theme.color.photoBase, borderColor: theme.color.darkEdge, borderRadius: theme.radius.hero }]}>
      <LinearGradient colors={[theme.color.posterSky, theme.color.photoBase]} end={{ x: 0.2, y: 1 }} start={{ x: 0.9, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[theme.color.posterGlowClear, theme.color.posterGlow]} end={{ x: 0.5, y: 1 }} start={{ x: 0.5, y: 0.3 }} style={StyleSheet.absoluteFill} />
      <PassBody kind={kind} onDark />
    </View>
  );
}

export function InvitePass({ finish, kind, onPress }: { finish: 'A' | 'B'; kind: PassKind; onPress: () => void }) {
  const { t } = useI18n();
  return (
    <PressableScale
      accessibilityHint={t(kind === 'waiting' ? 'pass.waitingMeta' : 'pass.entryMeta')}
      accessibilityLabel={t(kind === 'waiting' ? 'pass.waitingAction' : 'journeys.haveLink')}
      accessibilityRole="button"
      onPress={onPress}
    >
      {finish === 'B' ? <NightPass kind={kind} /> : <PaperPass kind={kind} />}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  action: { alignItems: 'center', justifyContent: 'center', marginTop: space.xs, paddingHorizontal: space.xl },
  body: { gap: space.lg, padding: space.xl },
  chip: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  head: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
  mark: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  pass: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  rule: { borderStyle: 'dotted', borderTopWidth: 1.5 },
  seal: { alignItems: 'center', borderRadius: 34, borderWidth: 1, height: 68, justifyContent: 'center', width: 68 },
  sealInner: { alignItems: 'center', borderRadius: 26, borderStyle: 'dashed', borderWidth: 1, height: 52, justifyContent: 'center', width: 52 },
  slot: { alignSelf: 'center', borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, height: 14, marginTop: -space.sm, width: 64 },
});
