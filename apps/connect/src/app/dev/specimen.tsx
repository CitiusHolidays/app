import { Button, Chip, ChipRow, Segmented, space, staffThemes, Surface, Text } from '@citius/ui';
// Outside the package index, so only this route pulls it in.
import { Specimen } from '@citius/ui/src/specimen';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/kit';
import { type Fake, FAKES, REAL, setFakes, useFakes } from '@/features/specimens/fakes';
import { SPECIMEN } from '@/lib/specimen';

type Page = 'fakes' | 'system';
const PAGES: { label: string; value: Page }[] = [
  { label: 'Fake a state', value: 'fakes' },
  { label: 'Design system', value: 'system' },
];

const FAKE_WORDS: Record<string, string> = {
  allClear: 'Everyone here',
  connecting: 'Connecting',
  half: 'Half here',
  offline: 'Offline',
  real: 'Real',
  refused: 'Refused by the office',
  sending: 'Sending',
  some: 'Some here (1 in 20)',
  synced: 'Just synced',
  underway: 'Under way today',
  upload: 'Receipt uploading',
};

/** Fakes one hard-to-reach state on this phone, for screenshots. */
function FakePicker({ fake }: { fake: Fake }) {
  const fakes = useFakes();
  const { label, options } = FAKES[fake];
  return (
    <ChipRow label={label} showLabel>
      {options.map((option) => (
        <Chip
          key={option}
          label={FAKE_WORDS[option] ?? option}
          onPress={() => setFakes((previous) => ({ ...previous, [fake]: option }))}
          selected={fakes[fake] === option}
        />
      ))}
    </ChipRow>
  );
}

/**
 * States to fake for screenshots, and the design-system specimen. Dev builds, or a build made with
 * EXPO_PUBLIC_SPECIMEN=1, only. The fakes are kept on this phone across launches.
 */
export default function SpecimenScreen() {
  const [page, setPage] = useState<Page>('fakes');
  if (!SPECIMEN) return <Redirect href="/" />;
  const switcher = <Segmented label="Page" onChange={setPage} options={PAGES} value={page} />;
  if (page === 'system') {
    return (
      <View style={styles.fill}>
        <View style={styles.switcher}>{switcher}</View>
        <Specimen themes={staffThemes} />
      </View>
    );
  }
  return (
    <Screen kicker="Connect" tabBar={false} title="Specimens">
      {switcher}
      <Surface style={styles.card}>
        <Text variant="section">Fake a state</Text>
        <Text tone="quiet" variant="secondary">
          Shown on this phone only, for screenshots. Nothing faked is saved to the trip or sent to the office.
        </Text>
        {(Object.keys(FAKES) as Fake[]).map((fake) => (
          <FakePicker fake={fake} key={fake} />
        ))}
      </Surface>
      <View style={styles.actions}>
        <Button label="Open Today" onPress={() => router.navigate('/')} />
        <Button label="Open Headcount" onPress={() => router.push('/headcount')} variant="secondary" />
        <Button label="Open Coaches" onPress={() => router.push('/dev/coaches')} variant="secondary" />
        <Button label="Back to the real states" onPress={() => setFakes(() => REAL)} variant="secondary" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: space.sm },
  card: { gap: space.lg },
  fill: { flex: 1 },
  switcher: { paddingHorizontal: space.lg, paddingVertical: space.sm },
});
