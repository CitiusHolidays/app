import { useToday } from '@citius/core/clock';
import { haptic, Icon, ListCard, Row, SectionTitle, space, useAppTheme } from '@citius/ui';
import { View } from 'react-native';

import { formatDateRange } from '@/lib/dates';
import { round } from '@/lib/round';
import { useToast } from '@/lib/toast';

import { phaseLabel } from './trips';
import { useTrips } from './trips-context';

function SelectedMark() {
  const theme = useAppTheme();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{ ...round(28), alignItems: 'center', backgroundColor: theme.color.fill, justifyContent: 'center' }}
    >
      <Icon color={theme.color.success} ios="checkmark" md="check" size={16} />
    </View>
  );
}

/**
 * The tour manager's trips, to switch between when there is more than one. The trip on show is
 * marked with a check; each trip's status is plain text. Switching says so near the finger, since
 * the trip card it changes is at the top of the screen.
 */
export function YourTrips() {
  const { selectTrip, selected, trips } = useTrips('selectTrip', 'selected', 'trips');
  const toast = useToast();
  // Each trip's phase follows the calendar day.
  const today = useToday();
  if (trips.length <= 1) return null;
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle>Your trips</SectionTitle>
      <ListCard>
        {trips.map((trip, index) => {
          const isSelected = trip.id === selected?.id;
          const name = trip.clientName || trip.jobCode;
          const dates = formatDateRange(trip.travelStartDate, trip.travelEndDate);
          const phase = phaseLabel(trip, today);
          const facts = [trip.destination || trip.jobCode, dates, phase, trip.status && trip.status !== phase ? trip.status : null].filter(Boolean);
          return (
            <Row
              accessibilityLabel={`${name}, ${facts.join(', ')}${isSelected ? ', showing now' : ''}`}
              key={trip.id}
              last={index === trips.length - 1}
              onPress={() => {
                if (isSelected) return;
                haptic('tick');
                selectTrip(trip.id);
                toast(`Showing ${name}`);
              }}
              subtitle={facts.join(' · ')}
              title={name}
              trailing={isSelected ? <SelectedMark /> : undefined}
            />
          );
        })}
      </ListCard>
    </View>
  );
}
