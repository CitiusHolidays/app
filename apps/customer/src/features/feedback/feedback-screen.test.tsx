import type { TripDetail } from '@citius/backend/customer';
import { createMemoryStore, LiveStore } from '@citius/data';
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react-native';
import { ConvexError } from 'convex/values';
import { AccessibilityInfo, Alert, Dimensions, Share, StyleSheet } from 'react-native';

import { seedDetail } from '@/specimens/seed';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { FeedbackCard } from './card';
import { draftKey, newDraft, readDraft } from './draft';
import { deletePhoto } from './photo-files';
import { FeedbackScreen } from './screen';
import { useFeedback } from './use-feedback';
import * as fieldInSight from './use-field-in-sight';

const mockSend = jest.fn();
const mockPhoto = jest.fn();
const mockPick = jest.fn();
let mockLive: LiveStore;
let mockIds = 0;

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: () => true, push: jest.fn() }, useFocusEffect: jest.fn(), useNavigation: () => ({}) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${(mockIds += 1)}` }));
jest.mock('convex/react', () => ({ useMutation: () => mockSend }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/app-store', () => {
  const { useLiveValue } = jest.requireActual('@citius/data');
  return { useAppStore: () => ({ live: mockLive }), useStoredValue: (key: string, initial: unknown) => useLiveValue(mockLive, key, initial) };
});
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: true, offline: false, online: true }) }));
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'off' }));
jest.mock('./photo-files', () => ({ deletePhoto: jest.fn(), keepPhoto: async (_photo: unknown, id: string) => `${id}.jpg`, photoUri: (name: string) => name }));
jest.mock('./photo-upload', () => ({ sendPhoto: (...args: unknown[]) => mockPhoto(...args) }));
jest.mock('./pick-photos', () => ({ pickPhotos: (room: number) => mockPick(room) }));

const NOW = new Date(2026, 11, 9).getTime();
const KEY = draftKey('trip-bali');

function detail(state?: 'closed' | 'open' | 'sent'): TripDetail {
  const seed = seedDetail('seed-bali', NOW)!;
  return { ...seed, feedback: state && { closesAt: null, state }, trip: { ...seed.trip, tripId: 'trip-bali' } };
}

const kept = () => readDraft(mockLive.snapshot(KEY)?.value);
const box = (name: string) => screen.getByLabelText(name);
const press = (name: RegExp | string) => fireEvent.press(screen.getByRole('button', { name }));

async function open(state: 'closed' | 'open' | 'sent' = 'open') {
  await renderWithTheme(<FeedbackScreen detail={detail(state)} />);
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  mockLive = new LiveStore(createMemoryStore());
  mockSend.mockReset().mockResolvedValue({ photoCount: 0, success: true });
  mockPhoto.mockReset().mockResolvedValue(null);
  mockPick.mockReset().mockResolvedValue([]);
});

describe('the feedback form', () => {
  it('asks the website’s six questions with its privacy words', async () => {
    await open();
    for (const label of ['The whole trip', 'Places and timings', 'Hotels', 'Food', 'What you liked', 'What to improve']) expect(box(label)).toBeOnTheScreen();
    expect(screen.getByText('Your feedback goes to the Citius team. Do not add passports or private contact details. You will not be signed up for promotional emails.')).toBeOnTheScreen();
  });

  it('wants one answer before it sends', async () => {
    await open();
    await press('Send feedback');
    expect(screen.getByText('Answer at least one question.')).toBeOnTheScreen();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('keeps words that failed to go, and finds them with the same id after a restart', async () => {
    mockSend.mockRejectedValue(new TypeError('no connection'));
    await open();
    await fireEvent.changeText(box('Food'), 'Good breakfast');
    await press('Send feedback');
    expect(await screen.findByText('Not sent')).toBeOnTheScreen();
    const { clientFeedbackId } = mockSend.mock.calls[0]![0];
    await screen.unmount();

    mockSend.mockResolvedValue({ photoCount: 0, success: true });
    await open();
    expect(box('Food').props.value).toBe('Good breakfast');
    await press('Try again');
    expect(await screen.findByText('1 answer sent')).toBeOnTheScreen();
    expect(mockSend.mock.calls[1]![0]).toMatchObject({ clientFeedbackId, comments: { food: 'Good breakfast', hotel: '' }, tripId: 'trip-bali' });
  });

  it.each([
    ['no answer came', new TypeError('Network request failed'), null],
    ['the sign-in could not be checked', new ConvexError('UNAUTHORIZED'), 'We could not check your sign-in. Wait a moment, then try again.'],
    ['the trip is not theirs', new ConvexError('FEEDBACK_NOT_YOURS'), 'Only travellers on this trip can send feedback, from their own account.'],
    ['Citius gives its own reason', new ConvexError('Too many tries. Wait a minute.'), 'Too many tries. Wait a minute.'],
    ['it has closed meanwhile', new ConvexError('FEEDBACK_CLOSED'), 'Feedback has closed. Your answers can’t be sent.'],
  ])('says once that the answers are saved, to the eye and the ear, when %s', async (_name, error, why) => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    say.mockClear();
    mockSend.mockRejectedValue(error);
    await open();
    await fireEvent.changeText(box('Food'), 'Good breakfast');
    await press('Send feedback');
    expect(await screen.findByText('Your answers are saved on this phone.')).toBeOnTheScreen();
    if (why) expect(screen.getByText(why)).toBeOnTheScreen();
    expect(kept()?.comments.food).toBe('Good breakfast');
    expect(say.mock.calls.at(-1)).toEqual([['Not sent.', why, 'Your answers are saved on this phone.'].filter(Boolean).join(' ')]);
  });

  it('says that the answers have arrived while the photos go', async () => {
    let arrive: (problem: null) => void = () => undefined;
    mockPick.mockResolvedValue([{ uri: 'file:///1.heic' }]);
    mockPhoto.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    await open();
    await fireEvent.changeText(box('Food'), 'Good breakfast');
    await press('Add photos');
    await waitFor(() => expect(kept()?.photos).toHaveLength(1));
    await press('Send feedback');
    expect(await screen.findByText('Sending photo 1 of 1')).toBeOnTheScreen();
    expect(screen.getByText('Answers sent')).toBeOnTheScreen();
    await act(async () => arrive(null));
  });

  it('cannot be sent again, or changed, while it is on its way', async () => {
    let arrive: () => void = () => undefined;
    mockSend.mockReturnValue(new Promise<void>((resolve) => (arrive = resolve)));
    await open();
    await fireEvent.changeText(box('Places and timings'), 'Calm');
    await press('Send feedback');
    expect(await screen.findByText('Sending your answers')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Send feedback' })).toBeNull();
    expect(box('Places and timings').props.editable).toBe(false);
    await act(async () => arrive());
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Thank you, Asha')).toBeOnTheScreen();
  });

  it('takes up to eight photos, then offers no more, and lets one be taken out', async () => {
    mockPick.mockResolvedValue(Array.from({ length: 9 }, (_, at) => ({ uri: `file:///${at}.heic` })));
    await open();
    await press('Add photos');
    await waitFor(() => expect(kept()?.photos).toHaveLength(8));
    expect(mockPick).toHaveBeenCalledWith(8);
    expect(screen.queryByRole('button', { name: 'Add photos' })).toBeNull();
    await press('Remove photo 3');
    expect(kept()?.photos).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Add photos' })).toBeOnTheScreen();
  });

  it('tries again only the photo that failed', async () => {
    mockPick.mockResolvedValue([{ uri: 'file:///1.heic' }, { uri: 'file:///2.heic' }]);
    mockPhoto.mockResolvedValueOnce(null).mockResolvedValueOnce({ code: 'network' });
    await open();
    await fireEvent.changeText(box('Places and timings'), 'Calm');
    await press('Add photos');
    await waitFor(() => expect(kept()?.photos).toHaveLength(2));
    await press('Send feedback');
    expect(await screen.findByText('1 photo was not sent')).toBeOnTheScreen();
    const failed = kept()!.photos[1]!.id;
    await press('Photo 2 was not sent. Try again');
    expect(await screen.findByText('1 answer and 2 photos sent')).toBeOnTheScreen();
    expect(mockPhoto).toHaveBeenCalledTimes(3);
    expect(mockPhoto.mock.calls[2]![1]).toMatchObject({ id: failed });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('says it is closed, with the words still there and nothing to press but back', async () => {
    mockSend.mockRejectedValue(new ConvexError('FEEDBACK_CLOSED'));
    await open();
    await fireEvent.changeText(box('Places and timings'), 'Calm');
    await press('Send feedback');
    expect(await screen.findByText('Feedback has closed. Your answers can’t be sent.')).toBeOnTheScreen();
    await screen.rerender(themed(<FeedbackScreen detail={detail('closed')} />));
    expect(box('Places and timings').props.value).toBe('Calm');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to trip' })).toBeOnTheScreen();
  });

  it('draws the dark theme alone', async () => {
    await renderWithTheme(<FeedbackScreen detail={detail('open')} />, darkTheme);
    await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
    expect(lightColoursDrawn()).toEqual([]);
  });
});

