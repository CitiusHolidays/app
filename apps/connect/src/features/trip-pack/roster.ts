import type { StatusPillProps } from '@citius/ui';

import { type BusTally, busMeter, type Meter } from '@/features/headcount/roster-groups';
import { formatDateRange } from '@/lib/dates';

import type { RosterEntry, TripPack } from './trip-pack';

export interface RosterGroup {
  /** The batch's departure window, "Travels 5 Nov – 10 Nov"; empty when the batch has no dates. */
  departure: string;
  entries: RosterEntry[];
  id: string;
  label: string;
  /** Travellers in the group who are counted (cancellations and drops are listed, not counted). */
  travelling: number;
}

/** "Travels 5 Nov – 10 Nov", or "" when the batch has no start date (packs saved before dates were kept). */
export function departureLine(batch: Pick<TripPack['batches'][number], 'travelEndDate' | 'travelStartDate'>) {
  const start = batch.travelStartDate?.trim() ?? '';
  return start ? `Travels ${formatDateRange(start, batch.travelEndDate?.trim() ?? '')}` : '';
}

/** The roster by travel batch, in the pack's batch order; travellers without a batch come last. */
export function groupRoster(pack: Pick<TripPack, 'batches' | 'roster'>): RosterGroup[] {
  const groups = pack.batches.map(
    (batch): Omit<RosterGroup, 'travelling'> => ({ departure: departureLine(batch), entries: [], id: batch.id, label: batch.label })
  );
  const byId = new Map(groups.map((group) => [group.id, group]));
  const loose: RosterEntry[] = [];
  for (const entry of pack.roster) {
    const group = byId.get(entry.batchId);
    if (group) group.entries.push(entry);
    else loose.push(entry);
  }
  if (loose.length > 0) groups.push({ departure: '', entries: loose, id: 'no-batch', label: 'No batch' });
  return groups
    .filter((group) => group.entries.length > 0)
    .map((group) => ({ ...group, travelling: group.entries.filter((entry) => entry.travelling).length }));
}

/** Calling status as a pill: done is good, no response needs a call back, the rest is pending. */
export function callingPill(status: string): StatusPillProps {
  const label = status.trim();
  if (label === 'Done') return { kind: 'good', label: 'Called' };
  if (label === 'No response') return { kind: 'attention', label: 'No response' };
  return { kind: 'neutral', label: label && label !== 'Pending' ? label : 'To call' };
}

/** Guest type and the document statuses, in that order: "VIP · Visa approved". */
export function rosterMeta(entry: RosterEntry) {
  const parts = [entry.guestType];
  if (entry.visaStatus) parts.push(`Visa ${entry.visaStatus.toLowerCase()}`);
  if (entry.passportStatus) parts.push(`Passport ${entry.passportStatus.toLowerCase()}`);
  if (!entry.travelling) parts.push('Not travelling');
  return parts.filter(Boolean).join(' · ');
}

/**
 * What the Trip tab's roster list draws: the lines above the groups, each batch's caption (its
 * count at today's headcount stop and status meter), and its travellers. Group and traveller items
 * are separate kinds, so the virtualized list recycles each into its own kind.
 */
export type TripRosterItem =
  | { kind: 'intro' }
  | { group: RosterGroup; kind: 'group'; meter: Meter | null; note: string | null; tally: BusTally }
  | {
      entry: RosterEntry;
      first: boolean;
      /** Marked here at today's current stop; null for someone not travelling (never counted). */
      here: boolean | null;
      kind: 'traveller';
      last: boolean;
    };

/**
 * The roster as one flat list, so it can be virtualized: the intro, then each batch as its caption
 * followed by its travellers. `present` is who is marked at today's current stop, or null until
 * today's headcount is read: captions then show no meter (no false 0) and rows are not yet marked.
 */
export function tripRosterItems(
  groups: readonly RosterGroup[],
  present: ReadonlySet<string> | null,
  note: (group: RosterGroup) => string | null
): TripRosterItem[] {
  const items: TripRosterItem[] = [{ kind: 'intro' }];
  for (const group of groups) {
    const here = present ? group.entries.filter((entry) => entry.travelling && present.has(entry.id)).length : 0;
    const tally: BusTally = { here, id: group.id, label: group.label, total: group.travelling };
    items.push({ group, kind: 'group', meter: present && group.travelling > 0 ? busMeter(here, group.travelling) : null, note: note(group), tally });
    group.entries.forEach((entry, index) => {
      items.push({
        entry,
        first: index === 0,
        here: entry.travelling ? (present?.has(entry.id) ?? false) : null,
        kind: 'traveller',
        last: index === group.entries.length - 1,
      });
    });
  }
  return items;
}

export const tripRosterKey = (item: TripRosterItem) =>
  item.kind === 'intro' ? 'intro' : item.kind === 'group' ? `group:${item.group.id}` : `traveller:${item.entry.id}`;

/** Intro, caption and traveller rows never share a recycled view: each kind is its own type. */
export const tripRosterItemType = (item: TripRosterItem) => item.kind;
