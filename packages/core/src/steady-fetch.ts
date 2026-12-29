import type { Dated } from "./session-guard";

/**
 * How long each request may go unanswered before another is sent beside it; the last one repeats.
 * It grows so that a network slower than the first wait still gets its answer in.
 */
export const PATIENCE_MS = [20_000, 40_000, 80_000] as const;
/** After the phone comes back online, how long before an unanswered request is sent again. */
export const RETURN_MS = 1_000;

/** Reads that may be sent twice. Not every GET may: opening an email link uses the link up. */
const REPEATABLE = ['/get-session', '/convex/token'];

const connection = { online: true, returned: new Set<() => void>() };

/** Tells requests under way what the phone reports about its connection. */
export function reportConnection(online: boolean) {
  const back = online && !connection.online;
  connection.online = online;
  if (back) connection.returned.forEach((listener) => listener());
}

/**
 * `fetch` for the auth client. Android puts no time limit on a request, so one sent as the network
 * changes can wait for ever, and everything after it waits too. Here a read that is not answered is
 * sent again beside the first, and the first answer counts. The first request is never given up, so
 * a slow network answers exactly as soon as it would have. At most two are under way at once:
 * Android sends no more than five to one server and holds back the rest.
 */
export const steadyFetch: typeof fetch = (input, init) => {
  const path = String(input instanceof Request ? input.url : input).split('?')[0]!;
  const { era } = (init ?? {}) as Dated;
  if (init?.signal?.aborted || era?.aborted) return Promise.reject(new Error('The request was cancelled'));
  // Without a cookie nobody is signed in, and there is nothing to wait for.
  const signedIn = new Headers(init?.headers).has('cookie');
  if ((init?.method ?? 'GET') !== 'GET' || !signedIn || !REPEATABLE.some((end) => path.endsWith(end))) return fetch(input, init);

  return new Promise<Response>((resolve, reject) => {
    const requests = new Set<AbortController>();
    let spare: AbortController | null = null;
    let sent = 0;
    let timer: ReturnType<typeof setTimeout>;

    const send = () => {
      const request = new AbortController();
      requests.add(request);
      return { answer: fetch(input, { ...init, signal: request.signal }), request };
    };
    const abandon = (request: AbortController) => {
      requests.delete(request);
      request.abort();
    };
    const settle = (kept?: AbortController) => {
      clearTimeout(timer);
      connection.returned.delete(onReturn);
      era?.removeEventListener('abort', cancel);
      requests.forEach((request) => request !== kept && abandon(request));
    };
    const sendSpare = () => {
      // Offline there is nothing to send on; `onReturn` takes over.
      if (!connection.online) return;
      if (spare) abandon(spare);
      const { answer, request } = send();
      spare = request;
      answer.then(
        (response) => {
          // A server in trouble has not answered: the first request may still.
          if (!requests.has(request) || response.status >= 500) return;
          settle(request);
          resolve(response);
        },
        () => undefined
      );
      wait(PATIENCE_MS[Math.min(++sent, PATIENCE_MS.length - 1)]!);
    };
    const wait = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(sendSpare, ms);
    };
    const onReturn = () => {
      sent = 0;
      wait(RETURN_MS);
    };

    const cancel = () => {
      settle();
      reject(new Error('The request was cancelled'));
    };
    // Stays for the kept request's body, which is read after its answer.
    init?.signal?.addEventListener('abort', cancel);
    era?.addEventListener('abort', cancel);
    connection.returned.add(onReturn);
    const first = send();
    first.answer.then(
      (response) => {
        if (!requests.has(first.request)) return;
        settle(first.request);
        resolve(response);
      },
      (error: unknown) => {
        if (!requests.has(first.request)) return;
        settle();
        reject(error);
      }
    );
    wait(PATIENCE_MS[0]);
  });
};
