import type { OfficeAnnouncement } from '@citius/backend';

import { useFake } from '@/features/specimens/fakes';
import { useTrips } from '@/features/trips/trips-context';

import { SAMPLE_OFFICE_MESSAGES } from './office-specimen';

const NO_MESSAGES: OfficeAnnouncement[] = [];

/**
 * What the office sent to the travellers of the selected trip, newest first as the server orders it.
 * Read from the saved trip and never asked for here: every tab mounts at launch, and the server's
 * answer holds the whole Job Card. So the messages are as fresh as the saved trip, work offline, and
 * are deleted with it. Read-only: Connect has no call that edits a message or marks it seen.
 *
 * `loaded` is false while the saved trip is still being read or first downloaded. `tripName` is set
 * when the tour manager has several trips, so the group says which one it is about.
 */
export function useOfficeMessages() {
  const { pack, packLoading, selected, trips, tripsLoaded } = useTrips('pack', 'packLoading', 'selected', 'trips', 'tripsLoaded');
  // Specimen builds only: invented messages, never saved.
  const sample = useFake('office') === 'messages';
  return {
    loaded: sample || (selected ? !packLoading : tripsLoaded),
    messages: sample ? SAMPLE_OFFICE_MESSAGES : (pack?.officeMessages ?? NO_MESSAGES),
    tripName: trips.length > 1 && selected ? selected.clientName.trim() || selected.jobCode : null,
  };
}
