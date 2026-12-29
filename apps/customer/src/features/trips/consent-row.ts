import type { ConsentState } from '@citius/backend/customer';

export type ConsentAction = 'granted' | 'withdrawn';

/**
 * A consent choice for one child: on its way to the server, refused or never sent (`failed`), or sent without an answer,
 * so the server may hold it (`unanswered`). Each child has its own, so one child's choice never touches another's.
 */
export interface ConsentChange {
  action: ConsentAction;
  kind: 'sending' | 'failed' | 'unanswered';
}

/** The server already holds the choice, whatever became of its answer. */
export const isHeld = (change: ConsentChange | undefined, consent: ConsentState) => change?.action === consent;

/** What one child's row shows. The server's state wins over a choice that says the same. */
export function consentRow(change: ConsentChange | undefined, consent: ConsentState): 'idle' | ConsentChange['kind'] {
  return !change || isHeld(change, consent) ? 'idle' : change.kind;
}
