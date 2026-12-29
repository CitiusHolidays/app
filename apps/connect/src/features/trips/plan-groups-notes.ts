import type { TripContact } from '@/features/trip-pack/trip-pack';

import { travellingGroups, whoNames, type PlanPack } from './plan-groups-names';

/** Whose reporting note it is. A tour manager's note is for their own coaches, never for all by default. */

/** Packs without a roster (sample text) hold one group: every note in them is for it. */
export type NotePack = Pick<PlanPack, 'contacts' | 'reportingNotes'> & Partial<Pick<PlanPack, 'batches' | 'roster'>>;
type Note = NonNullable<PlanPack['reportingNotes']>[number];

export interface ReportingNote {
  /** Every group has this same note, so its times are everyone's. */
  shared: boolean;
  /** The note, with its groups' names when it is not everyone's; null when nobody can tell whose it is. */
  text: string | null;
}

const NONE: ReportingNote = { shared: false, text: null };
const ROLE = 'Tour manager';
/** More different notes than this are a list, not a line. */
const MOST_NOTES = 2;

/**
 * The notes of a pack saved without `reportingNotes`, matched by the coaches each contact names
 * ("Tour manager · Bus 1"). Null when that cannot tell whose they are: one person on several coaches
 * carries their notes as one text, and two coaches can share a label.
 */
function contactNotes(contacts: readonly TripContact[], labels: ReadonlyMap<string, string>): Note[] | null {
  const found: Note[] = [];
  const idsByLabel = new Map<string, string[]>();
  for (const [id, label] of labels) idsByLabel.set(label, [...(idsByLabel.get(label) ?? []), id]);
  for (const { note, role } of contacts) {
    const text = note?.trim();
    if (!text || !role.startsWith(ROLE)) continue;
    const names = role.slice(ROLE.length).replace(/^\s*·\s*/, '').trim();
    // A label can hold a comma itself, so the whole text is tried as one coach first.
    const coaches = idsByLabel.has(names) ? [names] : names.split(', ');
    const ids = coaches.flatMap((label) => idsByLabel.get(label) ?? []);
    if (ids.length > 1 || (coaches.length > 1 && ids.length > 0)) return null;
    // A coach the pack does not list is another manager's.
    if (!names || ids.length === 1) found.push({ batchId: ids[0] ?? null, text });
  }
  return found;
}

export function reportingNote({ batches, contacts, reportingNotes, roster }: NotePack): ReportingNote {
  if (!batches || !roster) {
    const texts = new Set(contacts.flatMap(({ note, role }) => (role.startsWith(ROLE) && note?.trim() ? [note.trim()] : [])));
    return texts.size === 1 ? { shared: true, text: [...texts][0]! } : NONE;
  }
  const labels = new Map(roster.filter((entry) => entry.batchId).map((entry) => [entry.batchId, entry.batchLabel]));
  for (const { id, label } of batches) labels.set(id, label);
  const notes = reportingNotes ?? contactNotes(contacts, labels);
  if (!notes) return NONE;

  const { groups, noBus } = travellingGroups({ batches, roster });
  const textsFor = (id: string | null) => new Set(notes.filter((note) => note.batchId === null || note.batchId === id).map((note) => note.text));
  const everyone = [...groups.map((group) => textsFor(group.id)), ...(noBus || groups.length === 0 ? [textsFor(null)] : [])];
  const texts = [...new Set(everyone.flatMap((own) => [...own]))];
  if (texts.length === 1 && everyone.every((own) => own.size === 1)) return { shared: true, text: texts[0]! };
  if (texts.length === 0 || texts.length > MOST_NOTES) return NONE;
  // With one group there is nobody to tell apart, so the notes stand without a name.
  if (everyone.length === 1) return { shared: false, text: texts.join(' · ') };
  const named = texts.map((text) => `${whoNames({ groups: groups.filter((group) => textsFor(group.id).has(text)), noBus: noBus && textsFor(null).has(text) })}: ${text}`);
  return { shared: false, text: named.join(' · ') };
}
