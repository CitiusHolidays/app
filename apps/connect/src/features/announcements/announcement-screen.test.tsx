import { type AppTheme, staffThemes } from '@citius/ui';
import type { KeyValueStore } from '@citius/data';
import { fireEvent, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { Share, StyleSheet } from 'react-native';

import AnnouncementDetail from '@/app/announcement/[id]';
import { syncedAt } from '@/features/field-sync/fixtures';
import { announcementPush } from '@/features/field-sync/pushes';
import { enqueuePush, type FieldPush, type SyncItem } from '@/features/field-sync/queue';
import { savePack } from '@/features/trip-pack/pack-store';
import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { AppStoreProvider } from '@/lib/app-store';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme } from '@/test/render';

import { announcementsKey, createAnnouncement } from './announcements';

let mockStore: KeyValueStore;
const mockPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: 0, tourManagers, travellers });
const mockJobCard = commandCenter.jobCard;
const mockSync = { discard: jest.fn(), enqueue: jest.fn(), items: [] as SyncItem[], retry: jest.fn() };
const mockParams: { id: string; trip?: string } = { id: 'ann_1' };

jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => mockSync }));
jest.mock('@/features/trips/trips-context', () => ({ useTrips: () => ({ pack: mockPack, selected: mockJobCard, trips: [mockJobCard] }) }));
jest.mock('@/features/gate/session', () => ({ useStaff: () => ({ name: 'Test Tour Manager', roles: ['Tour Manager'], staffId: 'staff_1' }) }));
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }));

const announcement = createAnnouncement({ audience: { batchId: 'tb_1', kind: 'batch' }, body: 'Bus at 8:15', id: 'ann_1', now: 100, pack: mockPack });

/** Another trip on this phone, not the one selected on Today. */
const otherPack = { ...mockPack, destination: 'Goa', expiresAt: Number.MAX_SAFE_INTEGER, jobCardId: 'jc_other', jobCode: 'JC-OTHER' };
const otherAnnouncement = createAnnouncement({ audience: { kind: 'trip' }, body: 'Ferry at noon', id: 'ann_2', now: 200, pack: otherPack });

async function renderDetail(theme?: AppTheme) {
  return renderWithTheme(
    <AppStoreProvider fallback={null}>
      <AnnouncementDetail />
    </AppStoreProvider>,
    theme
  );
}

