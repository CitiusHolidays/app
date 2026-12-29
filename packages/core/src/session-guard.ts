import type { expoClient } from "@better-auth/expo/client";

import { failReads, forgetWrites } from "./steady-keychain";

/** Marks a request with the time on this phone it belongs to; aborted once the phone is cleared or someone signs in. */
export interface Dated {
  era?: AbortSignal;
}

let era = new AbortController();
/** Clearings under way. Until they end, no request may belong to the phone. */
const clearings = new Set<Promise<void>>();
/** Answers being saved to the phone right now. */
const saving = new Set<Promise<void>>();
/** Sign-ins being saved. A request made meanwhile waits, or it would still carry the last person's cookie. */
const signIns = new Set<Promise<void>>();

const settled = (work: Iterable<Promise<void>>) => Promise.allSettled([...work]);

/** How long answers being saved may hold up what waits for them. */
const SAVE_LIMIT_MS = 5_000;

/** How long deleting the session may take before sign-out goes on without it. */
const CLEAR_LIMIT_MS = 10_000;

/** Whether `work` ended within the limit; a failure is passed on. */
async function within(work: Promise<unknown>, ms: number) {
  let limit: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => (limit = setTimeout(() => resolve(false), ms)));
  try {
    return await Promise.race([work.then(() => true), late]);
  } finally {
    clearTimeout(limit);
  }
}

/** Waits for answers being saved; past the limit, whatever keychain read holds them up is given up. */
async function finished(saves: Set<Promise<void>>) {
  if (saves.size === 0 || (await within(settled(saves), SAVE_LIMIT_MS))) return;
  failReads();
  // The keychain puts its own limit on writes, so these end now.
  await settled(saves);
}

/**
 * Drops every session, token and sign-out request made until now: it is not sent again, and an
 * answer still to come saves nothing. Resolves once answers already being saved are finished,
 * or given up after a few seconds.
 */
export async function dropAuthRequests() {
  era.abort();
  if (clearings.size === 0) era = new AbortController();
  await finished(saving);
}

/**
 * Runs `clear`, which deletes the session on this phone, with no request able to put it back. A
 * keychain that does not answer holds this up for a limited time, so signing out always ends.
 */
export function clearWithoutRequests(clear: () => Promise<void>): Promise<void> {
  const run = async () => {
    try {
      await dropAuthRequests();
      await finished(signIns);
      // A read from before now is of no use, and one that hangs would hold up every later one.
      failReads();
      forgetWrites();
      await within(clear(), CLEAR_LIMIT_MS);
    } finally {
      clearings.delete(clearing);
      if (clearings.size === 0) era = new AbortController();
    }
  };
  // Counted as under way before it starts, so requests are held off from this moment.
  const clearing: Promise<void> = Promise.resolve().then(run);
  clearings.add(clearing);
  era.abort();
  return clearing;
}

/** Requests that belong to whoever is signed in when they are made. */
const DATED = ["/get-session", "/convex/token", "/sign-out"];
const isDated = (url: string) => DATED.some((end) => url.split("?")[0]!.endsWith(end));

type ExpoPlugin = ReturnType<typeof expoClient>;
type ClientStore = Parameters<ExpoPlugin["getActions"]>[1];

/**
 * Better Auth's Expo plugin saves the cookie and session of every answer, whoever is signed in by
 * then. This lets it save only what still belongs to the phone: see `dropAuthRequests`. A sign-in
 * waits for a clearing to end, and drops the requests of whoever was signed in before; requests made
 * while it is saved wait for it.
 */
export function guardSession(plugin: ExpoPlugin): ExpoPlugin {
  let store: ClientStore | undefined;
  const getActions: ExpoPlugin["getActions"] = (fetch, clientStore) => {
    store = clientStore;
    return plugin.getActions(fetch, clientStore);
  };
  const fetchPlugins = plugin.fetchPlugins.map((expo) => ({
    ...expo,
    hooks: {
      ...expo.hooks,
      onSuccess: async (context: Parameters<typeof expo.hooks.onSuccess>[0]) => {
        const { era: belongs } = context.request as Dated;
        const signsIn = !belongs && (context.response.headers.get("set-cookie") ?? "").includes("session_token=");
        const save = async () => {
          if (signsIn) await dropAuthRequests();
          await expo.hooks.onSuccess(context);
          // An email link's answer says who signed in; the apps need not wait for the next request.
          const { session, user } = (context.data ?? {}) as { session?: unknown; user?: unknown };
          const atom = store?.atoms.session;
          if (signsIn && session && user) atom?.set({ ...atom.get(), data: { session, user }, error: null, isPending: false });
        };
        const check = () => {
          if (belongs?.aborted) throw new Error("The session this answer belongs to has ended");
        };
        if (signsIn) await settled(clearings);
        check();
        const saved = save();
        const under = signsIn ? signIns : saving;
        under.add(saved);
        await saved.finally(() => under.delete(saved));
        check();
      },
    },
    init: async (url: string, options: Parameters<typeof expo.init>[1]) => {
      // Every request first reads the cookie, behind any answer still being saved.
      if (isDated(url)) await settled(signIns);
      else await finished(saving);
      const dated: Dated = isDated(url) ? { era: era.signal } : {};
      return expo.init(url, { ...options, ...dated });
    },
  }));
  return { ...plugin, fetchPlugins, getActions };
}
