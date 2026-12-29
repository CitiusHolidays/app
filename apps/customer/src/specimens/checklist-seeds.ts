import type { ChecklistItem, TripDetail } from '@citius/backend/customer';

type Item = [id: string, title: string, note: string | null, due: number | null, state?: ChecklistItem['state']];

const OWN: Item[] = [
  ['briefing', 'Read the trip briefing', 'Your group, hotels and coaches.', -1],
  ['pack', 'Pack for cold evenings', 'Warm layers and comfortable shoes.', 2],
  ['airport', 'Check your airport reporting time', 'Citius puts it in Updates before you fly.', 11],
];
const CITIUS: Item[] = [
  ['passport', 'Passport', null, -6, 'done'],
  ['visa', 'Visa', null, 5, 'not_needed'],
  ['tickets', 'Ticket', null, 7, 'done'],
  ['insurance', 'Travel insurance', null, 7, 'done'],
];
const CHILD: Item[] = [
  ['pack', 'Pack for Mira', 'Warm layers and any medicine.', 2],
  ['school', 'Pack Mira’s school ID', null, 11, 'done'],
];
const CHILD_CITIUS: Item[] = [
  ['passport', 'Passport', 'Citius still needs the original.', -2],
  ['visa', 'Visa', 'Starts when the passport is in.', 5],
  ['tickets', 'Ticket', null, 7, 'done'],
  ['insurance', 'Travel insurance', null, 7],
];
const SOURCE: Partial<Record<string, ChecklistItem['source']>> = { passport: 'passport', tickets: 'ticket', visa: 'visa' };

/** The example checklists, by example trip: one half done, one all done. Any other example trip has none. */
export function seedChecklist(tripId: string, day: (offset: number) => string): Pick<TripDetail, 'checklist'> {
  if (tripId !== 'seed-ready' && tripId !== 'seed-ready-done') return {};
  const done = tripId === 'seed-ready-done';
  const rows = (items: Item[], kind: ChecklistItem['kind'], travellerId: string) =>
    items.map(([id, title, note, due, state = 'todo']): ChecklistItem => {
      const source = kind === 'citius' ? SOURCE[id] : undefined;
      return { dueDate: due === null ? null : day(due), id, kind, note, state: done && state === 'todo' ? 'done' : state, title, travellerId, updatedAt: null, ...(source ? { source } : {}) };
    });
  return { checklist: [...rows(OWN, 'traveller', 'me'), ...rows(CITIUS, 'citius', 'me'), ...rows(CHILD, 'traveller', 'minor-0'), ...rows(CHILD_CITIUS, 'citius', 'minor-0')] };
}
