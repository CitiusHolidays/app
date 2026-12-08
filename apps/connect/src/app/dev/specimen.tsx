import { Button, Chip, ChipRow, Segmented, space, staffThemes, Surface, Text } from '@citius/ui';
// Outside the package index, so only this route pulls it in.
import { Specimen } from '@citius/ui/src/specimen';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/kit';
import { DEFAULTS, type Fake, FAKES, setChoices, type Surface as SurfaceName, SURFACES, useChoices } from '@/features/specimens/variants';
import { SPECIMEN } from '@/lib/specimen';

type Page = 'variants' | 'system';
const PAGES: { label: string; value: Page }[] = [
  { label: 'Variants', value: 'variants' },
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
  synced: 'Just synced',
  upload: 'Receipt uploading',
};

/** Picks the take for one surface; the first take is the recommended default. */
function SurfacePicker({ surface }: { surface: SurfaceName }) {
  const choices = useChoices();
  const { label, options } = SURFACES[surface];
  const chosen = choices.variants[surface];
  return (
    <ChipRow label={label} showLabel>
      {Object.entries(options).map(([key, name], index) => (
        <Chip
          key={key}
          label={`${key} · ${name}${index === 0 ? ' ★' : ''}`}
          onPress={() => setChoices((previous) => ({ ...previous, variants: { ...previous.variants, [surface]: key } }))}
          selected={chosen === key}
        />
      ))}
    </ChipRow>
  );
}

/** Fakes one hard-to-reach state on this phone, for screenshots. */
function FakePicker({ fake }: { fake: Fake }) {
  const choices = useChoices();
  const { label, options } = FAKES[fake];
  return (
    <ChipRow label={label} showLabel>
      {options.map((option) => (
        <Chip
          key={option}
          label={FAKE_WORDS[option] ?? option}
          onPress={() => setChoices((previous) => ({ ...previous, fakes: { ...previous.fakes, [fake]: option } }))}
          selected={choices.fakes[fake] === option}
        />
      ))}
    </ChipRow>
  );
}

/**
 * The Phase 3 specimens: which take of each surface this phone shows, states to fake for
 * screenshots, and the design-system specimen. Dev builds, or a build made with
 * EXPO_PUBLIC_SPECIMEN=1, only. The choices are kept on this phone across launches.
 */
export default function SpecimenScreen() {
  const [page, setPage] = useState<Page>('variants');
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
    <Screen kicker="Phase 3 · Connect" tabBar={false} title="Specimens">
      {switcher}
      <Surface style={styles.card}>
        <Text variant="section">Takes</Text>
        <Text tone="muted" variant="secondary">
          The first take of each surface (★) is the recommended one, and what every other build shows.
        </Text>
        {(Object.keys(SURFACES) as SurfaceName[]).map((surface) => (
          <SurfacePicker key={surface} surface={surface} />
        ))}
      </Surface>
      <Surface style={styles.card}>
        <Text variant="section">Fake a state</Text>
        <Text tone="muted" variant="secondary">
          Shown on this phone only, for screenshots. Nothing faked is saved to the trip or sent to the office.
        </Text>
        {(Object.keys(FAKES) as Fake[]).map((fake) => (
          <FakePicker fake={fake} key={fake} />
        ))}
      </Surface>
      <View style={styles.actions}>
        <Button label="Open Today" onPress={() => router.navigate('/')} />
        <Button label="Open Headcount" onPress={() => router.push('/headcount')} variant="secondary" />
        <Button label="Back to the recommended takes" onPress={() => setChoices(() => DEFAULTS)} variant="secondary" />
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
