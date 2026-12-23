import type { TripDetail } from '@citius/backend/customer';
import { cachedResult, readCached } from '@citius/data';

/** `getMyTrip` as the app in the stores saved it, before any of the new fields existed. */
const SAVED_BY_TODAYS_APP = {
  savedAt: 1_000,
  shape: 1,
  value: {
    announcements: [],
    contacts: [],
    documents: [],
    me: { fullName: 'Asha Example', groupCode: 'K02', travellerId: 't_1' },
    minors: [],
    plan: { content: 'Day 1: Arrive.', title: 'Kashmir', updatedAt: 900, version: 4 },
    trip: {
      cover: null,
      destination: 'Kashmir',
      groupName: 'Example Dealers',
      jobCode: 'JC-TEST-001',
      minorCount: 0,
      phase: 'upcoming',
      role: 'traveller',
      travelEndDate: null,
      travelStartDate: null,
      travellerName: 'Asha Example',
      tripId: 'jc_1',
    },
    updatedAt: 900,
  } satisfies TripDetail,
};

const show = (live: TripDetail | undefined) =>
  cachedResult<TripDetail>({ asking: live !== undefined, cached: readCached<TripDetail>(SAVED_BY_TODAYS_APP), held: undefined, live, loaded: true });

describe('new server fields and the saved trip', () => {
  it('still opens the trip today’s app saved, offline after an update', () => {
    expect(show(undefined)).toEqual({ data: SAVED_BY_TODAYS_APP.value, savedAt: 1_000, status: 'saved' });
  });

  it('shows the server’s plan even when its version is lower than the saved one', () => {
    // A group that goes back to the trip's plan gets that plan's own, lower, version.
    const live: TripDetail = {
      ...SAVED_BY_TODAYS_APP.value,
      plan: { changeNote: null, content: 'Day 1: Arrive late.', scope: 'trip', title: 'Kashmir', updatedAt: 800, version: 1 },
    };
    expect(show(live)).toMatchObject({ data: { plan: { content: 'Day 1: Arrive late.', version: 1 } }, status: 'live' });
  });
});
