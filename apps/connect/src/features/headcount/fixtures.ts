import { type HeadcountState, toggleMark, withMarks } from './headcount';

/** The day after a tap on this traveller at the current stop. For tests. */
export function tapped(state: HeadcountState, travellerId: string, now = state.stops.at(-1)?.startedAt ?? 0): HeadcountState {
  return withMarks(state, [toggleMark(state, travellerId, now)]);
}
