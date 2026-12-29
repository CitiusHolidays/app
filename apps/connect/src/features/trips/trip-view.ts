const TRIP_VIEWS = ['roster', 'schedule', 'contacts'] as const;
export type TripView = (typeof TRIP_VIEWS)[number];

/** The Trip tab's `view` route param, read safely: anything unknown opens the roster. */
export function resolveTripView(param: string | string[] | undefined): TripView {
  const value = Array.isArray(param) ? param[0] : param;
  return TRIP_VIEWS.find((view) => view === value) ?? 'roster';
}

/** The day plan last picked for each trip. In memory only: it is forgotten when the app closes. */
const pickedPlans = new Map<string, string>();

export const pickedPlan = (jobCardId: string) => pickedPlans.get(jobCardId) ?? null;
export const rememberPlan = (jobCardId: string, choiceId: string) => void pickedPlans.set(jobCardId, choiceId);
