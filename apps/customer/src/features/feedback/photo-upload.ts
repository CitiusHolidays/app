import { FEEDBACK_PHOTO_PATH } from '@citius/backend/customer';

import { clients } from '@/lib/clients';
import { publicConfig } from '@/lib/env';
import { logEvent } from '@/lib/safe-log';

import type { DraftPhoto } from './draft';
import { uploadPhoto } from './photo-files';
import { photoProblem, type Problem } from './problems';

/** The longest one photo may take, its sign-in token included: about 700 KB at the pace of a 2G link. */
const PHOTO_WAIT_MS = 120_000;

/** A Convex token for the signed-in traveller: null when there is no sign-in, a throw when no answer came. */
async function freshToken() {
  const answer = await clients?.auth.convex.token({ fetchOptions: { throw: false } });
  const status = answer?.error?.status;
  if (answer?.error && status !== 401 && status !== 403) throw new TypeError('No token');
  return answer?.data?.token ?? null;
}

/** Sends one photo to Citius; null once it is there. A token that has run out is replaced once. */
export async function sendPhoto(tripId: string, photo: DraftPhoto, number: number): Promise<Problem | null> {
  if (!publicConfig.ok) return { code: 'network' };
  const url = `${publicConfig.siteUrl}${FEEDBACK_PHOTO_PATH}`;
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The upload can be stopped; the token's request cannot, so it is left behind.
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      stop.abort();
      reject(new TypeError('No answer in time'));
    }, PHOTO_WAIT_MS);
  });
  const once = async (): Promise<Problem | null> => {
    const token = await freshToken();
    // Came after the limit: nothing goes any more.
    if (stop.signal.aborted) return { code: 'network' };
    if (!token) return { code: 'signIn' };
    const headers = {
      Authorization: `Bearer ${token}`,
      'X-Feedback-Category': 'overall',
      'X-Feedback-Trip': tripId,
      'X-File-Name': encodeURIComponent(`photo-${number}.jpg`),
    };
    const answer = await uploadPhoto(photo.name, { headers, signal: stop.signal, url });
    return answer ? photoProblem(answer.status, answer.body) : { code: 'missing' };
  };
  const twice = async () => {
    const problem = await once();
    return problem?.code === 'signIn' ? once() : problem;
  };
  try {
    return await Promise.race([twice(), limit]);
  } catch (error) {
    logEvent('feedback.photo-failed', error);
    return { code: 'network' };
  } finally {
    clearTimeout(timer);
  }
}
