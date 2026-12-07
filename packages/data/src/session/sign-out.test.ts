import { deleteStoredSession, sessionStorageKeys } from './auth-storage';
import { signOutDevice } from './sign-out';

function fakeSecureStore(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    deleteItemAsync: async (key: string) => {
      data.delete(key);
    },
    getItemAsync: async (key: string) => data.get(key) ?? null,
  };
}

const log = () => undefined;

describe('sign-out', () => {
  it('names the Expo plugin keys for an app scheme', () => {
    expect(sessionStorageKeys('citius')).toEqual(['citius_cookie', 'citius_session_data']);
  });

  it('deletes the stored session, including chunked values, and leaves the database key alone', async () => {
    const store = fakeSecureStore({
      'app.dbkey': 'k'.repeat(64),
      app_cookie: '__chunked__2:0',
      'app_cookie.0.0': 'part-a',
      'app_cookie.0.1': 'part-b',
      app_session_data: '{"session":{"id":"s"}}',
      'app_session_data.0': 'old-chunk',
    });
    await deleteStoredSession(store, sessionStorageKeys('app'));
    expect([...store.data.keys()]).toEqual(['app.dbkey']);
  });

  it('clears the local session and wipes app data even when the server cannot be reached', async () => {
    const steps: string[] = [];
    const logged = jest.fn();
    await signOutDevice({
      clearSession: async () => {
        steps.push('clear-session');
      },
      log: logged,
      revoke: async () => {
        steps.push('revoke');
        throw new TypeError('Network request failed');
      },
      wipeData: async () => {
        steps.push('wipe');
      },
    });
    expect(steps).toEqual(['revoke', 'clear-session', 'wipe']);
    expect(logged).toHaveBeenCalledWith('session.revoke-failed', expect.any(TypeError));
  });

  it('does not wait forever for a server that never answers', async () => {
    const steps: string[] = [];
    await signOutDevice({
      clearSession: async () => {
        steps.push('clear-session');
      },
      log,
      revoke: () => new Promise(() => undefined),
      timeoutMs: 10,
      wipeData: async () => {
        steps.push('wipe');
      },
    });
    expect(steps).toEqual(['clear-session', 'wipe']);
  });

  it('still wipes app data when clearing the session fails', async () => {
    const wipe = jest.fn(async () => undefined);
    await signOutDevice({
      clearSession: async () => {
        throw new Error('keychain unavailable');
      },
      log,
      revoke: async () => undefined,
      wipeData: wipe,
    });
    expect(wipe).toHaveBeenCalled();
  });
});
