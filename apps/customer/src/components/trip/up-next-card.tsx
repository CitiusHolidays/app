import type { TripSummary } from '@citius/backend/customer';
import { useClock } from '@citius/core/clock';
import { space, Text, UpNextCard as FieldUpNext, useLargeText } from '@citius/ui';

import { useOneLine } from '@/components/one-line';
import { minuteOfDay, type PlanStep } from '@/features/plan/day-plan';
import { upNextWords } from '@/features/plan/up-next-words';
import type { UpNext } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

/**
 * The trip screen's lead moment (board pick 23, "Up next", as R4 draws it): the label and a clock at
 * the top, the time as the large figure ("11:00", or the day when there is none) with its note on
 * the baseline, what happens, the day and date with the traveller's group, where to meet and the
 * note, what follows, then the party's faces and a pill to the whole day. With the plan's own days
 * it moves on from stop to stop, and to the day once its last time has passed.
 */
export function UpNextCard({
  choice,
  onSeeDay,
  party,
  trip,
}: {
  choice: UpNext<PlanStep>;
  onSeeDay: () => void;
  /** The traveller and the children with them, by name, for their faces. */
  party: readonly string[];
  trip: Pick<TripSummary, 'groupCode'>;
}) {
  const i18n = useI18n();
  const oneLine = useOneLine('body');
  const large = useLargeText();
  // Only a plan with its own times follows the clock through the day.
  const timed = choice.kind === 'today' && choice.step.stops !== undefined;
  const minutes = useClock('minute', (now) => (timed ? minuteOfDay(now) : 0));
  const words = upNextWords(i18n, choice, minutes);
  const group = trip.groupCode ? i18n.t('trip.group', { code: trip.groupCode }) : null;
  return (
    <FieldUpNext
      action={{ icon: { ios: 'calendar', md: 'calendar_month' }, label: i18n.t('trip.seeDay'), onPress: onSeeDay }}
      figure={words.figure}
      figureNote={words.figureNote}
      label={words.label}
      live
      meta={[words.meta, group].filter(Boolean).join(' · ') || null}
      padding={space.xl + 3}
      people={party.length ? { names: party.slice(0, 4) } : undefined}
      testID="up-next"
      title={words.title}
    >
      {words.meeting ? <Text variant="secondary">{words.meeting}</Text> : null}
      {words.rest ? (
        <Text numberOfLines={large ? undefined : 2} variant="secondary">
          {words.rest}
        </Text>
      ) : null}
      {words.after ? (
        <Text numberOfLines={large ? undefined : 1} style={large ? undefined : oneLine} tone="quiet" variant="secondary">
          {words.after}
        </Text>
      ) : null}
    </FieldUpNext>
  );
}
