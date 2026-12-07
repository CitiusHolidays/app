import { Button, Chip, ChipRow, customerThemes, PageTitle, SectionTitle, Segmented, space, Surface, Text, useAppTheme } from '@citius/ui';
// Outside the package index, so only this route pulls it in.
import { Specimen } from '@citius/ui/src/specimen';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SPECIMEN } from '@/lib/specimen';
import { useSpecimenSetting } from '@/specimens/use-specimen';
import { resolveSeed, resolveVariants, type Seed, SEEDS, type Surface as SurfaceName, SURFACES } from '@/specimens/variants';

/**
 * The owner's switcher for the Phase 3 variants: one row per surface (A, B or C, the recommended
 * one marked), the fake data to draw them with, and a reset to the recommended set. The choice is
 * stored on the phone (`dev:specimen`) and every screen reads it at once.
 */
function Switcher() {
  const { choose, reset, seed, stored } = useSpecimenSetting();
  const variants = resolveVariants(stored, true);
  const current = resolveSeed(stored, true);
  return (
    <View style={{ gap: space.lg }}>
      {(Object.keys(SURFACES) as SurfaceName[]).map((surface) => {
        const spec = SURFACES[surface];
        const options = Object.keys(spec.options) as string[];
        const chosen = variants[surface] as string;
        return (
          <Surface key={surface} style={{ gap: space.sm }}>
            <SectionTitle>{spec.label}</SectionTitle>
            <Segmented
              label={spec.label}
              onChange={(next) => choose(surface, next)}
              options={options.map((value) => ({ label: value === spec.recommended ? `${value} ★` : value, value }))}
              value={chosen}
            />
            <Text tone="muted" variant="secondary">
              {(spec.options as Record<string, string>)[chosen]}
            </Text>
          </Surface>
        );
      })}
      <Surface style={{ gap: space.sm }}>
        <SectionTitle>Data</SectionTitle>
        <ChipRow label="Data">
          {(Object.keys(SEEDS) as Seed[]).map((key) => (
            <Chip key={key} label={key} onPress={() => seed(key)} selected={current === key} />
          ))}
        </ChipRow>
        <Text tone="muted" variant="secondary">
          {SEEDS[current]}
        </Text>
      </Surface>
      <View style={{ gap: space.sm }}>
        <Button label="Open Journeys" onPress={() => router.navigate('/')} />
        <Button label="Back to the recommended set" onPress={reset} variant="secondary" />
      </View>
      <Text tone="muted" variant="label">
        ★ recommended. A normal build always draws the recommended set with real data.
      </Text>
    </View>
  );
}

/** The design-system specimen and the variant switcher; dev builds, or EXPO_PUBLIC_SPECIMEN=1, only. */
export default function SpecimenScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<'variants' | 'system'>('variants');
  if (!SPECIMEN) return <Redirect href="/" />;
  const tabs = (
    <Segmented
      label="Page"
      onChange={setPage}
      options={[
        { label: 'Variants', value: 'variants' },
        { label: 'Design system', value: 'system' },
      ]}
      value={page}
    />
  );
  if (page === 'system') {
    return (
      <View style={{ backgroundColor: theme.color.ground, flex: 1 }}>
        <View style={{ padding: theme.frame }}>{tabs}</View>
        <Specimen hindi="बस 07:30 · 14 में से 9 यहाँ" themes={customerThemes} />
      </View>
    );
  }
  return (
    <ScrollView
      contentContainerStyle={{ gap: space.lg, padding: theme.frame }}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: theme.color.ground }}
    >
      {tabs}
      <PageTitle kicker="Phase 3" meta="Pick a variant per surface, then open Journeys." title="Variants" />
      <Switcher />
      <View style={{ height: insets.bottom + space.xl }} />
    </ScrollView>
  );
}