/** A draft an earlier run of the app left on the phone. */
const leave = (draft: Partial<ReturnType<typeof newDraft>>) => mockLive.set(KEY, { ...newDraft('one'), ...draft });
const said = (words: Partial<ReturnType<typeof newDraft>['comments']>) => ({ ...newDraft('x').comments, ...words });
const waiting = (id: string, sent = false) => ({ id, name: `${id}.jpg`, problem: null, sent });

const PHOTOS_REMOVED = 'Your photos were removed from this app. They are still in your phone’s photos.';

describe('words Citius does not have', () => {
  beforeEach(() => {
    jest.mocked(deletePhoto).mockClear();
    mockSend.mockImplementation(async ({ comments }) => {
      if (comments.hotel) throw new ConvexError('FEEDBACK_ALREADY_SENT');
    });
  });

  it('says which version Citius has, and keeps the newer words to copy or remove', async () => {
    await leave({ asked: [said({ overall: 'Calm' })], comments: said({ hotel: 'The lift was broken', overall: 'Calm' }), problem: { code: 'network' } });
    await open();
    await press('Try again');
    expect(await screen.findByText('Some answers were not sent')).toBeOnTheScreen();
    expect(screen.getByText('The lift was broken').props.selectable).toBe(true);
    expect(screen.getByText('Citius has no answer here.')).toBeOnTheScreen();
    expect(screen.queryByText('Calm')).toBeNull();

    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await press('Copy or share');
    expect(share).toHaveBeenCalledWith({ message: 'Hotels\nThe lift was broken' });

    // Still there on opening again, until they are removed.
    await screen.unmount();
    await open('sent');
    expect(screen.getByText('The lift was broken')).toBeOnTheScreen();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await press('Remove answers');
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    expect(screen.queryByText('The lift was broken')).toBeNull();
    expect(screen.getByText('1 answer sent')).toBeOnTheScreen();
  });

  it('asks Citius on opening when an answer was lost, and finds the words were its own', async () => {
    await leave({ asked: [said({ overall: 'Calm' })], comments: said({ overall: 'Calm' }) });
    await open('sent');
    expect(await screen.findByText('1 answer sent')).toBeOnTheScreen();
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('sends nothing on opening that was not sent before: later words and photos wait for a tap', async () => {
    await leave({ asked: [said({ overall: 'Calm' })], comments: said({ hotel: 'half a tho', overall: 'Calm' }), photos: [waiting('a')] });
    await open('sent');
    expect(await screen.findByText('1 photo was not sent')).toBeOnTheScreen();
    expect(screen.getByText('half a tho')).toBeOnTheScreen();
    expect(mockSend.mock.calls.map(([{ comments }]) => comments)).toEqual([said({ overall: 'Calm' })]);
    expect(mockPhoto).not.toHaveBeenCalled();
    await press('Photo 1 was not sent. Try again');
    await waitFor(() => expect(mockPhoto).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['as they were sent', said({ overall: 'Calm' }), true],
    ['changed since', said({ hotel: 'half a tho', overall: 'Calm' }), false],
  ])('beside a photo that is left, says that the answers were sent only when they are all there: %s', async (_name, comments, all) => {
    await leave({ answered: 1, asked: [said({ overall: 'Calm' })], comments, photos: [waiting('a')], words: 'arrived' });
    await open('sent');
    expect(await screen.findByText('1 photo was not sent')).toBeOnTheScreen();
    expect(screen.queryAllByText('Answers sent')).toHaveLength(all ? 1 : 0);
    expect(screen.queryAllByText('Some answers were not sent')).toHaveLength(all ? 0 : 1);
    expect(screen.queryAllByText('Citius has your first answers. Later changes can’t be added.')).toHaveLength(all ? 0 : 1);
  });

  it('only asks again on Try again while it is not known, and sends no photo with it', async () => {
    mockSend.mockRejectedValueOnce(new TypeError('dropped'));
    await leave({ asked: [said({ overall: 'Calm' })], comments: said({ hotel: 'half a tho', overall: 'Calm' }), photos: [waiting('a')] });
    await open('sent');
    await screen.findByText('Not checked yet');
    await press('Try again');
    expect(await screen.findByText('1 photo was not sent')).toBeOnTheScreen();
    expect(mockSend.mock.calls.map(([{ comments }]) => comments.hotel)).toEqual(['', '']);
    expect(mockPhoto).not.toHaveBeenCalled();
  });

  it('asks Citius on opening, and finds they never arrived and it was given elsewhere', async () => {
    mockSend.mockRejectedValue(new ConvexError('FEEDBACK_ALREADY_SENT'));
    await leave({ asked: [said({ overall: 'Calm' })], comments: said({ overall: 'Calm' }), photos: [waiting('a')] });
    await open('sent');
    expect(await screen.findByText('Already sent')).toBeOnTheScreen();
    expect(screen.getByText('Calm')).toBeOnTheScreen();
    expect(screen.getByText(PHOTOS_REMOVED)).toBeOnTheScreen();
    await waitFor(() => expect(deletePhoto).toHaveBeenCalledWith('a.jpg'));
    // Said still once the files have gone, and on opening again.
    expect(screen.getByText(PHOTOS_REMOVED)).toBeOnTheScreen();
    await screen.unmount();
    await open('sent');
    expect(screen.getByText(PHOTOS_REMOVED)).toBeOnTheScreen();
  });

  it('says nothing of photos on “Already sent” when none were chosen', async () => {
    await leave({ comments: said({ overall: 'Calm' }) });
    await open('sent');
    expect(screen.getByText('Already sent')).toBeOnTheScreen();
    expect(screen.queryByText(PHOTOS_REMOVED)).toBeNull();
  });

  it('says it could not check, once, and tells VoiceOver what the card says', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    say.mockClear();
    mockSend.mockRejectedValue(new TypeError('dropped'));
    await leave({ asked: [said({ overall: 'Calm' })], comments: said({ overall: 'Calm' }) });
    await open('sent');
    expect(await screen.findByText('Not checked yet')).toBeOnTheScreen();
    expect(box('The whole trip').props).toMatchObject({ editable: false, value: 'Calm' });
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(say.mock.calls.at(-1)).toEqual(['Not checked yet. Citius has feedback from you. We don’t know yet if it has these answers.']);
    expect(say.mock.calls.flat().join()).not.toContain('Not sent');
  });
});

describe('what stays on the phone', () => {
  beforeEach(() => jest.mocked(deletePhoto).mockClear());

  it('deletes the files once the photos have arrived', async () => {
    await leave({ comments: said({ food: 'Good' }), photos: [waiting('a'), waiting('b')] });
    await open();
    await press('Send feedback');
    expect(await screen.findByText('1 answer and 2 photos sent')).toBeOnTheScreen();
    await waitFor(() => expect(jest.mocked(deletePhoto).mock.calls.flat()).toEqual(['a.jpg', 'b.jpg']));
    expect(kept()?.comments.food).toBe('');
  });

  it('deletes those that arrived when the refused one is taken out', async () => {
    await leave({ answered: 1, asked: [said({ food: 'Good' })], comments: said({ food: 'Good' }), photos: [waiting('a', true), { ...waiting('b'), problem: { code: 'tooLarge' } }], words: 'arrived' });
    await open('sent');
    await press('Remove photo 2');
    await waitFor(() => expect(jest.mocked(deletePhoto).mock.calls.flat().sort()).toEqual(['a.jpg', 'b.jpg']));
  });

  it('deletes them from the trip page alone when the feedback came from another phone', async () => {
    await leave({ comments: said({ food: 'Good' }), photos: [waiting('a')] });
    await renderWithTheme(<FeedbackCard detail={detail('sent')} />);
    expect(await screen.findByText('Your answers were not sent')).toBeOnTheScreen();
    await waitFor(() => expect(deletePhoto).toHaveBeenCalledWith('a.jpg'));
    expect(kept()?.comments.food).toBe('Good');
  });

  it('sends once when it is pressed twice before the page has changed', async () => {
    await leave({ comments: said({ food: 'Good' }) });
    const { result } = await renderHook(() => useFeedback('trip-bali', { closesAt: null, state: 'open' }));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      await Promise.all([result.current.send(), result.current.send()]);
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('writes nothing after signing out while it was sending', async () => {
    let arrive: () => void = () => undefined;
    mockSend.mockReturnValue(new Promise<void>((resolve) => (arrive = resolve)));
    await leave({ comments: said({ food: 'Good' }), photos: [waiting('a')] });
    const { result } = await renderHook(() => useFeedback('trip-bali', { closesAt: null, state: 'open' }));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      const sending = result.current.send();
      await mockLive.wipe();
      arrive();
      await sending;
    });
    expect(kept()).toBeNull();
    expect(mockPhoto).not.toHaveBeenCalled();
  });
});

it('ends the page where the Send button begins, so nothing that scrolls it leaves a field behind the button', async () => {
  const usual = Dimensions.get('window');
  Dimensions.set({ window: { ...usual, fontScale: 1 } });
  await open();
  const foot = StyleSheet.flatten(screen.getByTestId('feedback-foot').props.style);
  expect(foot.position).toBeUndefined();
  // Only its fade, over its first piece, lies on the page.
  expect(-foot.marginTop).toBe(foot.paddingTop);
  await act(async () => Dimensions.set({ window: usual }));
});

it('tells the page about every letter, so it goes with the field again', async () => {
  const sight = { inset: 0, onDrag: jest.fn(), onDrop: jest.fn(), onField: jest.fn(), onLeave: jest.fn(), onRoom: jest.fn(), onStill: jest.fn(), onType: jest.fn(), room: null };
  const spy = jest.spyOn(fieldInSight, 'useFieldInSight').mockReturnValue(sight);
  await open();
  expect(sight.onType).not.toHaveBeenCalled();
  await fireEvent.changeText(box('Places and timings'), 'Calm');
  expect(sight.onType).toHaveBeenCalledTimes(1);
  // And about a finger on it, and a scroll that has ended.
  const page = screen.getByTestId('feedback-form');
  await fireEvent(page, 'scrollBeginDrag');
  expect(sight.onDrag).toHaveBeenCalledTimes(1);
  await fireEvent(page, 'scrollEndDrag');
  expect(sight.onDrop).toHaveBeenCalledTimes(1);
  // Android can take a touch away without a word: the next one, on a field too, says the last finger is gone.
  await fireEvent(box('Places and timings'), 'touchStart');
  expect(sight.onDrop).toHaveBeenCalledTimes(2);
  await fireEvent(page, 'momentumScrollEnd');
  expect(sight.onStill).toHaveBeenCalledTimes(1);
  spy.mockRestore();
});

it('keeps the bar’s title to the place alone at a large text size, where the question does not fit', async () => {
  const usual = Dimensions.get('window');
  Dimensions.set({ window: { ...usual, fontScale: 2, width: 360 } });
  await open();
  expect(screen.getByText('Bali', { includeHiddenElements: true })).toBeTruthy();
  await act(async () => Dimensions.set({ window: usual }));
});

describe('feedback on the trip page', () => {
  it.each([undefined, 'closed'] as const)('draws nothing when it is %s', async (state) => {
    await renderWithTheme(<FeedbackCard detail={detail(state)} />);
    expect((screen.toJSON() as { children: unknown[] | null }).children ?? []).toEqual([]);
  });

  it('asks while open, and only says sent afterwards', async () => {
    await renderWithTheme(<FeedbackCard detail={detail('open')} />);
    expect(screen.getByRole('button', { name: 'How was Bali? Give feedback' })).toBeOnTheScreen();
    await screen.rerender(themed(<FeedbackCard detail={detail('sent')} />));
    expect(screen.getByText('Feedback sent')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
