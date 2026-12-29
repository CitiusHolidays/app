import { Button, Icon, SkeletonBlock, SkeletonLine, SkeletonReveal, space, Surface, Text, textScale, typeSteps, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { round } from '@/lib/round';

import { segments } from './category-colours';
import { figureScale, formatMoney, moneyParts } from './format';
import { SERVER_PAGE_SIZE } from './server-expenses';
import { categorySplit, formatAmount, type SpendEntry, totalsByCurrency } from './totals';

/** The hero card's own padding, a side. */
const CARD_PAD = space.xl - 4;
const SPLIT_BAR = { flexDirection: 'row', gap: 2, height: 8, overflow: 'hidden' } as const;

/**
 * Stands in for the total and the category split while the server list loads, line for line: the
 * big figure, the split bar, then one row of legend. It fills the same two slots of the card.
 */
function SpendSkeleton() {
  return (
    <View accessibilityLabel="Loading" accessible style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <SkeletonLine variant="figure" width="55%" />
      </View>
      <View style={{ gap: space.md }}>
        <SkeletonBlock style={{ height: SPLIT_BAR.height }} />
        <View style={{ columnGap: space.lg, flexDirection: 'row' }}>
          <SkeletonLine variant="label" width={88} />
          <SkeletonLine variant="label" width={72} />
          <SkeletonLine variant="label" width={64} />
        </View>
      </View>
    </View>
  );
}

/**
 * The amount as the hero with its currency's sign, the paise muted (Direction A). It is never cut:
 * past the text size at which the whole of it fills the card, it stops growing, and a sum too long
 * even at the normal size is drawn smaller.
 */
function Total({ fraction, whole }: { fraction: string; whole: string }) {
  const theme = useAppTheme();
  const { fontScale, width } = useWindowDimensions();
  // Until the card is laid out, what a phone this wide leaves inside it, so the sum does not change size as it lands.
  const [room, setRoom] = useState(width - 2 * (theme.frame + CARD_PAD));
  const { fontSize, letterSpacing = 0, lineHeight, maxFontSizeMultiplier } = theme.type.figure;
  const scale = figureScale({ fontSize, fraction, fractionSize: typeSteps.fraction.fontSize, room, scale: textScale(fontScale, maxFontSizeMultiplier), whole });
  return (
    <View onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: fontSize * scale, letterSpacing: letterSpacing * scale, lineHeight: lineHeight * scale }} tabular variant="figure">
        {whole}
        <Text allowFontScaling={false} style={{ color: theme.color.quiet, fontSize: typeSteps.fraction.fontSize * scale }} tabular variant="figure">
          {fraction}
        </Text>
      </Text>
    </View>
  );
}

/** A category's share as shown and spoken, in percent: never 0 for something that was spent. */
const percentOf = (share: number) => Math.max(1, Math.round(share * 100));

/** "What have I spent?" The total per currency, then how the main one splits by category. */
export function SpendCard({ entries, label, loading, partial }: { entries: SpendEntry[]; label: string; loading: boolean; partial: boolean }) {
  const theme = useAppTheme();
  const named = segments(theme.color);
  /** Every category past the named colours shares the unlit one. */
  const segment = (index: number) => named[index] ?? { color: theme.color.tickOff, opacity: 1 };
  const totals = totalsByCurrency(entries);
  const [main, ...others] = totals;
  const split = main ? categorySplit(entries, main.currency) : [];
  // The total split once into its whole part and its paise (the paise drawn muted).
  const amount = main ? moneyParts(formatMoney(main.total, main.currency)) : null;
  return (
    <Surface style={{ gap: space.lg }} variant="hero">
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text tone="quiet" variant="label">
          {label}
        </Text>
        <Icon color={theme.color.quiet} ios="doc.text" md="receipt_long" size={18} />
      </View>
      {/* The total and the split crossfade in over their placeholder (F1). */}
      <SkeletonReveal loading={loading} skeleton={<SpendSkeleton />} style={{ gap: space.lg }}>
      {!main ? (
        <Text tone="quiet" variant="section">
          Nothing spent yet
        </Text>
      ) : null}
      {main && amount ? (
        <View
          accessible
          accessibilityLabel={`${label}: ${totals.map((total) => formatMoney(total.total, total.currency)).join(', ')}`}
          style={{ gap: space.sm }}
        >
          <Total fraction={amount.fraction} whole={amount.whole} />
          {others.map((total) => (
            <View key={total.currency} style={{ alignItems: 'baseline', flexDirection: 'row', gap: 6 }}>
              <Text tabular variant="rowTitle">
                {formatAmount(total.total, total.currency)}
              </Text>
              <Text tone="quiet" variant="secondary">
                {total.currency} · {total.count} {total.count === 1 ? 'expense' : 'expenses'}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {main && split.length > 0 ? (
        <View
          accessible
          accessibilityLabel={`${main.currency} by category: ${split.map((part) => `${part.category} ${percentOf(part.share)} percent`).join(', ')}`}
          style={{ gap: space.md }}
        >
          {others.length > 0 ? (
            <Text tone="quiet" variant="label">
              {main.currency} by category
            </Text>
          ) : null}
          <View style={[SPLIT_BAR, { borderRadius: theme.radius.small }]}>
            {split.map((part, index) => (
              <View
                key={part.category}
                style={{ backgroundColor: segment(index).color, flexGrow: part.share, minWidth: 4, opacity: segment(index).opacity }}
              />
            ))}
          </View>
          <View style={{ columnGap: space.lg, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm }}>
            {split.map((part, index) => (
              <View key={part.category} style={{ alignItems: 'center', flexDirection: 'row', gap: 6, maxWidth: '100%' }}>
                <View style={{ ...round(8), backgroundColor: segment(index).color, opacity: segment(index).opacity }} />
                {/* One text, so a share that does not fit beside its category goes under it. */}
                <Text style={{ flexShrink: 1 }} variant="label">
                  {part.category}{' '}
                  <Text tabular tone="quiet" variant="label">
                    {percentOf(part.share)}%
                  </Text>
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      </SkeletonReveal>
      {partial ? (
        <Text tone="quiet" variant="secondary">
          Counts the first {SERVER_PAGE_SIZE} expenses on the server only.
        </Text>
      ) : null}
      <Button
        icon={<Icon color={theme.color.onAction} ios="plus" md="add" size={16} />}
        label="Add expense"
        onPress={() => router.push('/expense-new')}
      />
    </Surface>
  );
}
