import type { PagerFocus } from './stop-pager';

/**
 * Which day the plan is on: the one the bar names and the map shows. It is the day at the top of the list; at the end of
 * the scroll the last day, which may be too short to come up that far; and after the list was sent somewhere (as the page
 * opens, or to the next stop) the day it was sent to, though the end stopped it on the way.
 */
export interface TopDay {
  /** The list can be scrolled no further down. */
  end: boolean;
  /** All of it is on the screen: there is nothing to scroll, and no end to come to. */
  fits: boolean;
  /** A stop picked for the pager on another day, until the day at the top changes. */
  picked: PagerFocus | null;
  /** The day at the top of the list; null: none has been seen yet. */
  seen: number | null;
  /** The day the list was sent to, until it is there, or is moved away from the end it stopped at. */
  sent: number | null;
}

export type TopChange =
  | { kind: 'end' }
  | { fits: boolean; kind: 'fits' }
  /** Away from the end; `back`: up, as only a hand or a new errand takes it. */
  | { back: boolean; kind: 'left' }
  /** A finger is on the list. */
  | { kind: 'held' }
  | { focus: PagerFocus; kind: 'picked' }
  | { day: number; kind: 'seen' }
  | { focus: PagerFocus; kind: 'sent' };

export const openedOn = (day: number): TopDay => ({ end: false, fits: false, picked: null, seen: null, sent: day });

export function topDay({ end, fits, seen, sent }: TopDay, last: number) {
  return sent ?? (end && !fits ? last : (seen ?? 0));
}

function changed(now: TopDay, change: TopChange): TopDay {
  switch (change.kind) {
    case 'end':
      return { ...now, end: true };
    case 'fits':
      return { ...now, fits: change.fits, sent: !change.fits && !now.end && now.seen === now.sent ? null : now.sent };
    case 'left':
      return { ...now, end: false, sent: change.back ? null : now.sent };
    case 'held':
      return now.end || now.fits || now.seen === null ? now : { ...now, sent: null };
    case 'picked':
      return { ...now, picked: change.focus };
    case 'seen':
      return { ...now, seen: change.day, sent: change.day === now.sent && !now.end && !now.fits ? null : now.sent };
    case 'sent':
      return { ...now, picked: change.focus, sent: change.focus.day === now.seen && !now.end && !now.fits ? null : change.focus.day };
  }
}

/** The same object when nothing is new, so that the page is not drawn again. */
export function moveTop(now: TopDay, change: TopChange, last: number): TopDay {
  const next = changed(now, change);
  const asked = change.kind === 'picked' || change.kind === 'sent';
  const picked = asked || topDay(next, last) === topDay(now, last) ? next.picked : null;
  if (next.end === now.end && next.fits === now.fits && next.seen === now.seen && next.sent === now.sent && picked === now.picked) return now;
  return { ...next, picked };
}
