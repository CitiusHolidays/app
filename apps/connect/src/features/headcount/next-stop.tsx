import { Button, Icon, ListCard, Row, SectionTitle, space, Surface, TextField } from '@citius/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { APP_LOCALE, CLOCK_OPTIONS } from '@/lib/dates';
import { useUndoable } from '@/lib/undo';

import type { EarlierStop } from './headcount';

/** "07:12", built once: an Intl formatter is slow to construct. Same clock as "Synced to office". */
const STARTED_AT = new Intl.DateTimeFormat(APP_LOCALE, CLOCK_OPTIONS);

/**
 * Names a fresh stop and starts counting again from nobody. It asks nothing: a toast says what
 * happens to the stop being left (it stays in today's record, listed under "Earlier today") and
 * offers Undo for 5 s. The stop starts when that toast goes without Undo; Undo puts the typed
 * name back (F7).
 */
export function NextStop({ current, onStart }: { current: { answer: string; label: string }; onStart: (name: string) => void }) {
  const [stopName, setStopName] = useState('');
  const { offer } = useUndoable<number>();
  const start = () => {
    const name = stopName.trim();
    setStopName('');
    offer(Date.now(), {
      commit: () => onStart(name),
      detail: `${current.label} stays in today's record: ${current.answer}.`,
      text: name ? `Starting ${name}` : 'Starting a new stop',
      tone: 'done',
      undo: () => setStopName(name),
    });
  };
  return (
    <Surface style={{ gap: space.md }}>
      <TextField
        hint="Starts a fresh count. Earlier stops stay in today's record."
        label="Next stop"
        onChangeText={setStopName}
        // The keyboard's own Go key starts the stop, so the button under the keyboard is optional.
        onSubmitEditing={start}
        placeholder="For example: Temple car park"
        returnKeyType="go"
        value={stopName}
      />
      <Button
        icon={<Icon ios="arrow.right" md="arrow_forward" size={15} />}
        label="Start new stop"
        onPress={start}
        variant="secondary"
      />
    </Surface>
  );
}

/** Today's stops before the current one, newest first: the record the "Next stop" hint promises. */
export function EarlierStops({ stops }: { stops: EarlierStop[] }) {
  if (stops.length === 0) {
    return null;
  }
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle>Earlier today</SectionTitle>
      <ListCard>
        {stops.map((stop, index) => (
          <Row
            key={stop.id}
            last={index === stops.length - 1}
            subtitle={`Started ${STARTED_AT.format(stop.startedAt)} · ${stop.answer}`}
            title={stop.label}
          />
        ))}
      </ListCard>
    </View>
  );
}
