import { motion } from '@citius/ui';

/**
 * What the toast layer holds, and how long a toast stays: plain data and a timer, kept apart from
 * the drawing so the rules can be tested in Node.
 */

/**
 * A small picture of what happened, leading the toast (board pick 18): a grid of ticks for a count
 * ("Everyone's here", 14 of 14), or the steps of a send, stalled or under way.
 */
export type ToastGraphic =
  | { kind: 'ticks'; on: number; total: number }
  | { kind: 'steps'; stalled?: boolean; step: number; steps: number };

/** One thing to do about what the toast says, such as Undo. Pressing it also dismisses the toast. */
export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastExtra {
  action?: ToastAction;
  /** A second, quieter line. */
  detail?: string;
  graphic?: ToastGraphic;
  /**
   * Runs once when the toast leaves any way but through its action: its time ran out, it was
   * swiped away, or a newer toast replaced it. An Undo toast commits what it offered to undo here.
   * A toast whose time ran out, or that was swiped, runs it once its exit has played
   * (`expireAfter`).
   */
  onExpire?: () => void;
}

export interface Toast extends ToastExtra {
  id: number;
  text: string;
  /** What happened: done (sent, finished), saved on the phone, or removed (deleted, stopped). */
  tone: 'done' | 'saved' | 'removed';
}

/**
 * Why a toast is leaving, which decides how it goes: its time ran out, a newer toast took its
 * place, its action was pressed, or it was swiped away.
 */
export type ToastExit = 'timeout' | 'replaced' | 'acted' | 'swiped';

/** A toast on screen; one that is `leaving` is playing its exit and takes no touches. */
export interface ShownToast extends Toast {
  leaving: ToastExit | null;
}

/**
 * How long after a toast starts to leave its `onExpire` runs: once its exit has played, for the
 * two exits nobody asked to be immediate. The step an Undo toast commits re-renders the screen (a
 * new stop redraws the count and the list); landing in the exit's first frames it stalls them, and
 * the 200 ms exit shows as a cut. Undo can no longer be pressed by then, so the outcome is already
 * settled. A replaced toast, and one the screen sends off itself, run it at once (0).
 */
export function expireAfter(exit: ToastExit): number {
  if (exit === 'timeout') return motion.toastOut;
  if (exit === 'swiped') return motion.spring.sheet.duration;
  return 0;
}

/** Room kept between the keyboard and the foot of a toast lifted above it. */
export const KEYBOARD_GAP = 12;

/**
 * How far the toast layer rises so its foot clears the keyboard, from the keyboard's height as the
 * keyboard controller reports it (negative on iOS) and where the layer sits without it. Nothing
 * when the keyboard is lower than the toast already sits.
 */
export function keyboardLift(keyboard: number, bottom: number): number {
  'worklet';
  return Math.max(0, Math.abs(keyboard) + KEYBOARD_GAP - bottom);
}

/** How long a toast stays: 4 s to read a line, 5 s when it carries an action to reach for. */
export function shownFor(toast: Pick<Toast, 'action'>): number {
  return toast.action ? motion.toastShownAction : motion.toastShown;
}

/**
 * Shows `toast` at once. The one on screen starts to leave as it arrives (EM2): a toast never
 * waits behind another's timer, and nothing queues.
 */
export function showToast(list: readonly ShownToast[], toast: Toast): ShownToast[] {
  return [...list.map((shown) => (shown.leaving ? shown : { ...shown, leaving: 'replaced' as const })), { ...toast, leaving: null }];
}

/** Starts toast `id` on its way out, for `exit`; a toast already leaving keeps its first reason. */
export function leaveToast(list: readonly ShownToast[], id: number, exit: ToastExit): ShownToast[] {
  return list.map((shown) => (shown.id === id && !shown.leaving ? { ...shown, leaving: exit } : shown));
}

/** Takes toast `id` off the screen, once its exit has played. */
export function dropToast(list: readonly ShownToast[], id: number): ShownToast[] {
  return list.filter((shown) => shown.id !== id);
}

/** The toast that is showing and not leaving: at most one. */
export function liveToast(list: readonly ShownToast[]): ShownToast | null {
  return list.find((shown) => !shown.leaving) ?? null;
}

export interface ToastTimer {
  /** A finger is on the toast: the time stops running. */
  pause: () => void;
  /** The finger let go: the time left runs on from where it stopped. */
  resume: () => void;
  /** The toast left some other way: the timer never fires. */
  cancel: () => void;
}

/** Calls `onDone` once `ms` of shown time has passed, not counting the time it was paused. */
export function startToastTimer(ms: number, onDone: () => void): ToastTimer {
  let left = ms;
  let since = Date.now();
  let over = false;
  let handle: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    handle = null;
    over = true;
    onDone();
  };
  handle = setTimeout(fire, left);
  return {
    cancel: () => {
      over = true;
      if (handle !== null) clearTimeout(handle);
      handle = null;
    },
    pause: () => {
      if (handle === null) return;
      clearTimeout(handle);
      handle = null;
      left = Math.max(0, left - (Date.now() - since));
    },
    resume: () => {
      if (over || handle !== null) return;
      since = Date.now();
      handle = setTimeout(fire, left);
    },
  };
}
