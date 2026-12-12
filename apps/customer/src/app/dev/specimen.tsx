import { Button, Chip, ChipRow, customerThemes, PageTitle, SectionTitle, Segmented, space, Surface, Text, useAppTheme } from '@citius/ui';
// Outside the package index, so only this route pulls it in.
import { Specimen } from '@citius/ui/src/specimen';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SPECIMEN } from '@/lib/specimen';
import { resolveSeed, type Seed, SEEDS } from '@/specimens/seeds';
import { useSpecimenSetting } from '@/specimens/use-specimen';

type Page = 'data' | 'system';
const PAGES: { label: string; value: Page }[] = [
  { label: 'Fake data', value: 'data' },
  { label: 'Design system', value: 'system' },
];

/** The fake data to draw the screens with, stored on the phone (`dev:specimen`); every screen reads it at once. */
function SeedPicker() {
  const { seed, stagger, stored, upNextRaised } = useSpecimenSetting();
  const current = resolveSeed(stored, true);
  const staggerOn = stored?.stagger === true;
  const raisedOn = stored?.upNextRaised === true;
  return (
    <View style={{ gap: space.lg }}>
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
      {/* CH7 (board 34): the owner compares Journeys' first load with and without the stagger. */}
      <Surface style={{ gap: space.sm }}>
        <SectionTitle>Journeys first load</SectionTitle>
        <ChipRow label="Journeys first load">
          <Chip label="Static" onPress={() => stagger(false)} selected={!staggerOn} />
          <Chip label="Stagger" onPress={() => stagger(true)} selected={staggerOn} />
        </ChipRow>
        <Text tone="muted" variant="secondary">
          Stagger: the first three cards rise in, 0, 40 and 70 ms apart, the first time Journeys shows trips. Restart the app to see it again.
        </Text>
      </Surface>
      {/* Direction A with B's glass borrowed: the owner compares the trip's up-next card both ways. */}
      <Surface style={{ gap: space.sm }}>
        <SectionTitle>Up next card</SectionTitle>
        <ChipRow label="Up next card">
          <Chip label="Glass rim" onPress={() => upNextRaised(false)} selected={!raisedOn} />
          <Chip label="Raised only" onPress={() => upNextRaised(true)} selected={raisedOn} />
        </ChipRow>
        <Text tone="muted" variant="secondary">
          {"Glass rim: Direction B's frosted rim around the card (the board's pick). Raised only: Direction A's paper card alone."}
        </Text>
      </Surface>
      <View style={{ gap: space.sm }}>
        <Button label="Open Journeys" onPress={() => router.navigate('/')} />
        <Button label="Back to real data" onPress={() => seed('off')} variant="secondary" />
      </View>
      <Text tone="muted" variant="label">
        Shown on this phone only. A normal build always draws real data.
      </Text>
    </View>
  );
}

/** Fake data for hard-to-reach states, and the design-system specimen; dev builds, or EXPO_PUBLIC_SPECIMEN=1, only. */
export default function SpecimenScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<Page>('data');
  if (!SPECIMEN) return <Redirect href="/" />;
  const tabs = <Segmented label="Page" onChange={setPage} options={PAGES} value={page} />;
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
      <PageTitle kicker="Specimens" meta="Draw the screens with fake data, then open Journeys." title="Fake data" />
      <SeedPicker />
      <View style={{ height: insets.bottom + space.xl }} />
    </ScrollView>
  );
}
