import { customerApi, FEEDBACK_PHOTO_LIMIT, type FeedbackCategory, type TripFeedbackStatus } from '@citius/backend/customer';
import { haptic } from '@citius/ui';
import { useMutation } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import { useEffect, useEffectEvent, useState } from 'react';

import { useCustomerSession } from '@/features/session/session';
import { useAppStore, useStoredValue } from '@/lib/app-store';
import { logEvent } from '@/lib/safe-log';
import { useSeed } from '@/specimens/use-specimen';
import { feedbackSample, sampleKey, sampleSender } from '@/specimens/feedback-seeds';

import { cardOf, draftKey, type FeedbackDraft, isUnsure, newDraft, photosLeft, readDraft, type Sending, settled, stageOf, tidied, withComment, withoutNewer } from './draft';
import { deletePhoto, keepPhoto } from './photo-files';
import type { PickedPhoto } from './photo-size';
import { sendPhoto } from './photo-upload';
import { pickPhotos } from './pick-photos';
import { checkFeedback, sendFeedback, type SendDeps } from './send';
import { sendingNow, showSending, useSending } from './sending';

/** The longest the words may take before the traveller is told they have not gone. */
const WORDS_WAIT_MS = 30_000;

const waitForWords = () => new Promise<void>((resolve) => setTimeout(resolve, WORDS_WAIT_MS));

/** The draft kept for this trip, if there is one, and a sample's own in a specimen build. */
function useKeptDraft(tripId: string) {
  const seed = useSeed();
  const key = sampleKey(tripId, seed) ?? draftKey(tripId);
  const [stored, , loaded] = useStoredValue<unknown>(key, null);
  return { kept: readDraft(stored) ?? feedbackSample(tripId, seed), key, loaded };
}

/**
 * Clears what is no longer needed, as soon as this is seen: the files of photos that arrived, or that
 * will never go. It runs after the page has changed, so no field is still being typed in, and wherever
 * the draft came to its end: a send, a late answer, a photo taken out, feedback given elsewhere.
 */
function useTidy(key: string, kept: FeedbackDraft | null, status: TripFeedbackStatus | undefined, sending: Sending | null) {
  const { live } = useAppStore();
  const tidy = kept && !sending ? tidied(settled(kept, status)) : null;
  const clear = useEffectEvent(() => {
    if (!tidy) return;
    void live.set(key, tidy.draft);
    for (const file of tidy.files) deletePhoto(file);
  });
  const due = tidy !== null;
  useEffect(() => {
    if (due) clear();
  }, [due]);
}

/** What the trip page shows of this trip's feedback. */
export function useFeedbackCard(tripId: string, status: TripFeedbackStatus | undefined) {
  const { kept, key } = useKeptDraft(tripId);
  const sending = useSending(tripId);
  useTidy(key, kept, status, sending);
  const card = cardOf(kept, status, sending);
  const elsewhere = kept !== null && settled(kept, status).words === 'elsewhere';
  return { card, elsewhere, left: card === 'photosLeft' && kept ? kept.photos.filter((photo) => !photo.sent).length : 0 };
}

/**
 * One trip's feedback form: the words and photos kept on this phone, and sending them. The draft is
 * written with every letter, so nothing typed is lost when a send fails or the app is closed.
 */
export function useFeedback(tripId: string, status: TripFeedbackStatus | undefined) {
  const { live } = useAppStore();
  const { online } = useCustomerSession();
  const seed = useSeed();
  const send = useMutation(customerApi.sendFeedback.ref);
  const { kept, key, loaded } = useKeptDraft(tripId);
  const sending = useSending(tripId);
  // Made once, as the form opens; it is kept with the first letter or photo.
  const [fresh] = useState(() => newDraft(randomUUID()));
  // False once the phone has been cleared (signed out): nothing is written back after that.
  const [here] = useState(() => live.fence());
  const [preparing, setPreparing] = useState(false);
  /** How many of the photos just chosen could not be opened. */
  const [unreadable, setUnreadable] = useState(0);
  const draft = kept ?? fresh;
  useTidy(key, kept, status, sending);

  // Null once the phone is cleared. Every write follows a read, so this one check covers both.
  const read = () => (here() ? (readDraft(live.snapshot(key)?.value) ?? draft) : null);
  const write = (next: FeedbackDraft) => {
    void live.set(key, next);
  };
  const change = (edit: (current: FeedbackDraft) => FeedbackDraft) => {
    const current = read();
    if (current) write(edit(current));
  };

  const run = async (job: (deps: SendDeps) => Promise<void>) => {
    const deps: SendDeps = {
      online: () => online,
      read,
      sendPhoto: (photo, number) => sendPhoto(tripId, photo, number),
      sendWords: (clientFeedbackId, comments) => send({ clientFeedbackId, comments, tripId }),
      show: (now) => showSending(tripId, now),
      wait: waitForWords,
      write,
      ...sampleSender(tripId, seed),
    };
    try {
      await job(deps);
    } catch (error) {
      logEvent('feedback.send-failed', error);
    }
  };

  /** A tap on Send or Try again. Only this sends anything new. */
  const start = async (only: string | null = null) => {
    if (sendingNow(tripId)) return;
    const current = read();
    if (!current) return;
    write(settled(current, status));
    // Citius takes no new words then, so there is only the lost answer to ask for.
    await run(isUnsure(current, status) ? checkFeedback : (deps) => sendFeedback(deps, only));
    const after = read();
    if (!after) return;
    haptic(after.words !== 'arrived' ? 'error' : photosLeft(after).length ? 'warning' : 'success');
  };

  // Citius has feedback and this phone may have sent it: ask, once, rather than guess.
  const unsure = loaded && isUnsure(draft, status);
  const check = useEffectEvent(() => {
    if (!sendingNow(tripId)) void run(checkFeedback);
  });
  useEffect(() => {
    if (unsure && online) check();
  }, [online, unsure]);

  const addPhoto = async (photo: PickedPhoto) => {
    const id = randomUUID();
    const name = await keepPhoto(photo, id);
    if (name === null) setUnreadable((count) => count + 1);
    else if (here()) change((current) => ({ ...current, photos: [...current.photos, { id, name, problem: null, sent: false }] }));
    else deletePhoto(name);
  };

  const addPhotos = async () => {
    const room = FEEDBACK_PHOTO_LIMIT - draft.photos.length;
    if (preparing || room <= 0) return;
    setPreparing(true);
    setUnreadable(0);
    try {
      const chosen = (await pickPhotos(room)).slice(0, room);
      // One after another: each is opened at full size, which a small phone has room for once.
      await chosen.reduce((before, photo) => before.then(() => addPhoto(photo)), Promise.resolve());
    } catch (error) {
      logEvent('feedback.photo-pick-failed', error);
      setUnreadable((count) => Math.max(1, count));
    }
    setPreparing(false);
  };

  const removePhoto = (id: string) => {
    const gone = read()?.photos.find((photo) => photo.id === id);
    if (!gone) return;
    change((current) => ({ ...current, photos: current.photos.filter((photo) => photo.id !== id) }));
    deletePhoto(gone.name);
  };

  return {
    addPhotos,
    draft: settled(draft, status),
    forgetNewer: () => change((current) => withoutNewer(settled(current, status))),
    loaded,
    preparing,
    removePhoto,
    send: start,
    sending,
    setComment: (category: FeedbackCategory, text: string) => change((current) => withComment(current, category, text)),
    stage: stageOf(draft, status, sending),
    unreadable,
    unsure,
  };
}

export type Feedback = ReturnType<typeof useFeedback>;
