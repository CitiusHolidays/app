/**
 * A consent change for one child: on its way to the server, or refused. Each child has its own, so
 * saving one child's consent never clears another's spinner or hides another's failure.
 */
export type ConsentChange = { kind: 'saving' } | { kind: 'failed' };

/**
 * What one child's row shows. Convex holds a change made offline and sends it when the phone is
 * back online, so a change on its way while offline is `queued` (a calm note, nothing spinning),
 * and `sending` once the phone is online and the change is actually out; it ends when the server
 * answers.
 */
export function consentRow(change: ConsentChange | undefined, offline: boolean): 'idle' | 'queued' | 'sending' | 'failed' {
  if (!change) return 'idle';
  if (change.kind === 'failed') return 'failed';
  return offline ? 'queued' : 'sending';
}
