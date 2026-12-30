import { SPECIMEN } from './specimen';

/**
 * Keys in the phone's store that the first screen needs. They live here, apart from the screens
 * that use them, so the store can read them all at once while the app starts (`BOOT_KEYS`).
 */

/** Kept through sign-out: the language belongs to the phone, not the account. */
export const LANGUAGE_KEY = 'prefs:language';
/** An invite link that arrived before sign-in; accepted right after. */
export const PENDING_INVITE_KEY = 'session:pendingInvite';
/** A screen waiting for the traveller to come back from an email link (`ReturnTo`, after-sign-in.ts). */
export const RETURN_TO_KEY = 'session:returnTo';
/** The traveller's trips as last answered by the server (`useTrips`). */
export const TRIPS_KEY = 'trips:list';
/** Where the stops of the last few trips are on the map (`useTripMap`). */
export const MAP_PLACES_KEY = 'trips:places';
/** The id of whoever the saved data belongs to. */
export const SAVED_FOR_KEY = 'session:savedFor';

/** Dev and specimen builds only: the variant picked for each Phase 3 surface, and the seed. */
export const SPECIMEN_KEY = 'dev:specimen';

/**
 * Read in one go before the first screen renders: Journeys' saved trips (which also let a phone with
 * a session open signed in at once), the language, and where sign-in should lead.
 */
export const BOOT_KEYS: readonly string[] = [
  TRIPS_KEY,
  SAVED_FOR_KEY,
  LANGUAGE_KEY,
  PENDING_INVITE_KEY,
  RETURN_TO_KEY,
  // A page with a map has its room from the first frame, or never.
  MAP_PLACES_KEY,
  // A specimen build opens on its fake data, not on the real data for a frame.
  ...(SPECIMEN ? [SPECIMEN_KEY] : []),
];