describe('announcement detail', () => {
  beforeEach(async () => {
    mockStore = jest.requireActual('@citius/data').createMemoryStore();
    await mockStore.setJSON(announcementsKey(mockPack.jobCardId), [announcement]);
    await mockStore.setJSON(announcementsKey(otherPack.jobCardId), [otherAnnouncement]);
    mockSync.enqueue.mockReset();
    mockSync.items = [];
    mockParams.id = 'ann_1';
    delete mockParams.trip;
  });

  it('shows whether the office has the announcement, and sends the checklist when it changes', async () => {
    const [queued] = enqueuePush([], announcementPush(announcement), 'staff_1', 100);
    if (!queued) throw new Error('no item');
    mockSync.items = [queued];
    await renderDetail();
    expect(await screen.findByLabelText('Waiting to sync')).toBeOnTheScreen();

    mockSync.items = [syncedAt(queued, Date.now())];
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Zed Example' }));
    expect(screen.getByLabelText(/^Synced to office \d{2}:\d{2}$/)).toBeOnTheScreen();
    const push = mockSync.enqueue.mock.calls.at(-1)?.[0] as FieldPush;
    expect(push.args).toMatchObject({ clientAnnouncementId: 'ann_1', seenByTravellerIds: ['t_1'], travelBatchId: 'tb_1' });
  });

  it('opens an announcement from another trip than the one selected, with that trip’s names and label', async () => {
    await savePack(mockStore, otherPack);
    mockParams.id = 'ann_2';
    mockParams.trip = otherPack.jobCardId;
    await renderDetail();
    expect(await screen.findByText('Ferry at noon')).toBeOnTheScreen();
    expect(await screen.findByRole('checkbox', { name: 'Asha Example' })).toBeOnTheScreen();

    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    await fireEvent.press(screen.getByRole('button', { name: 'Share again' }));
    expect(share.mock.calls[0]?.[0]).toMatchObject({ message: expect.stringMatching(/^JC-OTHER Goa · To your group/) });
    share.mockRestore();
  });

  it('finds an announcement from a link without its trip by searching every trip on the phone', async () => {
    mockParams.id = 'ann_2';
    await renderDetail();
    expect(await screen.findByText('Ferry at noon')).toBeOnTheScreen();
    // No saved pack for that trip: the checklist says the names are not here, not that they left.
    expect(screen.getAllByRole('checkbox', { name: 'Name not on this phone' }).length).toBeGreaterThan(0);
  });

  it('says the announcement is not on this phone only once every trip has been searched', async () => {
    mockParams.id = 'ann_gone';
    await renderDetail();
    expect(await screen.findByLabelText('This message is not on this phone.')).toBeOnTheScreen();
  });

  it('says so when the audience had nobody in it, instead of an empty checklist', async () => {
    const nobody = { ...announcement, acknowledgedIds: [], id: 'ann_3', recipientIds: [] };
    await mockStore.setJSON(announcementsKey(mockPack.jobCardId), [nobody]);
    mockParams.id = 'ann_3';
    await renderDetail();
    expect(await screen.findByLabelText('No travellers in this audience, so there is nobody to tick.')).toBeOnTheScreen();
    expect(screen.queryByText(/Tick each traveller/)).not.toBeOnTheScreen();
  });

  it('shows the message as a sent bubble, with its sender and when it went out (pick 28)', async () => {
    await renderDetail();
    expect(await screen.findByLabelText(/^Bus at 8:15\. From Test Tour Manager · \d{1,2} \w{3}, \d{2}:\d{2}$/)).toBeOnTheScreen();
    expect(screen.getByText('Test Tour Manager')).toBeOnTheScreen();
  });

  it.each([staffThemes.light, staffThemes.dark])('draws the bubble in the main action by day and the quieter fill at night, its words at 4.5:1 ($scheme)', async (theme) => {
    await renderDetail(theme);
    await screen.findByLabelText(/^Bus at 8:15\. From/);
    const words = screen.getByText('Bus at 8:15');
    expect(StyleSheet.flatten(words.parent!.props.style).backgroundColor).toBe(theme.scheme === 'dark' ? theme.color.fill : theme.color.action);
    expect(faintWords(theme)).toEqual([]);
  });

  it('counts on the tick bar, one tick a recipient, with the headcount buzzes and a success on the last', async () => {
    const both = { ...announcement, recipientIds: ['t_1', 't_2'] };
    await mockStore.setJSON(announcementsKey(mockPack.jobCardId), [both]);
    await renderDetail();
    const selection = jest.mocked(Haptics.selectionAsync);
    const notification = jest.mocked(Haptics.notificationAsync);
    selection.mockClear();
    notification.mockClear();
    // The answer, and the tick bar inside it.
    const said = (count: number) => screen.getAllByLabelText(`${count} of 2 have seen it`);
    expect(await screen.findAllByLabelText('0 of 2 have seen it')).toHaveLength(2);

    const [first, second] = screen.getAllByRole('checkbox');
    if (!first || !second) throw new Error('no rows');
    await fireEvent.press(first);
    expect(said(1)).toHaveLength(2);
    expect(selection).toHaveBeenCalledTimes(1);
    expect(notification).not.toHaveBeenCalled();
    expect(screen.queryByTestId('everyone-seal', { includeHiddenElements: true })).toBeNull();

    await fireEvent.press(second);
    expect(said(2)).toHaveLength(2);
    expect(selection).toHaveBeenCalledTimes(1);
    expect(notification).toHaveBeenCalledTimes(1);
    expect(notification).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
    expect(screen.getByTestId('everyone-seal', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2);
    expect(screen.getAllByText('Seen')).toHaveLength(2);
  });

  it('sets the words on the baseline of the number, beside the seal', async () => {
    await mockStore.setJSON(announcementsKey(mockPack.jobCardId), [{ ...announcement, acknowledgedIds: announcement.recipientIds }]);
    await renderDetail();
    const words = await screen.findByTestId('count-words', { includeHiddenElements: true });
    // Laid out foot to foot (a baseline row cannot see the rolling number's), then raised, as on Headcount.
    const row = words.parent;
    if (!row) throw new Error('no row');
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({ alignItems: 'flex-end' });
    expect(StyleSheet.flatten(words.props.style).paddingBottom).toBeGreaterThan(0);
    expect(screen.getByTestId('everyone-seal', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderDetail(darkTheme);
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
