import { deleteStoredSession, SESSION_STORAGE_KEYS } from './auth-storage';

jest.mock('@/lib/clients', () => ({ APP_SCHEME: 'citius', clients: null }));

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

describe('stored session', () => {
  it('names the Expo plugin keys for this app scheme', () => {
    expect(SESSION_STORAGE_KEYS).toEqual(['citius_cookie', 'citius_session_data']);
  });

  it('deletes the stored session, including chunked values, and leaves the database key alone', async () => {
    const store = fakeSecureStore({
      'citius.dbkey': 'k'.repeat(64),
      citius_cookie: '__chunked__2:0',
      'citius_cookie.0.0': 'part-a',
      'citius_cookie.0.1': 'part-b',
      citius_session_data: '{"session":{"id":"s"}}',
      'citius_session_data.0': 'old-chunk',
    });
    await deleteStoredSession(store);
    expect([...store.data.keys()]).toEqual(['citius.dbkey']);
  });
});
