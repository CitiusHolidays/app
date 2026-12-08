import type { TripDetail } from '@citius/backend/customer';

export type Announcement = TripDetail['announcements'][number];

/** One message in a thread, with where it sits in its sender's run. */
export interface ThreadMessage {
  announcement: Announcement;
  /** Opens a run: the sender's name goes above it. */
  first: boolean;
  /** Closes a run: the sender's avatar and the time go beside and under it. */
  last: boolean;
}

/** Messages from one sender closer together than this read as one run. */
export const RUN_GAP_MS = 60 * 60 * 1000;

/**
 * The office's messages as a thread (board pick 28): oldest at the top, newest at the foot, as a
 * chat reads, with each sender's messages sent close together gathered into runs. `announcements`
 * come newest first, as the trip holds them.
 */
export function threadOf(announcements: readonly Announcement[]): ThreadMessage[] {
  const oldestFirst = [...announcements].sort((a, b) => a.sharedAt - b.sharedAt);
  const joins = (a: Announcement | undefined, b: Announcement | undefined) =>
    Boolean(a && b && a.authorName === b.authorName && Math.abs(b.sharedAt - a.sharedAt) < RUN_GAP_MS);
  return oldestFirst.map((announcement, index) => ({
    announcement,
    first: !joins(oldestFirst[index - 1], announcement),
    last: !joins(announcement, oldestFirst[index + 1]),
  }));
}
