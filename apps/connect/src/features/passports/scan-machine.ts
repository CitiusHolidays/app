export type ScanState =
  | { kind: 'loading' }
  // `quality`: a small preview on screen while the full scan loads ('preview'), the full scan
  // ('full'), or the preview kept because the full scan failed ('previewOnly').
  | { aspect?: number; kind: 'image'; previewUri?: string; quality: 'full' | 'preview' | 'previewOnly'; uri: string }
  | { kind: 'pdf'; uri: string }
  | { kind: 'other' | 'pdfUnsupported' }
  | { kind: 'hidden' }
  | { kind: 'problem'; problem: string };

/**
 * One viewer of a scan. Every open is numbered and carries one `openId`, which ties all of its
 * server reads to one audit row; an answer for any other open is dropped.
 *
 * - `waiting`: the open is not reading now (offline, or no traveller). It reads once it can.
 *   `attempt` counts its reads: 0 before the first, more after the connection was lost mid-read.
 * - `reading`: the read is in flight. On screen: the skeleton, or the preview while the full scan
 *   loads.
 * - `shown`: the open is over and its outcome is on screen: the scan, or why it is not there.
 * - `hidden`: the app left the foreground, which ends the open. Only `again` reads it afresh.
 *
 * A read in flight carries on when the phone reports the connection gone. If Convex then fails
 * it ("connection lost": it never resends an action), the open waits and reads again, with the
 * same `openId`, once the server can be reached: the server joins that read to the open's audit
 * row. At most `MAX_RESUMES` times per open; after that the problem shows, with "Try again".
 */
export type ScanMachine =
  | { attempt: number; open: number; openId: string; phase: 'waiting' }
  | { attempt: number; open: number; openId: string; phase: 'reading'; view: ScanState }
  | { open: number; phase: 'shown'; view: ScanState }
  | { open: number; phase: 'hidden' };

/** How many times one open reads again after Convex lost the connection mid-read. */
export const MAX_RESUMES = 3;

export type ScanEvent =
  /** The open's read is sent. */
  | { open: number; type: 'start' }
  /** What the open's read has so far: a preview while the full scan loads, or its final outcome. */
  | { final: boolean; open: number; type: 'show'; view: ScanState }
  /** The connection dropped under the open's read, so the read failed. `problem` shows if the open gives up. */
  | { open: number; problem: string; type: 'lost' }
  /** The app left the foreground (or the app switcher took a snapshot). */
  | { type: 'left' }
  /** The person asks for the scan again: a new open, with a new `openId`, and a new audited read. */
  | { openId: string; type: 'again' }
  /** The native PDF view could not open the file that is on screen. */
  | { problem: string; type: 'pdfFailed' };

/** The first open of the viewer, with its `openId`. */
export const initialScan = (openId: string): ScanMachine => ({ attempt: 0, open: 0, openId, phase: 'waiting' });

export function scanReducer(state: ScanMachine, event: ScanEvent): ScanMachine {
  switch (event.type) {
    case 'start':
      return state.phase === 'waiting' && state.open === event.open ? { ...state, phase: 'reading', view: { kind: 'loading' } } : state;
    case 'show':
      if (state.phase !== 'reading' || state.open !== event.open) return state;
      return event.final ? { open: state.open, phase: 'shown', view: event.view } : { ...state, view: event.view };
    case 'lost':
      if (state.phase !== 'reading' || state.open !== event.open) return state;
      return state.attempt < MAX_RESUMES
        ? { attempt: state.attempt + 1, open: state.open, openId: state.openId, phase: 'waiting' }
        : { open: state.open, phase: 'shown', view: { kind: 'problem', problem: event.problem } };
    case 'left':
      // Nothing is on screen before the first read starts, so there is nothing to hide. An open
      // waiting to read again was already loading, so it ends like any other.
      return state.phase === 'waiting' && state.attempt === 0 ? state : { open: state.open, phase: 'hidden' };
    case 'again':
      return { attempt: 0, open: state.open + 1, openId: event.openId, phase: 'waiting' };
    case 'pdfFailed':
      return state.phase === 'shown' && state.view.kind === 'pdf'
        ? { open: state.open, phase: 'shown', view: { kind: 'problem', problem: event.problem } }
        : state;
  }
}

/** The read to run now, if any: one per attempt of an open. */
export type ScanRead = { attempt: number; open: number; openId: string };

/**
 * The read the screen should be running. A read in flight keeps going whatever the connection
 * does; a waiting open reads only when the server can be reached.
 */
export function scanRead(state: ScanMachine, canReachServer: boolean): ScanRead | null {
  if (state.phase === 'reading' || (state.phase === 'waiting' && canReachServer)) {
    return { attempt: state.attempt, open: state.open, openId: state.openId };
  }
  return null;
}

/** What the screen shows for the machine's state. */
export function scanView(state: ScanMachine): ScanState {
  switch (state.phase) {
    case 'waiting':
      return { kind: 'loading' };
    case 'hidden':
      return { kind: 'hidden' };
    default:
      return state.view;
  }
}
