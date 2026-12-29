/** One bus at the current stop: who is marked here out of who is travelling in it. */
export interface BusTally {
  /** The batch id; '' for travellers the office has not put on a bus. */
  id: string;
  label: string;
  here: number;
  total: number;
}

/** Shown for travellers without a bus. */
export const NO_BUS = 'No bus';

/**
 * A bus's status meter (board pick 22): three segments like a signal meter. None lit: nobody is
 * marked. One: some. Two: half or more. Three: everyone, which is also the only "all" tone.
 */
export interface Meter {
  lit: 0 | 1 | 2 | 3;
  tone: 'none' | 'some' | 'all';
}

export function busMeter(here: number, total: number): Meter {
  if (total <= 0 || here <= 0) return { lit: 0, tone: 'none' };
  if (here >= total) return { lit: 3, tone: 'all' };
  return { lit: here * 2 >= total ? 2 : 1, tone: 'some' };
}

/**
 * A bus's caption on the Trip tab's roster, one line (mockup A): "B01 · 160 travellers · 9 here",
 * "… · all here" once everyone is, and without a meter (today's count not read yet) only how many
 * travel, so it never shows a false 0.
 */
export function rosterCaption(tally: Pick<BusTally, 'here' | 'label' | 'total'>, meter: Meter | null) {
  if (tally.total <= 0) return `${tally.label} · Nobody travelling`;
  const travellers = `${tally.label} · ${tally.total} ${tally.total === 1 ? 'traveller' : 'travellers'}`;
  if (!meter) return travellers;
  return `${travellers} · ${meter.tone === 'all' ? 'all' : tally.here} here`;
}
