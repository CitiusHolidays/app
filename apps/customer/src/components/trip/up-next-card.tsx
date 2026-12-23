import type { TripSummary } from '@citius/backend/customer';
import { Text, UpNextCard as FieldUpNext } from '@citius/ui';

import { useOneLine } from '@/components/one-line';
import { upNextText } from '@/features/trips/card-text';
import type { UpNext } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';
import { useUpNextMaterial } from '@/specimens/use-specimen';

/**
 * The trip screen's lead moment (board pick 23, "Up next", as Direction A draws it): the label and
 * a clock at the top, the day's first time as the light hero figure ("11:00", or the day when the
 * plan names no time) with its note on the baseline, the day's first line as the title, the day
 * and date with the traveller's group, the rest of the day, then the party's faces and a pill to
 * the whole day. Its label is orange with the dot, today and on a trip to come. Framed in Direction B's glass rim (the
 * board's recommendation); the specimen draws A's raised paper alone for comparison.
 */
export function UpNextCard({
  choice,
  onSeeDay,
  party,
  trip,
}: {
  choice: UpNext;
  onSeeDay: () => void;
  /** The traveller and the children with them, by name, for their faces. */
  party: readonly string[];
  trip: Pick<TripSummary, 'groupCode'>;
}) {
  const i18n = useI18n();
  const material = useUpNextMaterial();
  const oneLine = useOneLine('body');
  const words = upNextText(i18n, choice);
  const group = trip.groupCode ? i18n.t('trip.group', { code: trip.groupCode }) : null;
  return (
    <FieldUpNext
      action={{ icon: { ios: 'calendar', md: 'calendar_month' }, label: i18n.t('trip.seeDay'), onPress: onSeeDay }}
      figure={words.figure}
      figureNote={words.figureNote}
      label={words.label}
      live
      material={material}
      meta={[words.meta, group].filter(Boolean).join(' · ') || null}
      people={party.length ? { names: party.slice(0, 4) } : undefined}
      testID="up-next"
      title={words.title}
    >
      {words.rest ? (
        <Text numberOfLines={2} variant="secondary">
          {words.rest}
        </Text>
      ) : null}
      {words.after ? (
        <Text numberOfLines={1} style={oneLine} tone="quiet" variant="secondary">
          {words.after}
        </Text>
      ) : null}
    </FieldUpNext>
  );
}
