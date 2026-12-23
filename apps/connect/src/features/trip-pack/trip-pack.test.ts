import type { CommandCenter, OfficeAnnouncement, StaffLocalContact, StaffTripPlan, TravellerRow } from '@citius/backend';
import { createMemoryStore } from '@citius/data';

import { buildTripPack, contactKey, freshnessLabel, isPackExpired, packExpiresAt, TRIP_PACK_TTL_DAYS, TRIP_PACK_VERSION } from './trip-pack';
import { batches, commandCenter, tourManagers, travellers } from './fixtures';
import { loadPack, savePack } from './pack-store';

const SAVED_AT = new Date(2026, 10, 6, 7, 12).getTime();

function build(complete = true) {
  return buildTripPack({ batches, commandCenter, complete, savedAt: SAVED_AT, tourManagers, travellers });
}

describe('buildTripPack', () => {
  it('keeps the destination photo so the trip card opens on it offline, and null when there is none', () => {
    const bali = { path: '/images/event-photo-booth/bali.webp', placeholder: 'UjHoE?t6V@oKL4NHn~fP?dRlaxj@x^ayaya#' };
    expect(buildTripPack({ batches, commandCenter: { ...commandCenter, destinationCover: bali }, complete: true, savedAt: SAVED_AT, tourManagers, travellers }).cover).toEqual(bali);
    expect(build().cover).toBeNull();
  });

  it('keeps only roster fields: name, batch, guest type, calling status, phone and status words', () => {
    const pack = build();
    const asha = pack.roster.find((entry) => entry.id === 't_2');
    expect(asha).toEqual({
      batchId: 'tb_1',
      batchLabel: 'Bus 1',
      callingStatus: 'Done',
      guestType: 'VIP',
      id: 't_2',
      name: 'Asha Example',
      passportStatus: 'Received',
      phone: '+919000000000',
      travelling: true,
      visaStatus: 'Approved',
    });
  });

  it('never stores passport files, expiry dates, email or finance data', () => {
    const serialized = JSON.stringify(build());
    for (const forbidden of ['hasPassportScan', 'passportExpiryDate', '2030-01-01', 'someone@example.test', 'balanceAmount', 'invoices']) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('orders the roster by batch, then name, and marks cancellations as not travelling', () => {
    const pack = build();
    expect(pack.roster.map((entry) => entry.name)).toEqual(['Asha Example', 'Zed Example', 'Bina Example', 'Chand Example']);
    expect(pack.roster.find((entry) => entry.id === 't_4')?.travelling).toBe(false);
  });

  it('keeps the frozen itinerary text as the schedule', () => {
    expect(build().schedule).toEqual({ itineraryText: 'Day 1: Arrive Denpasar.\nDay 2: Ubud tour.', proposalCode: 'PR-TEST-1' });
  });

  it('lists active tour managers with phones, then the office owners', () => {
    expect(build().contacts).toEqual([
      { name: 'Test Tour Manager', note: 'Lobby at 07:30', phone: '+919000000009', role: 'Tour manager · Bus 1' },
      { name: 'Ops Person', role: 'Operations' },
      { name: 'Ticketing Person', role: 'Ticketing' },
    ]);
  });

  it('records whether every roster and contact page was loaded', () => {
    expect(build().complete).toBe(true);
    expect(build(false).complete).toBe(false);
  });

  it('labels batches by reference, sorted, with their travel dates', () => {
    expect(build().batches).toEqual([
      { id: 'tb_1', label: 'Bus 1', travelEndDate: '2026-11-10', travelStartDate: '2026-11-05' },
      { id: 'tb_2', label: 'Bus 2', travelEndDate: '2026-11-11', travelStartDate: '2026-11-06' },
    ]);
  });

  it("keeps only the batches with travellers in the tour manager's group, which the server narrows the roster to", () => {
    const extra = [...batches, { ...batches[0]!, batchReference: 'Bus 3', id: 'tb_3' }];
    const onlyBus1 = travellers.filter((row) => row.travelBatchId === 'tb_1');
    const pack = buildTripPack({ batches: extra, commandCenter, complete: true, savedAt: SAVED_AT, tourManagers, travellers: onlyBus1 });
    expect(pack.batches.map((batch) => batch.id)).toEqual(['tb_1']);
    expect(pack.roster.map((entry) => entry.id).sort()).toEqual(['t_1', 't_2']);
    // A contact for another batch still names it.
    const other = buildTripPack({
      batches: extra,
      commandCenter,
      complete: true,
      savedAt: SAVED_AT,
      tourManagers: [{ ...tourManagers[0]!, name: 'Other Manager', travelBatchId: 'tb_3' }],
      travellers: onlyBus1,
    });
    expect(other.contacts[0]?.role).toBe('Tour manager · Bus 3');
  });
});

describe('buildTripPack labels and contacts', () => {
  it('drops the Job Card code from batch names that repeat it', () => {
    const named = batches.map((batch) => ({ ...batch, batchReference: `${commandCenter.jobCard.jobCode} / ${batch.batchCode}` }));
    const pack = buildTripPack({ batches: named, commandCenter, complete: true, savedAt: SAVED_AT, tourManagers, travellers });
    expect(pack.batches.map((batch) => batch.label)).toEqual(['B1', 'B2']);
    expect(pack.roster.find((entry) => entry.id === 't_2')?.batchLabel).toBe('B1');
  });

  it('lists a tour manager assigned to several batches once', () => {
    const twice = [
      ...tourManagers,
      { ...tourManagers[0]!, id: 'tm_3', reportingInstructions: 'Lobby at 07:30', travelBatchId: 'tb_2' },
    ];
    const pack = buildTripPack({ batches, commandCenter, complete: true, savedAt: SAVED_AT, tourManagers: twice, travellers });
    expect(pack.contacts.filter((contact) => contact.name === 'Test Tour Manager')).toEqual([
      { name: 'Test Tour Manager', note: 'Lobby at 07:30', phone: '+919000000009', role: 'Tour manager · Bus 1, Bus 2' },
    ]);
  });

  it('gives every contact its own stable key, even one person holding two office roles', () => {
    const sameOwner = { ...commandCenter, jobCard: { ...commandCenter.jobCard, ticketingOwnerName: commandCenter.jobCard.operationsOwnerName } };
    const namesake = { ...tourManagers[0]!, id: 'tm_4', phone: '+91 90000 00010', travelBatchId: 'tb_2' };
    const pack = buildTripPack({ batches, commandCenter: sameOwner, complete: true, savedAt: SAVED_AT, tourManagers: [...tourManagers, namesake], travellers });
    const keys = pack.contacts.map(contactKey);
    expect(new Set(keys).size).toBe(pack.contacts.length);
    expect(pack.contacts.map(contactKey)).toEqual(keys);
    expect(contactKey(pack.contacts[0]!)).toBe(contactKey({ ...pack.contacts[0]! }));
  });
});

describe('trip pack TTL', () => {
  it(`expires ${TRIP_PACK_TTL_DAYS} days after the end of the trip's last day`, () => {
    const expiresAt = packExpiresAt({ savedAt: SAVED_AT, travelEndDate: '2026-11-10' });
    expect(new Date(expiresAt)).toEqual(new Date(2026, 10, 18, 0, 0, 0, 0));
    expect(isPackExpired({ expiresAt }, new Date(2026, 10, 17, 23, 59).getTime())).toBe(false);
    expect(isPackExpired({ expiresAt }, new Date(2026, 10, 18, 0, 0).getTime())).toBe(true);
  });

  it('falls back to 7 days after saving when the end date is missing or malformed', () => {
    expect(packExpiresAt({ savedAt: SAVED_AT, travelEndDate: '' })).toBe(SAVED_AT + 7 * 86_400_000);
    expect(packExpiresAt({ savedAt: SAVED_AT, travelEndDate: '10/11/2026' })).toBe(SAVED_AT + 7 * 86_400_000);
  });
});

describe('freshnessLabel', () => {
  // The test runner's own locale is en-US, like a US phone: the label must not follow it.
  const format = { timeZone: undefined };
  it('shows the time alone when saved today', () => {
    expect(freshnessLabel(SAVED_AT, new Date(2026, 10, 6, 15, 0).getTime(), format)).toBe('Saved, updated 07:12');
  });
  it('adds the date when saved on an earlier day', () => {
    expect(freshnessLabel(SAVED_AT, new Date(2026, 10, 7, 9, 0).getTime(), format)).toBe('Saved, updated 6 Nov, 07:12');
  });
});

describe('day plans and minors in the saved trip', () => {
  const plans: StaffTripPlan[] = [
    { content: 'Day 1: Arrive.', groupCode: null, title: 'Bali', travelBatchId: null, updatedAt: 1, version: 4 },
    {
      changeNote: null,
      content: 'Day 1: Arrive late.',
      days: [{ date: '2026-11-05', day: 1, stops: [{ endTime: null, id: 's_1', mapPlace: null, meetingPoint: 'Lobby', note: null, place: 'Arrive late', time: '21:00' }], title: null }],
      groupCode: 'B2',
      scope: 'group',
      title: 'Bali',
      travelBatchId: 'tb_2',
      updatedAt: 2,
      version: 1,
    },
  ];
  const from = (center: CommandCenter, rows: TravellerRow[] = travellers) =>
    buildTripPack({ batches, commandCenter: center, complete: true, savedAt: SAVED_AT, tourManagers, travellers: rows });
  const reopened = async (pack: unknown) => {
    const store = createMemoryStore();
    await store.setJSON('pack:jc_test_1', pack);
    return loadPack(store, 'jc_test_1', SAVED_AT);
  };

  it('still has every plan after it is saved and read back', async () => {
    const store = createMemoryStore();
    await savePack(store, from({ ...commandCenter, plans }));
    expect((await loadPack(store, 'jc_test_1', SAVED_AT))?.plans).toStrictEqual(plans);
  });

  it('keeps that no plan is published apart from a server that does not say', () => {
    expect(from({ ...commandCenter, plans: [] }).plans).toEqual([]);
    expect(from(commandCenter)).not.toHaveProperty('plans');
  });

  it('adds no field when the server sends none', () => {
    const roster = from(commandCenter).roster;
    expect(Object.keys(roster[0]!).sort()).toEqual(['batchId', 'batchLabel', 'callingStatus', 'guestType', 'id', 'name', 'passportStatus', 'phone', 'travelling', 'visaStatus']);
  });

  it('opens a trip the app in the stores saved, exactly as it was', async () => {
    // Written out, not built, so it stays what that app saved.
    const saved = {
      batches: [{ id: 'tb_1', label: 'Bus 1', travelEndDate: '2026-11-10', travelStartDate: '2026-11-05' }],
      clientName: 'Example Cement Dealers',
      complete: true,
      contacts: [{ name: 'Ops Person', role: 'Operations' }],
      cover: null,
      destination: 'Bali',
      expiresAt: SAVED_AT + 1,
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
      version: 3,
    };
    expect(TRIP_PACK_VERSION).toBe(3);
    expect(await reopened(saved)).toStrictEqual(saved);
  });

  it('keeps a minor’s guardians by name, and nothing about age or guardians for anyone else', async () => {
    const guardian = { email: 'parent@example.test', fullName: 'Asha Example', id: 't_2', phone: '+91 90000 00002' };
    const answers: Record<string, Partial<TravellerRow> & Record<string, unknown>> = {
      t_1: { dateOfBirth: '2016-01-01', guardians: [guardian], isMinor: true },
      t_2: { guardians: [], isMinor: false },
      t_3: { guardians: [guardian], isMinor: null },
      t_4: { isMinor: true },
    };
    const pack = await reopened(from(commandCenter, travellers.map((row) => ({ ...row, ...answers[row.id] }))));
    const kept = Object.fromEntries(pack!.roster.map(({ guardians, id, isMinor }) => [id, { guardians, isMinor }]));
    expect(kept).toEqual({ t_1: { guardians: [{ fullName: 'Asha Example', id: 't_2' }], isMinor: true }, t_2: {}, t_3: {}, t_4: { isMinor: true } });
    for (const forbidden of ['parent@example.test', '90000 00002', '919000000002', '2016-01-01']) expect(JSON.stringify(pack)).not.toContain(forbidden);
  });

  it('drops plan fields the app does not name', () => {
    const extra = [{ ...plans[1]!, draftedBy: 'Ops Person' }];
    expect(from({ ...commandCenter, plans: extra }).plans).toStrictEqual([plans[1]]);
  });
});

describe('office messages in the saved trip', () => {
  const message: OfficeAnnouncement = { authorName: 'Ops Person', body: 'Bring a hat.', groupCode: 'B1', id: 'a_1', recipientCount: 2, sharedAt: 1 };
  const from = (officeAnnouncements?: OfficeAnnouncement[]) =>
    buildTripPack({ batches, commandCenter: { ...commandCenter, officeAnnouncements }, complete: true, savedAt: SAVED_AT, tourManagers, travellers });

  it('keeps them by name, in the server’s order, after the trip is saved and read back', async () => {
    const store = createMemoryStore();
    const extra = { ...message, authorEmail: 'ops@example.test', id: 'a_2' };
    await savePack(store, from([extra, message]));
    expect((await loadPack(store, 'jc_test_1', SAVED_AT))?.officeMessages).toStrictEqual([{ ...message, id: 'a_2' }, message]);
  });

  it('adds no field when the server sends none', () => {
    expect(from()).not.toHaveProperty('officeMessages');
  });

  it('deletes them with the trip, 7 days after its end', async () => {
    const store = createMemoryStore();
    await savePack(store, from([message]));
    expect(await loadPack(store, 'jc_test_1', new Date(2026, 10, 17, 23, 59).getTime())).not.toBeNull();
    expect(await loadPack(store, 'jc_test_1', new Date(2026, 10, 18).getTime())).toBeNull();
    expect(await store.keys('')).toEqual([]);
  });
});

describe('whose reporting note it is, in the saved trip', () => {
  const row = (id: string, travelBatchId: string | null, reportingInstructions: string) => ({ ...tourManagers[0]!, id, reportingInstructions, travelBatchId });
  const notes = (rows: typeof tourManagers) =>
    buildTripPack({ batches, commandCenter, complete: true, savedAt: SAVED_AT, tourManagers: rows, travellers }).reportingNotes;

  it('keeps one manager’s note for each of their coaches, apart', async () => {
    const rows = [row('a', 'tb_1', 'Lobby at 09:00'), row('b', 'tb_2', ' Lobby at 07:15 '), row('c', null, 'Bring the list')];
    const expected = [{ batchId: 'tb_1', text: 'Lobby at 09:00' }, { batchId: 'tb_2', text: 'Lobby at 07:15' }, { batchId: null, text: 'Bring the list' }];
    expect(notes(rows)).toStrictEqual(expected);
    const store = createMemoryStore();
    await savePack(store, buildTripPack({ batches, commandCenter, complete: true, savedAt: SAVED_AT, tourManagers: rows, travellers }));
    expect((await loadPack(store, 'jc_test_1', SAVED_AT))?.reportingNotes).toStrictEqual(expected);
  });

  it('leaves out released managers and empty notes', () => {
    expect(notes([{ ...row('a', 'tb_1', 'Lobby at 09:00'), status: 'Released' }, row('b', 'tb_2', '  ')])).toEqual([]);
  });

  it('opens a trip saved before the field, without adding it', async () => {
    const { reportingNotes: _notes, ...older } = build();
    const store = createMemoryStore();
    await store.setJSON('pack:jc_test_1', older);
    expect(TRIP_PACK_VERSION).toBe(3);
    expect(await loadPack(store, 'jc_test_1', SAVED_AT)).toStrictEqual(older);
  });
});

describe('local contacts in the saved trip', () => {
  const guide: StaffLocalContact = { id: 'lc_1', name: 'Bilal Sample', phone: '+91 90000 11111', role: 'Guide', shownToTravellers: true };
  const from = (localContacts?: StaffLocalContact[]) =>
    buildTripPack({ batches, commandCenter: { ...commandCenter, localContacts }, complete: true, savedAt: SAVED_AT, tourManagers, travellers });

  it('keeps them by name after the trip is saved and read back, with a number the phone can dial', async () => {
    const store = createMemoryStore();
    const extra = { ...guide, email: 'guide@example.test', id: 'lc_2', shownToTravellers: false };
    await savePack(store, from([guide, extra]));
    expect((await loadPack(store, 'jc_test_1', SAVED_AT))?.localContacts).toStrictEqual([
      { ...guide, phone: '+919000011111' },
      { ...guide, id: 'lc_2', phone: '+919000011111', shownToTravellers: false },
    ]);
  });

  it('adds no field when the server sends none, and still opens a trip saved without them', async () => {
    const saved = from();
    expect(saved).not.toHaveProperty('localContacts');
    const store = createMemoryStore();
    await store.setJSON('pack:jc_test_1', saved);
    expect(await loadPack(store, 'jc_test_1', SAVED_AT)).toStrictEqual(saved);
  });
});
