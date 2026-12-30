import type { DestinationSection } from '@citius/backend/customer';
import { Icon, type IconNames, ListCard, PressableScale, Row, space, Text, useAppTheme, useLargeText } from '@citius/ui';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import { copyable, dialled } from '@/features/travel/phone-number';
import { openPlace } from '@/features/map/links';
import { useSearches } from '@/features/map/search';
import { useI18n } from '@/i18n/i18n';
import { openUrl } from '@/lib/open-url';

import { sectionIcon, sectionTitle, uniqueKeys } from './info';

type Pair = NonNullable<DestinationSection['rows']>[number];
type Place = NonNullable<DestinationSection['places']>[number];

const rowKeys = (rows: readonly Pair[]) => uniqueKeys(rows.map((row) => `${row.label} ${row.value}`));
const placeKeys = (places: readonly Place[]) => uniqueKeys(places.map((place) => `${place.name} ${place.mapQuery}`));

interface SectionProps {
  /** The trip's destination, where the maps app is to look. */
  destination: string;
  /** The heading, for a screen reader to land on after a jump. */
  heading?: Ref<ComponentRef<typeof View>>;
  /** A rule above it, between two sections on the page's paper. */
  ruled: boolean;
  section: DestinationSection;
}

function Heading({ heading, onNavy = false, section }: { heading?: Ref<ComponentRef<typeof View>>; onNavy?: boolean; section: DestinationSection }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  return (
    <View accessibilityRole="header" accessible ref={heading} style={styles.heading}>
      {large ? null : <Icon color={onNavy ? theme.color.onNavy : theme.color.link} {...sectionIcon(section.kind)} size={26} />}
      <Text style={styles.grow} tone={onNavy ? 'onNavy' : 'ink'} variant="section">
        {sectionTitle(t, section)}
      </Text>
    </View>
  );
}

