import type { CommandCenter } from '@citius/backend';
import { createMemoryStore } from '@citius/data';

import { batches, commandCenter, tourManagers, travellers } from './fixtures';
import { loadPack } from './pack-store';
import { buildTripPack, TRIP_PACK_VERSION, type TripPack } from './trip-pack';

const SAVED_AT = new Date(2026, 10, 6, 7, 12).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A pack as the app in the stores writes it, before the server sent day plans, local contacts, office
 * announcements, minors or a photo's focus. Written out, not built, so it stays what that app saved.
 */
const SAVED_BY_TODAYS_APP = {
  batches: [{ id: 'tb_1', label: 'Bus 1', travelEndDate: '2026-11-10', travelStartDate: '2026-11-05' }],
  clientName: 'Example Cement Dealers',
  complete: true,
  contacts: [{ name: 'Ops Person', role: 'Operations' }],
  cover: { path: '/gallery/bali.webp', placeholder: 'L00000' },
  destination: 'Bali',
  expiresAt: SAVED_AT + 11 * DAY_MS,
  jobCardId: 'jc_test_1',
  jobCode: 'JC-TEST-001',
  roster: [
    { batchId: 'tb_1', batchLabel: 'Bus 1', callingStatus: 'Done', guestType: 'VIP', id: 't_2', name: 'Asha Example', passportStatus: 'Received', phone: '+919000000000', travelling: true, visaStatus: 'Approved' },
  ],
  savedAt: SAVED_AT,
  schedule: { itineraryText: 'Day 1: Arrive Denpasar.', proposalCode: 'PR-TEST-1' },
  status: 'On Tour',
  travelEndDate: '2026-11-10',
  travelStartDate: '2026-11-05',
  version: 3 as const,
} satisfies TripPack;

const build = (center: CommandCenter, rows = travellers) =>
  buildTripPack({ batches, commandCenter: center, complete: true, savedAt: SAVED_AT, tourManagers, travellers: rows });

describe('new server fields and the saved trip', () => {
  it('still opens the trip today’s app saved, offline after an update', async () => {
    // A new version would delete the saved trip of a tour manager who updates and then goes offline.
    expect(TRIP_PACK_VERSION).toBe(3);
    const store = createMemoryStore();
    await store.setJSON('pack:jc_test_1', SAVED_BY_TODAYS_APP);
    expect(await loadPack(store, 'jc_test_1', SAVED_AT)).toEqual(SAVED_BY_TODAYS_APP);
  });

  it('builds the same trip from a server with the new fields as from one without', () => {
    const plan = { content: 'Day 1: Arrive.', title: 'Bali', updatedAt: 1, version: 1 };
    const newer = build(
      {
        ...commandCenter,
        localContacts: [{ id: 'lc_1', name: 'Bina Example', phone: '+91 90000 00000', role: 'Guide', shownToTravellers: true }],
        officeAnnouncements: [{ authorName: 'Ops Person', body: 'Bring a hat.', groupCode: null, id: 'a_1', recipientCount: 3, sharedAt: 1 }],
        plans: [{ ...plan, groupCode: null, travelBatchId: null }],
      },
      travellers.map((row) => ({ ...row, guardians: [], isMinor: null }))
    );
    // Later work may keep more of the answer; what the app reads today must not change.
    expect(newer).toMatchObject(build(commandCenter));
  });
});
