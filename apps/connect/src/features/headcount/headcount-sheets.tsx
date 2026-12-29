import { Button, space, Text, TextField, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { APP_LOCALE, CLOCK_OPTIONS } from '@/lib/dates';

import { inLine } from './bar-words';
import { BottomSheet } from './bottom-sheet';
import type { EarlierStop } from './headcount';

/** "07:12", built once: an Intl formatter is slow to construct. Same clock as "Synced to office". */
const STARTED_AT = new Intl.DateTimeFormat(APP_LOCALE, CLOCK_OPTIONS);

function StopRow({ detail, first, name }: { detail: string; first: boolean; name: string }) {
  const theme = useAppTheme();
  return (
    <View accessibilityLabel={`${name}, ${detail}`} accessible style={[styles.stop, first ? null : { borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <Text variant="rowTitle">{name}</Text>
      <Text tabular tone="quiet" variant="secondary">
        {detail}
      </Text>
    </View>
  );
}

/**
 * Names a fresh stop, and shows today's stops: a record to read, not to reopen. It asks nothing: the
 * new stop can be taken back for a moment, and then `name` is there again.
 */
export function StopsSheet({
  children,
  current,
  earlier,
  name,
  onClose,
  onName,
  onStart,
}: {
  /** Stops of earlier days the office refused. */
  children?: ReactNode;
  current: { answer: string; name: string };
  earlier: readonly EarlierStop[];
  name: string;
  onClose: () => void;
  onName: (name: string) => void;
  onStart: () => void;
}) {
  return (
    <BottomSheet onClose={onClose}>
      <Text accessibilityRole="header" variant="section">
        New stop
      </Text>
      <View style={styles.form}>
        <TextField
          accessibilityLabel="Name of the new stop"
          hint="Starts a fresh count. Earlier stops stay in today’s record."
          label="Name"
          onChangeText={onName}
          // The keyboard's own Go key starts the stop, so the button under the keyboard is optional.
          onSubmitEditing={onStart}
          placeholder="For example: Temple car park"
          returnKeyType="go"
          value={name}
        />
        <Button label="Start new stop" onPress={onStart} />
      </View>
      {children}
      <Text accessibilityRole="header" style={styles.heading} variant="section">
        Today’s stops
      </Text>
      <StopRow detail={`Now · ${inLine(current.answer)}`} first name={current.name} />
      {earlier.map((stop) => (
        <StopRow detail={`Started ${STARTED_AT.format(stop.startedAt)} · ${inLine(stop.answer)}`} first={false} key={stop.id} name={stop.label} />
      ))}
    </BottomSheet>
  );
}

/** Stops the office refused: which, why, and what can be done. */
export function RefusedStops({ lines, onDiscard, onRetry, problem }: { lines: readonly string[]; onDiscard: () => void; onRetry: () => void; problem: string }) {
  return (
    <View style={styles.refused}>
      {lines.map((line) => (
        <Text key={line} tabular tone="quiet" variant="secondary">
          {line}
        </Text>
      ))}
      <Text accessibilityLiveRegion="polite" tone="quiet" variant="secondary">
        {problem}
      </Text>
      <Text tone="quiet" variant="secondary">
        Your marks stay on this phone, and you can keep counting.
      </Text>
      <View style={styles.buttons}>
        <Button label="Try again" onPress={onRetry} />
        <Button label="Stop sending" onPress={onDiscard} variant="secondary" />
      </View>
    </View>
  );
}

/** A sheet that explains the line about the office's copy. */
export function OfficeSheet({ children, onClose, title }: { children: ReactNode; onClose: () => void; title: string }) {
  return (
    <BottomSheet onClose={onClose}>
      <Text accessibilityRole="header" variant="section">
        {title}
      </Text>
      {children}
    </BottomSheet>
  );
}

/** What the office did with a count it has: words to read, nothing to do. */
export function OfficeNotes({ notes }: { notes: readonly string[] }) {
  return (
    <View style={styles.refused}>
      {notes.map((note) => (
        <Text key={note} tone="quiet" variant="secondary">
          {note}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: space.sm, paddingTop: space.sm },
  form: { gap: space.lg, paddingTop: space.md + 2 },
  heading: { paddingTop: space.xl + 4 },
  refused: { gap: space.sm, paddingTop: space.sm },
  stop: { paddingVertical: 11 },
});