/** One word and what it means, the word to say large. At large text the meaning goes under it. */
function WordPair({ first, meaning, word }: { first: boolean; meaning: string; word: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <View accessible style={[large ? styles.pairStacked : styles.pair, first ? null : { borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <Text style={large ? null : styles.word} variant="section">
        {word}
      </Text>
      <Text style={large ? null : styles.meaning} tone="quiet" variant="secondary">
        {meaning}
      </Text>
    </View>
  );
}

function Places({ destination, places }: { destination: string; places: readonly Place[] }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const large = useLargeText();
  const keys = placeKeys(places);
  const opens = useSearches(places.map(({ mapQuery }) => ({ destination, query: mapQuery })));
  return (
    <View style={styles.places}>
      <ListCard>
        {places.map((place, index) => {
          const open = opens[index];
          return (
            <Row
              accessibilityLabel={open ? t('plan.mapLabel', { place: place.name }) : undefined}
              key={keys[index]}
              last={index === places.length - 1}
              leading={
                large ? null : (
                  <View style={[styles.disc, { backgroundColor: theme.color.fill }]}>
                    <Icon ios="map" md="map" size={22} />
                  </View>
                )
              }
              onPress={open ? () => openPlace(open) : undefined}
              subtitle={open ? t('about.openMaps') : undefined}
              title={place.name}
              trailing={open && !large ? <Icon color={theme.color.quiet} ios="arrow.up.right" md="arrow_outward" size={18} /> : null}
            />
          );
        })}
      </ListCard>
    </View>
  );
}

/** One line of the navy panel, with a round light button when it has something to open. */
function PanelLine({ button, children, first, label }: { button: { icon: IconNames; label: string; onPress: () => void } | null; children: ReactNode; first: boolean; /** What a screen reader says for it, when not its words. */ label?: string }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.line, first ? null : { borderTopColor: theme.color.onNavyOff, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <View accessibilityLabel={label} accessible style={styles.grow}>
        {children}
      </View>
      {button ? (
        <PressableScale
          accessibilityLabel={button.label}
          accessibilityRole="button"
          hitSlop={4}
          onPress={button.onPress}
          style={[styles.round, { backgroundColor: theme.color.light, borderRadius: theme.minTarget / 2, height: theme.minTarget, width: theme.minTarget }]}
        >
          <Icon color={theme.color.navy} {...button.icon} size={20} />
        </PressableScale>
      ) : null}
    </View>
  );
}

/** One service and its number, with a button that dials it when the phone can. */
function EmergencyNumber({ first, row }: { first: boolean; row: Pair }) {
  const { t } = useI18n();
  const number = dialled(row.value);
  // A figure the size of a heading, growing as far as one.
  const { section } = useAppTheme().type;
  return (
    <PanelLine button={number ? { icon: { ios: 'phone', md: 'call' }, label: t('common.call', { name: row.label }), onPress: () => openUrl(`tel:${number}`) } : null} first={first} label={`${row.label}, ${row.value}`}>
      <Text tone="onNavyQuiet" variant="secondary">
        {row.label}
      </Text>
      <Text {...copyable(row.value)} maxFontSizeMultiplier={section.maxFontSizeMultiplier} style={{ fontSize: section.fontSize, lineHeight: section.lineHeight }} tabular tone="onNavy" variant="figure">
        {row.value}
      </Text>
    </PanelLine>
  );
}

/** A place to go in an emergency, a hospital say, with a button that finds it in maps. */
function EmergencyPlace({ destination, first, place }: { destination: string; first: boolean; place: Place }) {
  const { t } = useI18n();
  const [open] = useSearches([{ destination, query: place.mapQuery }]);
  return (
    <PanelLine button={open ? { icon: { ios: 'map', md: 'map' }, label: t('plan.mapLabel', { place: place.name }), onPress: () => openPlace(open) } : null} first={first}>
      <Text tone="onNavy" variant="rowTitle">
        {place.name}
      </Text>
    </PanelLine>
  );
}

/** Emergency numbers stand apart from the reading, on the navy panel, with any places that go with them. */
function EmergencyPanel({ destination, heading, section }: Omit<SectionProps, 'ruled'>) {
  const theme = useAppTheme();
  const { places = [], rows = [] } = section;
  const numbers = rowKeys(rows);
  const spots = placeKeys(places);
  return (
    <View style={[styles.panel, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest }]}>
      <Heading heading={heading} onNavy section={section} />
      {section.body.trim() ? (
        <Text style={styles.panelBody} tone="onNavy">
          {section.body.trim()}
        </Text>
      ) : null}
      {rows.map((row, index) => (
        <EmergencyNumber first={index === 0} key={numbers[index]} row={row} />
      ))}
      {places.map((place, index) => (
        <EmergencyPlace destination={destination} first={index === 0 && !rows.length} key={spots[index]} place={place} />
      ))}
    </View>
  );
}

/**
 * One section of what Citius says about the place. Its text is shown as written, whatever it holds;
 * only the server's own `rows` make word pairs and call buttons, and only its `places` open maps. A
 * kind this build does not know is a plain section.
 */
export function InfoSection({ destination, heading, ruled, section }: SectionProps) {
  const theme = useAppTheme();
  if (section.kind === 'emergencyNumbers') return <EmergencyPanel destination={destination} heading={heading} section={section} />;
  const words = section.kind === 'usefulWords';
  const { rows = [] } = section;
  const pairs = rowKeys(rows);
  return (
    <View style={[styles.section, ruled ? { borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth } : styles.unruled]}>
      <Heading heading={heading} section={section} />
      {section.body.trim() ? <Text>{section.body.trim()}</Text> : null}
      {rows.map((row, index) => (
        // "usefulWords" pairs what to say with the local word; the word to say leads.
        <WordPair first={index === 0} key={pairs[index]} meaning={words ? row.label : row.value} word={words ? row.value : row.label} />
      ))}
      {section.places?.length ? <Places destination={destination} places={section.places} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: 'center', borderRadius: corners.pill, height: 44, justifyContent: 'center', width: 44 },
  grow: { flex: 1 },
  heading: { alignItems: 'center', flexDirection: 'row', gap: space.md, marginBottom: space.sm },
  meaning: { maxWidth: '50%', textAlign: 'right' },
  line: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  pair: { alignItems: 'baseline', flexDirection: 'row', gap: space.md + 2, justifyContent: 'space-between', paddingVertical: space.sm + 1 },
  pairStacked: { paddingVertical: space.sm + 1 },
  panel: { marginBottom: space.xl, marginTop: 10, paddingBottom: 10, paddingHorizontal: space.lg + 2, paddingTop: space.lg + 2 },
  panelBody: { paddingBottom: space.sm },
  places: { marginTop: space.xs + 2 },
  round: { alignItems: 'center', justifyContent: 'center' },
  section: { paddingBottom: 22, paddingTop: space.xl },
  unruled: { paddingTop: space.lg },
  // A title-face text stretches on its own; here it keeps the row's baseline, with the meaning on it.
  word: { alignSelf: 'baseline', flex: 1 },
});
