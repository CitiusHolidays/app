import { type CoachGroup, tripSum } from './coach-groups';
import { type HeadcountSummary, headcountAnswer } from './headcount';

/** The two lines of the bar at the foot. */
export interface BarWords {
  text: string;
  title: string;
}

/** The trip's count, and what a tap does. `names` is off when there is nobody to tap, or no room to say it. */
export function countWords({ complete, groups, marked, names, stop }: { complete: boolean; groups: readonly CoachGroup[]; marked: boolean; names: boolean; stop: string }): BarWords {
  const trip = tripSum(groups);
  const title = headcountAnswer({ expected: trip.total, present: trip.here }, { complete });
  if (marked) return { text: 'Tap a name to take the mark off', title };
  if (complete && trip.left === 0) return { text: stop, title };
  return { text: names ? `${trip.left} to mark. Tap a name when you see them` : `${trip.left} to mark`, title };
}

/** A stop's count inside a line: "all 126 here", "124 of 126 here". */
export const inLine = (answer: string) => answer.replace(/^All /, 'all ');

/** While a new stop can still be taken back: the stop it left, with its count. */
export function newStopWords(left: Pick<HeadcountSummary, 'expected' | 'present' | 'stopLabel'>, complete: boolean): BarWords {
  return { text: `${left.stopLabel}: ${inLine(headcountAnswer(left, { complete }))}`, title: 'New stop started' };
}
